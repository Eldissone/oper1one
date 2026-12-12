/**
 * Script de verificação da ligação ao Supabase Storage.
 * Uso: node scripts/test-supabase.js
 */
require('dotenv').config({ path: require('path').join(__dirname, '..', '.env') });

const { createClient } = require('@supabase/supabase-js');

const SUPABASE_URL = process.env.SUPABASE_URL;
const SUPABASE_KEY = process.env.SUPABASE_SERVICE_ROLE_KEY;

const REQUIRED_BUCKETS = ['avatars', 'mentoria-covers', 'feed-media'];

(async () => {

  if (!SUPABASE_URL || !SUPABASE_KEY) {
    console.error('❌ SUPABASE_URL ou SUPABASE_SERVICE_ROLE_KEY não definidos no .env');
    process.exit(1);
  }

  const supabase = createClient(SUPABASE_URL, SUPABASE_KEY, {
    auth: { persistSession: false }
  });

  // ── Listar buckets existentes ─────────────────────────────────────────────
  const { data: buckets, error: listError } = await supabase.storage.listBuckets();

  if (listError) {
    console.error('❌ Erro ao listar buckets:', listError.message);
    process.exit(1);
  }

  const existingNames = buckets.map(b => b.name);

  // ── Criar buckets em falta ────────────────────────────────────────────────
  for (const bucket of REQUIRED_BUCKETS) {
    if (existingNames.includes(bucket)) {
      continue;
    }

    const { error: createError } = await supabase.storage.createBucket(bucket, {
      public: true,
      allowedMimeTypes: bucket === 'feed-media'
        ? ['image/jpeg', 'image/png', 'image/gif', 'image/webp', 'video/mp4', 'video/webm']
        : ['image/jpeg', 'image/png', 'image/gif', 'image/webp'],
      fileSizeLimit: bucket === 'feed-media' ? 20971520 : 5242880 // 20MB / 5MB
    });

    if (createError) {
      console.error(`  ❌ Erro ao criar bucket "${bucket}":`, createError.message);
    } else {
      console.log(`  🆕 Bucket "${bucket}" criado com sucesso (público)`);
    }
  }

  // PNG 1×1 pixel transparente (bytes fixos)
  const testContent = Buffer.from(
    '89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000a49444154789c6260000000020001e221bc330000000049454e44ae426082',
    'hex'
  );
  const testFilename = `_healthcheck/test-${Date.now()}.png`;

  const { data: uploadData, error: uploadError } = await supabase.storage
    .from('avatars')
    .upload(testFilename, testContent, { contentType: 'image/png', upsert: true });

  if (uploadError) {
    console.error('  ❌ Falha no upload de teste:', uploadError.message);
    process.exit(1);
  }

  const { data: publicData } = supabase.storage.from('avatars').getPublicUrl(uploadData.path);
 

  // Limpar ficheiro de teste
  await supabase.storage.from('avatars').remove([testFilename]);

})();
