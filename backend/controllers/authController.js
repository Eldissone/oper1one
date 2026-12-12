// controllers/authController.js - VERSÃO CORRIGIDA
const User = require('../models/User');
const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs'); // ✅ ADICIONAR ESTA IMPORTação
const crypto = require('crypto');
const { validationResult } = require('express-validator');
const { sendPasswordResetEmail } = require('../utils/emailService');
const db = require('../config/database'); // ✅ ADICIONAR ESTA IMPORTação


// Helpers for public profile
const normalizeUsername = (value) => (value || '').trim().toLowerCase();
const isValidUsername = (value) => /^[a-z0-9._-]{3,30}$/.test(value);
const isValidShortCode = (value) => /^[a-z0-9_-]{3,20}$/.test(value);

const normalizeEmailValue = (email) => (email || '').trim().toLowerCase();
const getGmailCanonicalLocal = (local) => local.split('+')[0].replace(/\./g, '');
const getGmailCanonical = (email) => {
  const normalized = normalizeEmailValue(email);
  const [local, domain] = normalized.split('@');
  if (!local || !domain) return null;
  if (domain !== 'gmail.com' && domain !== 'googlemail.com') return null;
  const cleanLocal = getGmailCanonicalLocal(local);
  if (!cleanLocal) return null;
  return { local: cleanLocal, email: `${cleanLocal}@gmail.com` };
};
const resolveResetEmail = (storedEmail, inputEmail) => {
  const storedNorm = normalizeEmailValue(storedEmail);
  const inputNorm = normalizeEmailValue(inputEmail);
  if (!storedNorm) return storedEmail;
  if (!inputNorm) return storedNorm;
  if (storedNorm === inputNorm) return storedEmail;
  const storedGmail = getGmailCanonical(storedNorm);
  const inputGmail = getGmailCanonical(inputNorm);
  if (storedGmail && inputGmail && storedGmail.local === inputGmail.local) {
    return inputNorm;
  }
  return storedEmail;
};

const sanitizeUrl = (value) => {
  if (!value) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
    return url.toString();
  } catch (e) {
    return null;
  }
};

const sanitizePublicLinks = (links) => {
  if (!links || typeof links !== 'object') return null;
  const allowed = ['website', 'linkedin', 'twitter', 'instagram', 'github', 'youtube', 'tiktok'];
  const result = {};
  allowed.forEach((key) => {
    if (links[key]) {
      const safe = sanitizeUrl(links[key]);
      if (safe) {
        result[key] = safe;
      }
    }
  });
  return Object.keys(result).length ? result : null;
};

const generateUniqueUsername = async (base) => {
  let candidate = base;
  let counter = 0;
  while (true) {
    const existing = await db.query('SELECT 1 FROM users WHERE LOWER(username) = LOWER($1) LIMIT 1', [candidate]);
    if (existing.rows.length === 0) return candidate;
    counter += 1;
    const suffix = String(counter);
    const trimmed = base.slice(0, Math.max(3, 30 - suffix.length));
    candidate = `${trimmed}${suffix}`;
  }
};

// Gerar token JWT
const generateToken = (userId) => {
  return jwt.sign({ userId }, process.env.JWT_SECRET, {
    expiresIn: '1d'
  });
};

const getClientIp = (req) => {
  const forwarded = req.headers['x-forwarded-for'];
  if (forwarded && typeof forwarded === 'string') {
    return forwarded.split(',')[0].trim();
  }
  return req.ip || req.connection?.remoteAddress || 'unknown';
};

