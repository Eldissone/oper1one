const express = require('express');
const multer = require('multer');
const path = require('path');
const fs = require('fs');
const { authenticate } = require('../middlewares/auth');
const db = require('../config/database');
const { uploadToSupabase } = require('../services/storageService');

const router = express.Router();

const uploadsBasePath = process.env.UPLOADS_PATH || path.join(__dirname, '..', 'uploads');
const avatarUploadDir = path.join(uploadsBasePath, 'avatars');
const mentoriaCoverDir = path.join(uploadsBasePath, 'mentorias');
const feedImageDir = path.join(uploadsBasePath, 'feed');

// Configurar storage do multer
const storage = multer.diskStorage({
  destination: function (req, file, cb) {
    const uploadDir = avatarUploadDir;
    // Criar diretório se não existir
    if (!fs.existsSync(uploadDir)) {
      fs.mkdirSync(uploadDir, { recursive: true });
    }
    cb(null, uploadDir);
  },
  filename: function (req, file, cb) {
    // Gerar nome único para o arquivo
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
    const ext = path.extname(file.originalname);
    cb(null, 'avatar-' + req.user.id + '-' + uniqueSuffix + ext);
  }
});

const coverStorage = multer.diskStorage({
  destination: function (req, file, cb) {
    const uploadDir = mentoriaCoverDir;
    if (!fs.existsSync(uploadDir)) {
      fs.mkdirSync(uploadDir, { recursive: true });
    }
    cb(null, uploadDir);
  },
  filename: function (req, file, cb) {
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
    const ext = path.extname(file.originalname);
    cb(null, 'mentoria-cover-' + req.user.id + '-' + uniqueSuffix + ext);
  }
});

const feedImageStorage = multer.diskStorage({
  destination: function (req, file, cb) {
    const uploadDir = feedImageDir;
    if (!fs.existsSync(uploadDir)) {
      fs.mkdirSync(uploadDir, { recursive: true });
    }
    cb(null, uploadDir);
  },
  filename: function (req, file, cb) {
    const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1E9);
    const ext = path.extname(file.originalname);
    cb(null, 'feed-image-' + req.user.id + '-' + uniqueSuffix + ext);
  }
});

// Filtro para aceitar apenas imagens
const fileFilter = (req, file, cb) => {
  if (file.mimetype.startsWith('image/')) {
    cb(null, true);
  } else {
    cb(new Error('Apenas arquivos de imagem são permitidos!'), false);
  }
};

// Filtro para feed (imagem ou video)
const feedFileFilter = (req, file, cb) => {
  if (file.mimetype.startsWith('image/') || file.mimetype.startsWith('video/')) {
    cb(null, true);
  } else {
    cb(new Error('Apenas imagens ou videos sao permitidos!'), false);
  }
};

const upload = multer({
  storage: storage,
  fileFilter: fileFilter,
  limits: {
    fileSize: 5 * 1024 * 1024 // 5MB max
  }
});

const coverUpload = multer({
  storage: coverStorage,
  fileFilter: fileFilter,
  limits: {
    fileSize: 5 * 1024 * 1024
  }
});

const feedUpload = multer({
  storage: feedImageStorage,
  fileFilter: feedFileFilter,
  limits: {
    fileSize: 20 * 1024 * 1024
  }
});

const detectFileKind = async (filePath) => {
  const handle = await fs.promises.open(filePath, 'r');
  try {
    const buffer = Buffer.alloc(32);
    await handle.read(buffer, 0, buffer.length, 0);

    const gifHeader = buffer.toString('ascii', 0, 6);
    if (gifHeader === 'GIF87a' || gifHeader === 'GIF89a') return 'gif';

    const isJpeg = buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
    if (isJpeg) return 'jpg';

    const pngMagic = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
    if (buffer.subarray(0, 8).equals(pngMagic)) return 'png';

    const riff = buffer.toString('ascii', 0, 4);
    const webp = buffer.toString('ascii', 8, 12);
    if (riff === 'RIFF' && webp === 'WEBP') return 'webp';

    const mp4 = buffer.toString('ascii', 4, 8);
    if (mp4 === 'ftyp') return 'mp4';

    const isWebm = buffer[0] === 0x1a && buffer[1] === 0x45 && buffer[2] === 0xdf && buffer[3] === 0xa3;
    if (isWebm) return 'webm';

    return null;
  } finally {
    await handle.close();
  }
};

