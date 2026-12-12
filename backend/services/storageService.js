const { createClient } = require('@supabase/supabase-js');
const fs = require('fs');
const path = require('path');

// ── Configuração do cliente Supabase ──────────────────────────────────────────
let supabaseClient = null;

function getSupabase() {
  if (supabaseClient) return supabaseClient;

  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;

  if (!url || !key) {
    console.warn('⚠️  SUPABASE_URL ou SUPABASE_SERVICE_ROLE_KEY não definidos — uploads para Supabase desactivados.');
    return null;
  }

  supabaseClient = createClient(url, key, {
    auth: { persistSession: false }
  });

  return supabaseClient;
}

// Mapeamento de tipo de upload → bucket
const BUCKET_MAP = {
  avatar:         'avatars',
  'mentoria-cover': 'mentoria-covers',
  feed:           'feed-media'
};

/**
 * Faz upload de um ficheiro para o Supabase Storage.
 *
 * @param {string} localFilePath  Caminho absoluto do ficheiro local
 * @param {'avatar'|'mentoria-cover'|'feed'} uploadType  Tipo de upload
 * @param {string} filename       Nome do ficheiro a usar no bucket
 * @returns {Promise<string|null>} URL pública do Supabase ou null em caso de erro/disabled
 */
async function uploadToSupabase(localFilePath, uploadType, filename) {
  const supabase = getSupabase();
  if (!supabase) return null;

  const bucket = BUCKET_MAP[uploadType];
  if (!bucket) {
    console.error(`❌ Tipo de upload desconhecido: ${uploadType}`);
    return null;
  }

  try {
    const fileBuffer = fs.readFileSync(localFilePath);
    const ext = path.extname(filename).toLowerCase();

    // Determinar content-type com base na extensão
    const mimeMap = {
      '.jpg':  'image/jpeg',
      '.jpeg': 'image/jpeg',
      '.png':  'image/png',
      '.gif':  'image/gif',
      '.webp': 'image/webp',
      '.mp4':  'video/mp4',
      '.webm': 'video/webm'
    };
    const contentType = mimeMap[ext] || 'application/octet-stream';


    const { data, error } = await supabase.storage
      .from(bucket)
      .upload(filename, fileBuffer, {
        contentType,
        upsert: true   // sobrescreve se já existir (re-upload do mesmo utilizador)
      });

    if (error) {
      console.error(`❌ Erro ao enviar para Supabase (${bucket}):`, error.message);
      return null;
    }

    // Obter URL pública
    const { data: publicData } = supabase.storage
      .from(bucket)
      .getPublicUrl(data.path);

    const publicUrl = publicData?.publicUrl ?? null;
    return publicUrl;

  } catch (err) {
    console.error(`❌ Falha inesperada no upload para Supabase:`, err.message);
    return null;
  }
}

/**
 * Remove um ficheiro do Supabase Storage.
 *
 * @param {'avatar'|'mentoria-cover'|'feed'} uploadType
 * @param {string} filename
 */
async function deleteFromSupabase(uploadType, filename) {
  const supabase = getSupabase();
  if (!supabase || !filename) return;

  const bucket = BUCKET_MAP[uploadType];
  if (!bucket) return;

  const { error } = await supabase.storage.from(bucket).remove([filename]);
  if (error) {
    console.warn(`⚠️  Não foi possível apagar ${filename} do bucket ${bucket}:`, error.message);
  } else {
    console.log(`🗑️  Apagado do Supabase → ${bucket}/${filename}`);
  }
}

module.exports = { uploadToSupabase, deleteFromSupabase };