const toBase64Url = (buffer) => buffer
  .toString('base64')
  .replace(/\+/g, '-')
  .replace(/\//g, '_')
  .replace(/=+$/g, '');

const hashResetToken = (token) => {
  const pepper = process.env.RESET_TOKEN_PEPPER || '';
  return crypto
    .createHash('sha256')
    .update(`${pepper}${token}`)
    .digest('hex');
};

const createPasswordResetToken = async (userId, req) => {
  const client = await db.pool.connect();
  try {
    await client.query('BEGIN');

    await client.query(
      'UPDATE password_reset_tokens SET used_at = NOW() WHERE user_id = $1 AND used_at IS NULL',
      [userId]
    );

    const token = toBase64Url(crypto.randomBytes(32));
    const tokenHash = hashResetToken(token);
    const expiresAt = new Date(Date.now() + 60 * 60 * 1000);

    await client.query(
      `
        INSERT INTO password_reset_tokens (user_id, token_hash, expires_at, requested_ip, requested_user_agent)
        VALUES ($1, $2, $3, $4, $5)
      `,
      [userId, tokenHash, expiresAt, getClientIp(req), String(req.headers['user-agent'] || '').slice(0, 4000) || null]
    );

    await client.query('COMMIT');
    return token;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
};

// Registrar usuário
exports.register = async (req, res) => {
  try {

    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({
        success: false,
        message: 'Dados inválidos',
        errors: errors.array()
      });
    }

    const { firstName, lastName, email, password, username: rawUsername } = req.body;

    let username = null;
    if (rawUsername) {
      const normalized = normalizeUsername(rawUsername);
      if (!isValidUsername(normalized)) {
        return res.status(400).json({
          success: false,
          message: 'Username invalido. Use 3-30 caracteres: letras, numeros, ponto, hifen ou sublinhado.'
        });
      }
      const existing = await db.query('SELECT 1 FROM users WHERE LOWER(username) = LOWER($1) LIMIT 1', [normalized]);
      if (existing.rows.length > 0) {
        return res.status(409).json({
          success: false,
          message: 'Username ja esta em uso'
        });
      }
      username = normalized;
    } else {
      const baseFromName = `${firstName || ''}${lastName || ''}`.toLowerCase().replace(/[^a-z0-9._-]/g, '');
      const baseFromEmail = (email || '').split('@')[0].toLowerCase().replace(/[^a-z0-9._-]/g, '');
      const base = (baseFromName && baseFromName.length >= 3) ? baseFromName : (baseFromEmail || 'user');
      const trimmed = base.slice(0, 30) || 'user';
      username = await generateUniqueUsername(trimmed);
    }

    const user = await User.create({ firstName, lastName, email, password, username });
    const token = generateToken(user.id);


    res.status(201).json({
      success: true,
      message: 'Usuário criado com sucesso',
      data: {
        user: {
          id: user.id,
          firstName: user.first_name,
          lastName: user.last_name,
          email: user.email,
          role: user.role,
          status: user.status,
          username: user.username,
          emailVerified: user.email_verified,
          createdAt: user.created_at
        },
        token
      }
    });

  } catch (error) {
    console.error('💥 Erro no registro:', error.message);

    if (error.message === 'Usuário já existe') {
      return res.status(409).json({
        success: false,
        message: 'Este email já está cadastrado'
      });
    }

    res.status(500).json({
      success: false,
      message: 'Erro interno do servidor'
    });
  }
};

// Login do usuário
exports.login = async (req, res) => {
  try {

    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({
        success: false,
        message: 'Dados inválidos',
        errors: errors.array()
      });
    }

    const { email, password } = req.body;

    const user = await User.findByEmail(email);
    if (!user) {
      return res.status(401).json({
        success: false,
        message: 'Email ou senha incorretos'
      });
    }

    const isPasswordValid = await User.verifyPassword(password, user.password_hash);
    if (!isPasswordValid) {
      return res.status(401).json({
        success: false,
        message: 'Email ou senha incorretos'
      });
    }

    const token = generateToken(user.id);

    res.json({
      success: true,
      message: 'Login realizado com sucesso',
      data: {
        user: {
          id: user.id,
          firstName: user.first_name,
          lastName: user.last_name,
          email: user.email,
          role: user.role,
          status: user.status,
          username: user.username,
          emailVerified: user.email_verified,
          createdAt: user.created_at
        },
        token
      }
    });

  } catch (error) {
    console.error('💥 Erro no login:', error);
    res.status(500).json({
      success: false,
      message: 'Erro interno do servidor'
    });
  }
};

// Obter perfil do usuário
exports.getProfile = async (req, res) => {
  try {

    const user = await User.findById(req.userId);
    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'Usuário não encontrado'
      });
    }


    res.json({
      success: true,
      data: {
        user: {
          id: user.id,
          firstName: user.first_name,
          lastName: user.last_name,
          email: user.email,
          role: user.role,
          status: user.status,
          username: user.username,
          phone: user.phone,
          bio: user.bio,
          avatarUrl: user.avatar_url,
          isPublic: user.is_public,
          allowIndexing: user.allow_indexing,
          publicLinks: user.public_links,
          publicShortCode: user.public_short_code,
          publicProfileViews: user.public_profile_views,
          expertise: user.expertise,
          emailVerified: user.email_verified,
          lastLogin: user.last_login,
          createdAt: user.created_at,
          updatedAt: user.updated_at
        }
      }
    });

  } catch (error) {
    console.error('💥 Erro ao buscar perfil:', error);
    res.status(500).json({
      success: false,
      message: 'Erro interno do servidor'
    });
  }
};

// Listar usuários (apenas para debug)
exports.listUsers = async (req, res) => {
  try {
    const users = await User.findAll();
    res.json({
      success: true,
      data: {
        users,
        total: users.length
      }
    });
  } catch (error) {
    console.error('Erro ao listar usuários:', error);
    res.status(500).json({
      success: false,
      message: 'Erro interno do servidor'
    });
  }
};