const assertUploadedFileKind = async (req, res, allowedKinds) => {
  if (!req.file) return true;
  try {
    const kind = await detectFileKind(req.file.path);
    if (!kind || !allowedKinds.includes(kind)) {
      fs.unlinkSync(req.file.path);
      res.status(400).json({
        success: false,
        error: 'Arquivo inválido'
      });
      return false;
    }
    return true;
  } catch (error) {
    if (req.file) {
      try {
        fs.unlinkSync(req.file.path);
      } catch (e) {}
    }
    res.status(400).json({
      success: false,
      error: 'Arquivo inválido'
    });
    return false;
  }
};

// Rota para upload de avatar
router.post('/avatar', authenticate, upload.single('avatar'), async (req, res) => {
  try {

    if (!req.file) {
      return res.status(400).json({
        success: false,
        error: 'Nenhuma imagem foi enviada'
      });
    }

    const valid = await assertUploadedFileKind(req, res, ['jpg', 'png', 'gif', 'webp']);
    if (!valid) return;

    const userId = req.user.id;
    const localUrl = `/uploads/avatars/${req.file.filename}`;

    // ── Upload para Supabase Storage ──────────────────────────────────────────
    const supabaseUrl = await uploadToSupabase(req.file.path, 'avatar', req.file.filename);
    const avatarUrl = supabaseUrl || localUrl;

    // Atualizar no banco de dados
    const result = await db.query(
      'UPDATE users SET avatar_url = $1, updated_at = NOW() WHERE id = $2 RETURNING *',
      [avatarUrl, userId]
    );

    if (result.rows.length === 0) {
      fs.unlinkSync(req.file.path);
      return res.status(404).json({
        success: false,
        error: 'Usuário não encontrado'
      });
    }

    const user = result.rows[0];

    res.json({
      success: true,
      data: {
        avatarUrl: avatarUrl,
        supabaseUrl: supabaseUrl,
        localUrl: localUrl,
        user: {
          id: user.id,
          firstName: user.first_name,
          lastName: user.last_name,
          email: user.email,
          role: user.role,
          avatarUrl: user.avatar_url
        }
      },
      message: 'Avatar atualizado com sucesso!'
    });

  } catch (error) {
    console.error('❌ Erro no upload do avatar:', error);
    if (req.file) {
      try { fs.unlinkSync(req.file.path); } catch (e) {}
    }
    res.status(500).json({
      success: false,
      error: 'Erro ao fazer upload da imagem'
    });
  }
});

// Rota para upload de capa de mentoria
router.post('/mentoria-cover', authenticate, coverUpload.single('cover'), async (req, res) => {
  try {

    if (!req.file) {
      return res.status(400).json({
        success: false,
        error: 'Nenhuma imagem foi enviada'
      });
    }

    const valid = await assertUploadedFileKind(req, res, ['jpg', 'png', 'gif', 'webp']);
    if (!valid) return;

    const localUrl = `/uploads/mentorias/${req.file.filename}`;

    // ── Upload para Supabase Storage ──────────────────────────────────────────
    const supabaseUrl = await uploadToSupabase(req.file.path, 'mentoria-cover', req.file.filename);
    const coverUrl = supabaseUrl || localUrl;

    res.json({
      success: true,
      data: {
        url: coverUrl,
        supabaseUrl: supabaseUrl,
        localUrl: localUrl
      },
      message: 'Capa enviada com sucesso!'
    });
  } catch (error) {
    console.error('❌ Erro no upload da capa:', error);
    if (req.file) {
      try { fs.unlinkSync(req.file.path); } catch (e) {}
    }
    res.status(500).json({
      success: false,
      error: 'Erro ao fazer upload da imagem'
    });
  }
});

// Rota para upload de imagem do feed
router.post('/feed-image', authenticate, feedUpload.single('image'), async (req, res) => {
  try {

    if (!req.file) {
      return res.status(400).json({
        success: false,
        error: 'Nenhuma imagem foi enviada'
      });
    }

    const valid = await assertUploadedFileKind(req, res, ['jpg', 'png', 'gif', 'webp', 'mp4', 'webm']);
    if (!valid) return;

    const localUrl = `/uploads/feed/${req.file.filename}`;

    // ── Upload para Supabase Storage ──────────────────────────────────────────
    const supabaseUrl = await uploadToSupabase(req.file.path, 'feed', req.file.filename);
    const imageUrl = supabaseUrl || localUrl;

    res.json({
      success: true,
      data: {
        url: imageUrl,
        supabaseUrl: supabaseUrl,
        localUrl: localUrl
      },
      message: 'Imagem enviada com sucesso!'
    });
  } catch (error) {
    console.error('❌ Erro no upload da imagem do feed:', error);
    if (req.file) {
      try { fs.unlinkSync(req.file.path); } catch (e) {}
    }
    res.status(500).json({
      success: false,
      error: 'Erro ao fazer upload da imagem'
    });
  }
});

module.exports = router;