// 🔄 ATUALIZAR PERFIL DO USUÁRIO
exports.updateProfile = async (req, res) => {
  try {
    const userId = req.userId;
    const { firstName, lastName, email, phone, bio, avatarUrl, username, isPublic, allowIndexing, publicLinks, shortCode, expertise } = req.body;



    // Validar dados
    if (!firstName) {
      return res.status(400).json({
        success: false,
        message: 'Nome é obrigatório'
      });
    }

    // Buscar usuário atual
    const user = await User.findById(userId);
    if (!user) {
      return res.status(404).json({
        success: false,
        message: 'Usuário não encontrado'
      });
    }

    if (email !== undefined) {
      const normalizedEmail = normalizeEmailValue(email);
      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

      if (!normalizedEmail || !emailRegex.test(normalizedEmail)) {
        return res.status(400).json({
          success: false,
          message: 'Email invalido'
        });
      }

      const emailExists = await db.query(
        'SELECT 1 FROM users WHERE LOWER(email) = LOWER($1) AND id != $2 LIMIT 1',
        [normalizedEmail, userId]
      );

      if (emailExists.rows.length > 0) {
        return res.status(409).json({
          success: false,
          message: 'Este email ja esta em uso'
        });
      }
    }

    if (avatarUrl !== undefined && avatarUrl !== null) {
      return res.status(400).json({
        success: false,
        message: 'Avatar deve ser enviado via upload'
      });
    }

    // Validar username e short code
    let normalizedUsername = null;
    if (username !== undefined) {
      const normalized = normalizeUsername(username);
      if (normalized) {
        if (!isValidUsername(normalized)) {
          return res.status(400).json({
            success: false,
            message: 'Username invalido. Use 3-30 caracteres: letras, numeros, ponto, hifen ou sublinhado.'
          });
        }
        const usernameExists = await db.query('SELECT 1 FROM users WHERE LOWER(username) = LOWER($1) AND id != $2 LIMIT 1', [normalized, userId]);
        if (usernameExists.rows.length > 0) {
          return res.status(409).json({
            success: false,
            message: 'Username ja esta em uso'
          });
        }
        normalizedUsername = normalized;
      } else {
        normalizedUsername = null;
      }
    }

    let normalizedShortCode = null;
    if (shortCode !== undefined) {
      const normalized = normalizeUsername(shortCode).replace(/\./g, '');
      if (normalized) {
        if (!isValidShortCode(normalized)) {
          return res.status(400).json({
            success: false,
            message: 'Link curto invalido. Use 3-20 caracteres: letras, numeros, hifen ou sublinhado.'
          });
        }
        const codeExists = await db.query('SELECT 1 FROM users WHERE LOWER(public_short_code) = LOWER($1) AND id != $2 LIMIT 1', [normalized, userId]);
        if (codeExists.rows.length > 0) {
          return res.status(409).json({
            success: false,
            message: 'Link curto ja esta em uso'
          });
        }
        normalizedShortCode = normalized;
      } else {
        normalizedShortCode = null;
      }
    }

    const sanitizedLinks = publicLinks !== undefined ? sanitizePublicLinks(publicLinks) : undefined;

    // Preparar campos para atualização
    const updatedFields = {};
    if (firstName) updatedFields.first_name = firstName;
    if (lastName) updatedFields.last_name = lastName;
    if (email !== undefined) updatedFields.email = normalizeEmailValue(email);
    if (avatarUrl === null) updatedFields.avatar_url = null;
    if (phone !== undefined) updatedFields.phone = phone;
    if (bio !== undefined) updatedFields.bio = bio;
    if (expertise !== undefined) updatedFields.expertise = expertise;
    if (username !== undefined) updatedFields.username = normalizedUsername;
    if (isPublic !== undefined) updatedFields.isPublic = Boolean(isPublic);
    if (allowIndexing !== undefined) updatedFields.allowIndexing = Boolean(allowIndexing);
    if (sanitizedLinks !== undefined) updatedFields.publicLinks = sanitizedLinks;
    if (shortCode !== undefined) updatedFields.shortCode = normalizedShortCode;


    // Atualizar no banco
    const updatedUser = await User.update(userId, updatedFields);

    if (!updatedUser) {
      throw new Error('Falha ao atualizar usuário no banco de dados');
    }


    res.json({
      success: true,
      message: 'Perfil atualizado com sucesso',
      data: {
        user: {
          id: updatedUser.id,
          firstName: updatedUser.first_name,
          lastName: updatedUser.last_name,
          email: updatedUser.email,
          phone: updatedUser.phone,
          bio: updatedUser.bio,
          avatarUrl: updatedUser.avatar_url,
          username: updatedUser.username,
          isPublic: updatedUser.is_public,
          allowIndexing: updatedUser.allow_indexing,
          publicLinks: updatedUser.public_links,
          publicShortCode: updatedUser.public_short_code,
          publicProfileViews: updatedUser.public_profile_views,
          expertise: updatedUser.expertise,
          role: updatedUser.role,
          status: updatedUser.status,
          emailVerified: updatedUser.email_verified,
          createdAt: updatedUser.created_at,
          updatedAt: updatedUser.updated_at
        }
      }
    });

  } catch (error) {
    console.error('🔴 [AUTH] Erro ao atualizar perfil:', error);
    res.status(500).json({
      success: false,
      message: 'Erro interno do servidor'
    });
  }
};

// 🔄 ATUALIZAR SENHA - VERSÃO CORRIGIDA
exports.updatePassword = async (req, res) => {
  const client = await db.pool.connect(); 

  try {
    await client.query('BEGIN');

    const { currentPassword, newPassword } = req.body;
    const userId = req.userId; // ✅ CORREÇÃO: usar req.userId do middleware


    // 1. Buscar usuário com a senha atual
    const userResult = await client.query(
      'SELECT id, email, password_hash FROM users WHERE id = $1',
      [userId]
    );

    if (userResult.rows.length === 0) {
      await client.query('ROLLBACK');
      return res.status(404).json({
        success: false,
        message: 'Usuário não encontrado'
      });
    }

    const user = userResult.rows[0];

    // 2. Verificar se a senha atual está correta
    if (!user.password_hash) {
      await client.query('ROLLBACK');
      return res.status(400).json({
        success: false,
        message: 'Senha atual não configurada'
      });
    }

    // ✅ Verificar se a senha atual está correta
    const isCurrentPasswordValid = await bcrypt.compare(currentPassword, user.password_hash);

    if (!isCurrentPasswordValid) {
      await client.query('ROLLBACK');
      return res.status(400).json({
        success: false,
        message: 'Senha atual incorreta'
      });
    }

    // 3. Atualizar a senha
    const hashedNewPassword = await bcrypt.hash(newPassword, 12);

    await client.query(
      'UPDATE users SET password_hash = $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2',
      [hashedNewPassword, userId]
    );

    await client.query('COMMIT');


    res.json({
      success: true,
      message: 'Senha atualizada com sucesso'
    });

  } catch (error) {
    await client.query('ROLLBACK');
    console.error('🔴 [AUTH] Erro ao atualizar senha:', error);

    res.status(500).json({
      success: false,
      message: 'Erro interno do servidor'
    });
  } finally {
    client.release();
  }
};

// 🔄 ATUALIZAR AVATAR
exports.updateAvatar = async (req, res) => {
  try {
    const userId = req.userId;


    // Verificar se há arquivo
    if (!req.file) {
      return res.status(400).json({
        success: false,
        message: 'Nenhuma imagem foi enviada'
      });
    }

    const avatarUrl = `/uploads/avatars/${req.file.filename}`;

    // Atualizar avatar no banco
    const updatedUser = await User.update(userId, { avatar_url: avatarUrl });


    res.json({
      success: true,
      message: 'Foto de perfil atualizada com sucesso',
      data: {
        user: {
          id: updatedUser.id,
          avatarUrl: updatedUser.avatar_url
        }
      }
    });

  } catch (error) {
    console.error('🔴 [AUTH] Erro ao atualizar avatar:', error);
    res.status(500).json({
      success: false,
      message: 'Erro ao atualizar foto de perfil'
    });
  }
};

// 🔐 RECUPERAÇÃO DE SENHA
exports.forgotPassword = async (req, res) => {
  try {

    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({
        success: false,
        message: 'Dados inválidos',
        errors: errors.array()
      });
    }

    const { email } = req.body;

    const user = await User.findByEmail(email);

    // Por segurança, não revelamos se o email existe ou não
    if (!user) {
      return res.status(200).json({
        success: true,
        message: 'Se o email existir em nosso sistema, você receberá um link de recuperação em alguns minutos'
      });
    }


    const resetToken = await createPasswordResetToken(user.id, req);

    // 🔥 ENVIAR EMAIL REAL
    try {
      const resetEmail = resolveResetEmail(user.email, email);
      await sendPasswordResetEmail(resetEmail, resetToken, user.first_name);

      res.status(200).json({
        success: true,
        message: 'Se o email existir em nosso sistema, você receberá um link de recuperação em alguns minutos'
      });

    } catch (emailError) {
      console.error('❌ Erro ao enviar email:', emailError);

      res.status(200).json({
        success: true,
        message: 'Se o email existir em nosso sistema, você receberá um link de recuperação em alguns minutos'
      });
    }

  } catch (error) {
    console.error('🔴 [AUTH] Erro na recuperação de senha:', error);
    res.status(500).json({
      success: false,
      message: 'Erro interno do servidor'
    });
  }
};

// 🔐 REDEFINIÇÃO DE SENHA
exports.resetPassword = async (req, res) => {
  try {

    const errors = validationResult(req);
    if (!errors.isEmpty()) {
      return res.status(400).json({
        success: false,
        message: 'Dados inválidos',
        errors: errors.array()
      });
    }

    const { token, newPassword } = req.body;
    const tokenHash = hashResetToken(token);

    const client = await db.pool.connect();
    try {
      await client.query('BEGIN');

      const tokenResult = await client.query(
        `
          SELECT prt.id, prt.user_id, prt.expires_at, prt.used_at
          FROM password_reset_tokens prt
          WHERE prt.token_hash = $1
          LIMIT 1
          FOR UPDATE
        `,
        [tokenHash]
      );

      if (tokenResult.rows.length === 0) {
        await client.query('ROLLBACK');
        return res.status(400).json({
          success: false,
          message: 'Token inválido ou expirado'
        });
      }

      const tokenRow = tokenResult.rows[0];
      const now = new Date();
      const expiresAt = new Date(tokenRow.expires_at);

      if (tokenRow.used_at || expiresAt <= now) {
        await client.query('ROLLBACK');
        return res.status(400).json({
          success: false,
          message: 'Token inválido ou expirado'
        });
      }

      const markUsedResult = await client.query(
        'UPDATE password_reset_tokens SET used_at = NOW() WHERE id = $1 AND used_at IS NULL RETURNING id',
        [tokenRow.id]
      );

      if (markUsedResult.rows.length === 0) {
        await client.query('ROLLBACK');
        return res.status(400).json({
          success: false,
          message: 'Token inválido ou expirado'
        });
      }

      const hashedNewPassword = await bcrypt.hash(newPassword, 12);
      await client.query(
        'UPDATE users SET password_hash = $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2',
        [hashedNewPassword, tokenRow.user_id]
      );

      await client.query(
        'UPDATE password_reset_tokens SET used_at = NOW() WHERE user_id = $1 AND used_at IS NULL',
        [tokenRow.user_id]
      );

      await client.query('COMMIT');

      res.status(200).json({
        success: true,
        message: 'Senha redefinida com sucesso'
      });
    } catch (innerError) {
      await client.query('ROLLBACK');
      throw innerError;
    } finally {
      client.release();
    }

  } catch (error) {
    console.error('🔴 [AUTH] Erro no reset de senha:', error);
    res.status(500).json({
      success: false,
      message: 'Erro interno do servidor'
    });
  }
};

// 🔐 VERIFICAÇÃO DE TOKEN DE REDEFINIÇÃO
exports.verifyResetToken = async (req, res) => {
  try {
    const { token } = req.body;


    if (!token) {
      return res.status(400).json({
        success: false,
        message: 'Token é obrigatório'
      });
    }

    const tokenHash = hashResetToken(token);

    const tokenResult = await db.query(
      `
        SELECT id, user_id, expires_at, used_at
        FROM password_reset_tokens
        WHERE token_hash = $1
        LIMIT 1
      `,
      [tokenHash]
    );

    if (tokenResult.rows.length === 0) {
      return res.status(400).json({
        success: false,
        message: 'Token inválido ou expirado'
      });
    }

    const tokenRow = tokenResult.rows[0];
    const now = new Date();
    const expiresAt = new Date(tokenRow.expires_at);
    if (tokenRow.used_at || expiresAt <= now) {
      return res.status(400).json({
        success: false,
        message: 'Token inválido ou expirado'
      });
    }

    const user = await User.findById(tokenRow.user_id);
    if (!user) {
      return res.status(400).json({
        success: false,
        message: 'Token inválido ou expirado'
      });
    }

    res.status(200).json({
      success: true,
      message: 'Token válido',
      data: {
        email: user.email,
        userId: user.id
      }
    });

  } catch (error) {
    console.error('🔴 [AUTH] Erro na verificação do token:', error);
    res.status(500).json({
      success: false,
      message: 'Erro interno do servidor'
    });
  }
};

const getBackendBase = (req) => {
  const configured = (process.env.BACKEND_URL || '').trim();
  if (configured) return configured.replace(/\/+$/g, '');

  const forwardedProto = (req.headers['x-forwarded-proto'] || '').toString().split(',')[0].trim();
  const forwardedHost = (req.headers['x-forwarded-host'] || '').toString().split(',')[0].trim();
  const proto = forwardedProto || req.protocol || 'http';
  const host = forwardedHost || req.get('host');
  if (!host) return 'http://localhost:5000';
  return `${proto}://${host}`;
};

const getFrontendBase = () => {
  const configured = (process.env.FRONTEND_URL || '').trim();
  if (configured) return configured.replace(/\/+$/g, '');
  return 'http://localhost:3000';
};

const getAllowedFrontendOrigins = () => {
  const origins = new Set();
  const single = (process.env.FRONTEND_URL || '').trim();
  if (single) origins.add(single.replace(/\/+$/g, ''));

  const list = (process.env.FRONTEND_URLS || '').trim();
  if (list) {
    list.split(',').map((v) => v.trim()).filter(Boolean).forEach((v) => origins.add(v.replace(/\/+$/g, '')));
  }

  if (String(process.env.NODE_ENV || '').toLowerCase() !== 'production') {
    [
      'http://localhost:3000',
      'http://127.0.0.1:3000',
      'http://localhost:5500',
      'http://127.0.0.1:5500',
      'http://localhost:10000',
      'http://127.0.0.1:10000'
    ].forEach((v) => origins.add(v));
  }

  return origins;
};

const inferFrontendBaseFromRequest = (req) => {
  const configured = (process.env.FRONTEND_URL || '').trim();
  if (configured) return configured.replace(/\/+$/g, '');

  const allowed = getAllowedFrontendOrigins();
  const candidates = [];
  const origin = (req.get('origin') || '').trim();
  if (origin) candidates.push(origin);
  const referer = (req.get('referer') || '').trim();
  if (referer) {
    try {
      const refUrl = new URL(referer);
      candidates.push(refUrl.origin);
    } catch (e) {}
  }

  for (const value of candidates) {
    try {
      const url = new URL(value);
      if (url.protocol !== 'http:' && url.protocol !== 'https:') continue;
      const normalized = url.origin.replace(/\/+$/g, '');
      if (allowed.has(normalized)) return normalized;
    } catch (e) {}
  }
  return getFrontendBase();
};

const safeReturnTo = (frontendBase, value) => {
  const input = (value || '').toString().trim();
  if (!input) return null;
  if (input.length > 2048) return null;

  try {
    const base = new URL(frontendBase);
    const resolved = new URL(input, base);
    if (resolved.origin !== base.origin) return null;
    const path = `${resolved.pathname}${resolved.search}${resolved.hash}`;
    if (!path.startsWith('/')) return null;
    return path;
  } catch (e) {
    return null;
  }
};

const signOAuthState = (provider, returnTo, frontendBase) => {
  const payload = {
    provider,
    returnTo: returnTo || null,
    frontendBase: frontendBase || null,
    nonce: toBase64Url(crypto.randomBytes(18))
  };
  return jwt.sign(payload, process.env.JWT_SECRET, { expiresIn: '10m' });
};

const verifyOAuthState = (state, provider) => {
  const decoded = jwt.verify(state, process.env.JWT_SECRET);
  const expected = String(provider || '').toLowerCase();
  const got = String(decoded?.provider || '').toLowerCase();
  if (!expected || expected !== got) {
    throw new Error('oauth_state_invalid');
  }
  return decoded;
};

const buildOAuthFrontendRedirect = ({ token, error, provider, returnTo, frontendBase }) => {
  const base = (frontendBase || getFrontendBase()).replace(/\/+$/g, '');
  const loginUrl = new URL('/login', base);
  if (returnTo) loginUrl.searchParams.set('returnTo', returnTo);

  const hash = new URLSearchParams();
  if (provider) hash.set('provider', provider);
  if (error) hash.set('error', error);
  if (token) hash.set('token', token);
  const hashValue = hash.toString();
  if (hashValue) loginUrl.hash = hashValue;
  return loginUrl.toString();
};

const postForm = async (url, form) => {
  const body = new URLSearchParams();
  Object.entries(form || {}).forEach(([key, value]) => {
    if (value === undefined || value === null) return;
    body.set(key, String(value));
  });

  const resp = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString()
  });

  const text = await resp.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : {};
  } catch (e) {
    data = { raw: text };
  }

  if (!resp.ok) {
    const message = data?.error_description || data?.error || 'oauth_exchange_failed';
    throw new Error(message);
  }
  return data;
};

const getJson = async (url, options = {}) => {
  const resp = await fetch(url, options);
  const text = await resp.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : {};
  } catch (e) {
    data = { raw: text };
  }
  if (!resp.ok) {
    throw new Error('oauth_userinfo_failed');
  }
  return data;
};

const createUserFromSocial = async ({ email, firstName, lastName, avatarUrl, provider }) => {
  const normalizedEmail = normalizeEmailValue(email);
  if (!normalizedEmail) {
    throw new Error('oauth_email_missing');
  }

  const local = normalizedEmail.split('@')[0] || 'user';
  const base = normalizeUsername(local).replace(/[^a-z0-9._-]/g, '').slice(0, 30);
  const usernameBase = base.length >= 3 ? base : `user${toBase64Url(crypto.randomBytes(6))}`;
  const username = await generateUniqueUsername(usernameBase);

  const randomPassword = toBase64Url(crypto.randomBytes(48));
  const passwordHash = await bcrypt.hash(randomPassword, 12);

  const safeFirstName = (firstName || '').trim() || (provider ? provider : 'User');
  const safeLastName = (lastName || '').trim() || 'Social';
  const safeAvatarUrl = avatarUrl ? sanitizeUrl(avatarUrl) : null;

  const result = await db.query(
    `
      INSERT INTO users (first_name, last_name, email, password_hash, role, status, email_verified, username, avatar_url)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
      RETURNING id, first_name, last_name, email, role, status, username, email_verified, created_at
    `,
    [safeFirstName, safeLastName, normalizedEmail, passwordHash, 'mentee', 'active', true, username, safeAvatarUrl]
  );

  return result.rows[0];
};

const issueTokenAndRedirect = async ({ res, user, provider, returnTo, frontendBase }) => {
  try {
    await User.updateLastLogin(user.id);
  } catch (e) {
  }

  const token = generateToken(user.id);
  const url = buildOAuthFrontendRedirect({ token, provider, returnTo, frontendBase });
  return res.redirect(url);
};

exports.oauthGoogleStart = async (req, res) => {
  try {
    const clientId = (process.env.GOOGLE_CLIENT_ID || '').trim();
    const clientSecret = (process.env.GOOGLE_CLIENT_SECRET || '').trim();
    if (!clientId || !clientSecret) {
      const frontendBase = inferFrontendBaseFromRequest(req);
      const returnTo = safeReturnTo(frontendBase, req.query.returnTo);
      return res.redirect(buildOAuthFrontendRedirect({ provider: 'google', error: 'oauth_not_configured', returnTo, frontendBase }));
    }

    const frontendBase = inferFrontendBaseFromRequest(req);
    const returnTo = safeReturnTo(frontendBase, req.query.returnTo);
    const state = signOAuthState('google', returnTo, frontendBase);
    const redirectUri = (process.env.GOOGLE_REDIRECT_URI || '').trim() || `${getBackendBase(req)}/api/auth/oauth/google/callback`;

    const url = new URL('https://accounts.google.com/o/oauth2/v2/auth');
    url.searchParams.set('client_id', clientId);
    url.searchParams.set('redirect_uri', redirectUri);
    url.searchParams.set('response_type', 'code');
    url.searchParams.set('scope', 'openid email profile');
    url.searchParams.set('state', state);
    url.searchParams.set('access_type', 'online');
    url.searchParams.set('prompt', 'select_account');

    return res.redirect(url.toString());
  } catch (error) {
    const frontendBase = inferFrontendBaseFromRequest(req);
    const returnTo = safeReturnTo(frontendBase, req.query.returnTo);
    return res.redirect(buildOAuthFrontendRedirect({ provider: 'google', error: 'oauth_start_failed', returnTo, frontendBase }));
  }
};

exports.oauthGoogleCallback = async (req, res) => {
  const { code, state, error: oauthError } = req.query;
  try {
    if (oauthError) {
      return res.redirect(buildOAuthFrontendRedirect({ provider: 'google', error: 'oauth_denied' }));
    }
    if (!code || !state) {
      return res.redirect(buildOAuthFrontendRedirect({ provider: 'google', error: 'oauth_invalid_callback' }));
    }

    const stateDecoded = verifyOAuthState(String(state), 'google');
    const frontendBase = (() => {
      const base = (stateDecoded?.frontendBase || '').toString().trim();
      if (!base) return getFrontendBase();
      try {
        const url = new URL(base);
        if (url.protocol !== 'http:' && url.protocol !== 'https:') return getFrontendBase();
        const normalized = url.origin.replace(/\/+$/g, '');
        if (!getAllowedFrontendOrigins().has(normalized)) return getFrontendBase();
        return normalized;
      } catch (e) {
        return getFrontendBase();
      }
    })();
    const returnTo = safeReturnTo(frontendBase, stateDecoded?.returnTo);

    const clientId = (process.env.GOOGLE_CLIENT_ID || '').trim();
    const clientSecret = (process.env.GOOGLE_CLIENT_SECRET || '').trim();
    if (!clientId || !clientSecret) {
      return res.redirect(buildOAuthFrontendRedirect({ provider: 'google', error: 'oauth_not_configured', returnTo, frontendBase }));
    }

    const redirectUri = (process.env.GOOGLE_REDIRECT_URI || '').trim() || `${getBackendBase(req)}/api/auth/oauth/google/callback`;
    const tokenData = await postForm('https://oauth2.googleapis.com/token', {
      code: String(code),
      client_id: clientId,
      client_secret: clientSecret,
      redirect_uri: redirectUri,
      grant_type: 'authorization_code'
    });

    const accessToken = tokenData.access_token;
    if (!accessToken) {
      return res.redirect(buildOAuthFrontendRedirect({ provider: 'google', error: 'oauth_exchange_failed', returnTo, frontendBase }));
    }

    const userInfo = await getJson('https://openidconnect.googleapis.com/v1/userinfo', {
      headers: { Authorization: `Bearer ${accessToken}` }
    });

    const email = userInfo.email;
    const emailVerified = userInfo.email_verified === true;
    if (!email || !emailVerified) {
      return res.redirect(buildOAuthFrontendRedirect({ provider: 'google', error: 'oauth_email_not_verified', returnTo, frontendBase }));
    }

    const normalizedEmail = normalizeEmailValue(email);
    let user = await User.findByEmail(normalizedEmail);

    if (!user) {
      user = await createUserFromSocial({
        email: normalizedEmail,
        firstName: userInfo.given_name || userInfo.name || 'Google',
        lastName: userInfo.family_name || 'User',
        avatarUrl: userInfo.picture || null,
        provider: 'Google'
      });
    }

    if (String(user.status || '').toLowerCase() !== 'active') {
      return res.redirect(buildOAuthFrontendRedirect({ provider: 'google', error: 'oauth_user_inactive', returnTo, frontendBase }));
    }

    return issueTokenAndRedirect({ res, user, provider: 'google', returnTo, frontendBase });
  } catch (error) {
    return res.redirect(buildOAuthFrontendRedirect({ provider: 'google', error: 'oauth_callback_failed' }));
  }
};

exports.oauthLinkedInStart = async (req, res) => {
  try {
    const clientId = (process.env.LINKEDIN_CLIENT_ID || '').trim();
    const clientSecret = (process.env.LINKEDIN_CLIENT_SECRET || '').trim();
    if (!clientId || !clientSecret) {
      const frontendBase = inferFrontendBaseFromRequest(req);
      const returnTo = safeReturnTo(frontendBase, req.query.returnTo);
      return res.redirect(buildOAuthFrontendRedirect({ provider: 'linkedin', error: 'oauth_not_configured', returnTo, frontendBase }));
    }

    const frontendBase = inferFrontendBaseFromRequest(req);
    const returnTo = safeReturnTo(frontendBase, req.query.returnTo);
    const state = signOAuthState('linkedin', returnTo, frontendBase);
    const redirectUri = (process.env.LINKEDIN_REDIRECT_URI || '').trim() || `${getBackendBase(req)}/api/auth/oauth/linkedin/callback`;

    const url = new URL('https://www.linkedin.com/oauth/v2/authorization');
    url.searchParams.set('response_type', 'code');
    url.searchParams.set('client_id', clientId);
    url.searchParams.set('redirect_uri', redirectUri);
    url.searchParams.set('state', state);
    url.searchParams.set('scope', 'r_liteprofile r_emailaddress');

    return res.redirect(url.toString());
  } catch (error) {
    const frontendBase = inferFrontendBaseFromRequest(req);
    const returnTo = safeReturnTo(frontendBase, req.query.returnTo);
    return res.redirect(buildOAuthFrontendRedirect({ provider: 'linkedin', error: 'oauth_start_failed', returnTo, frontendBase }));
  }
};

exports.oauthLinkedInCallback = async (req, res) => {
  const { code, state, error: oauthError } = req.query;
  try {
    if (oauthError) {
      return res.redirect(buildOAuthFrontendRedirect({ provider: 'linkedin', error: 'oauth_denied' }));
    }
    if (!code || !state) {
      return res.redirect(buildOAuthFrontendRedirect({ provider: 'linkedin', error: 'oauth_invalid_callback' }));
    }

    const stateDecoded = verifyOAuthState(String(state), 'linkedin');
    const frontendBase = (() => {
      const base = (stateDecoded?.frontendBase || '').toString().trim();
      if (!base) return getFrontendBase();
      try {
        const url = new URL(base);
        if (url.protocol !== 'http:' && url.protocol !== 'https:') return getFrontendBase();
        const normalized = url.origin.replace(/\/+$/g, '');
        if (!getAllowedFrontendOrigins().has(normalized)) return getFrontendBase();
        return normalized;
      } catch (e) {
        return getFrontendBase();
      }
    })();
    const returnTo = safeReturnTo(frontendBase, stateDecoded?.returnTo);

    const clientId = (process.env.LINKEDIN_CLIENT_ID || '').trim();
    const clientSecret = (process.env.LINKEDIN_CLIENT_SECRET || '').trim();
    if (!clientId || !clientSecret) {
      return res.redirect(buildOAuthFrontendRedirect({ provider: 'linkedin', error: 'oauth_not_configured', returnTo, frontendBase }));
    }

    const redirectUri = (process.env.LINKEDIN_REDIRECT_URI || '').trim() || `${getBackendBase(req)}/api/auth/oauth/linkedin/callback`;
    const tokenData = await postForm('https://www.linkedin.com/oauth/v2/accessToken', {
      grant_type: 'authorization_code',
      code: String(code),
      redirect_uri: redirectUri,
      client_id: clientId,
      client_secret: clientSecret
    });

    const accessToken = tokenData.access_token;
    if (!accessToken) {
      return res.redirect(buildOAuthFrontendRedirect({ provider: 'linkedin', error: 'oauth_exchange_failed', returnTo, frontendBase }));
    }

    const me = await getJson('https://api.linkedin.com/v2/me', {
      headers: { Authorization: `Bearer ${accessToken}` }
    });

    const emailResp = await getJson('https://api.linkedin.com/v2/emailAddress?q=members&projection=(elements*(handle~))', {
      headers: { Authorization: `Bearer ${accessToken}` }
    });

    const email = emailResp?.elements?.[0]?.['handle~']?.emailAddress || null;
    if (!email) {
      return res.redirect(buildOAuthFrontendRedirect({ provider: 'linkedin', error: 'oauth_email_missing', returnTo, frontendBase }));
    }

    const normalizedEmail = normalizeEmailValue(email);
    let user = await User.findByEmail(normalizedEmail);
    if (!user) {
      user = await createUserFromSocial({
        email: normalizedEmail,
        firstName: me.localizedFirstName || me.firstName || 'LinkedIn',
        lastName: me.localizedLastName || me.lastName || 'User',
        avatarUrl: null,
        provider: 'LinkedIn'
      });
    }

    if (String(user.status || '').toLowerCase() !== 'active') {
      return res.redirect(buildOAuthFrontendRedirect({ provider: 'linkedin', error: 'oauth_user_inactive', returnTo, frontendBase }));
    }

    return issueTokenAndRedirect({ res, user, provider: 'linkedin', returnTo, frontendBase });
  } catch (error) {
    return res.redirect(buildOAuthFrontendRedirect({ provider: 'linkedin', error: 'oauth_callback_failed' }));
  }
};
