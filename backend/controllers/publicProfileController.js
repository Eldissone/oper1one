const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const db = require('../config/database');
const {
  createShareToken,
  decodeShareToken,
  getShareTokenTtlSeconds
} = require('../utils/shareToken');

const USERNAME_REGEX = /^[a-z0-9._-]{3,30}$/i;
const SHORT_CODE_REGEX = /^[a-z0-9_-]{3,20}$/i;

const normalizeUsername = (value) => (value || '').trim().toLowerCase();

const getClientIp = (req) => {
  const forwarded = req.headers['x-forwarded-for'];
  if (forwarded && typeof forwarded === 'string') {
    return forwarded.split(',')[0].trim();
  }
  return req.ip || req.connection?.remoteAddress || '';
};

const hashIp = (ip) => {
  if (!ip) return null;
  const salt = process.env.PROFILE_VIEW_SALT || 'fin_profile_salt';
  return crypto.createHash('sha256').update(`${ip}:${salt}`).digest('hex');
};

const parseTags = (row) => {
  const tags = [];
  if (row.specialization) tags.push(row.specialization);
  if (row.expertise_areas && Array.isArray(row.expertise_areas)) {
    row.expertise_areas.forEach((item) => {
      if (item && typeof item === 'string') tags.push(item);
    });
  }
  if (row.expertise && typeof row.expertise === 'string') {
    row.expertise.split(',').map((t) => t.trim()).filter(Boolean).forEach((t) => tags.push(t));
  }
  return [...new Set(tags)];
};

const sanitizeUsernameBase = (value) => {
  return normalizeUsername(value).replace(/[^a-z0-9._-]/g, '');
};

const buildUsernameBase = (user) => {
  const nameBase = sanitizeUsernameBase(`${user.first_name || ''}${user.last_name || ''}`);
  const emailBase = sanitizeUsernameBase((user.email || '').split('@')[0] || '');
  let base = nameBase.length >= 3 ? nameBase : emailBase;
  if (!base || base.length < 3) {
    base = user.id ? `user${user.id}` : 'user';
  }
  return base.slice(0, 30);
};

const generateUniqueUsername = async (base) => {
  let candidate = base;
  let counter = 0;
  while (true) {
    const existing = await db.query(
      'SELECT 1 FROM users WHERE LOWER(username) = LOWER($1) LIMIT 1',
      [candidate]
    );
    if (existing.rows.length === 0) return candidate;
    counter += 1;
    const suffix = String(counter);
    const trimmed = base.slice(0, Math.max(3, 30 - suffix.length));
    candidate = `${trimmed}${suffix}`;
  }
};

const ensureUsername = async (user) => {
  if (user.username && USERNAME_REGEX.test(user.username)) {
    return user.username;
  }
  const base = buildUsernameBase(user);
  const unique = await generateUniqueUsername(base);
  await db.query('UPDATE users SET username = $1 WHERE id = $2', [unique, user.id]);
  return unique;
};


const buildAvatarUrl = (avatarUrl) => {
  if (!avatarUrl) return null;
  if (avatarUrl.startsWith('http')) return avatarUrl;
  const backend = process.env.BACKEND_URL;
  if (avatarUrl.startsWith('/uploads/')) return `${backend}${avatarUrl}`;
  if (avatarUrl.startsWith('uploads/')) return `${backend}/${avatarUrl}`;
  return `${backend}/uploads/avatars/${avatarUrl}`;
};

const getBaseUrl = (req) => {
  const forwardedProto = req.headers['x-forwarded-proto'];
  const proto = forwardedProto ? forwardedProto.split(',')[0] : req.protocol;
  return `${proto}://${req.get('host')}`;
};

const getFrontendBaseUrl = (req) => {
  if (process.env.FRONTEND_URL) {
    return process.env.FRONTEND_URL.replace(/\/$/, '');
  }
  return getBaseUrl(req);
};

const buildProfilePayload = (user, req, options = {}) => {
  const tags = parseTags(user);
  const avatarUrl = buildAvatarUrl(user.avatar_url);
  const fullName = `${user.first_name} ${user.last_name}`.trim();
  const verified = Boolean(user.is_verified || user.email_verified);
  const baseUrl = getFrontendBaseUrl(req);
  const username = user.username || '';
  const profileUrl = username ? `${baseUrl}/@${username}` : baseUrl;
  const shortCode = user.public_short_code || user.id?.toString(36) || '';
  const shortUrl = shortCode ? `${baseUrl}/p/${shortCode}` : '';

  return {
    id: user.id,
    fullName,
    username,
    bio: user.bio || '',
    avatarUrl,
    tags,
    links: user.public_links || {},
    views: user.public_profile_views || 0,
    isPublic: Boolean(user.is_public),
    allowIndexing: Boolean(user.allow_indexing),
    verified,
    profileUrl,
    shortUrl,
    shortCode,
    preview: Boolean(options.previewAllowed)
  };
};

const trackPublicProfileView = async (userId, req) => {
  const ip = getClientIp(req);
  const ipHash = hashIp(ip);
  const referrer = req.get('referer') || null;
  const userAgent = req.get('user-agent') || null;

  if (ipHash) {
    const existingView = await db.query(
      `SELECT 1 FROM public_profile_views
       WHERE user_id = $1 AND ip_hash = $2
         AND viewed_at > NOW() - INTERVAL '1 hour'
       LIMIT 1`,
      [userId, ipHash]
    );
    if (existingView.rows.length === 0) {
      await db.query(
        `INSERT INTO public_profile_views (user_id, ip_hash, referrer, user_agent)
         VALUES ($1, $2, $3, $4)`,
        [userId, ipHash, referrer, userAgent]
      );
      await db.query(
        'UPDATE users SET public_profile_views = public_profile_views + 1 WHERE id = $1',
        [userId]
      );
    }
    return;
  }

  await db.query(
    `INSERT INTO public_profile_views (user_id, ip_hash, referrer, user_agent)
     VALUES ($1, $2, $3, $4)`,
    [userId, ipHash, referrer, userAgent]
  );
  await db.query(
    'UPDATE users SET public_profile_views = public_profile_views + 1 WHERE id = $1',
    [userId]
  );
};

exports.createPreviewToken = async (req, res) => {
  try {
    const token = jwt.sign(
      { userId: req.userId, type: 'public_preview' },
      process.env.JWT_SECRET,
      { expiresIn: '15m' }
    );
    res.json({
      success: true,
      data: {
        token,
        expiresIn: 900
      }
    });
  } catch (error) {
    res.status(500).json({ success: false, message: 'Erro ao gerar token de preview' });
  }
};

exports.createShareToken = async (req, res) => {
  try {
    const userId = req.userId;
    const result = await db.query(
      'SELECT id, username, first_name, last_name, email FROM users WHERE id = $1 LIMIT 1',
      [userId]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ success: false, message: 'Usu\u00e1rio n\u00e3o encontrado' });
    }

    const user = result.rows[0];
    const username = await ensureUsername(user);

    const now = Math.floor(Date.now() / 1000);
    const ttlSeconds = getShareTokenTtlSeconds();
    const payload = {
      type: 'public_share',
      userId: user.id,
      username,
      exp: now + ttlSeconds
    };

    const token = createShareToken(payload);

    res.json({
      success: true,
      data: {
        token,
        expiresIn: ttlSeconds,
        username
      }
    });
  } catch (error) {
    console.error('Erro ao gerar token de partilha:', error);
    res.status(500).json({ success: false, message: 'Erro ao gerar token de partilha' });
  }
};

exports.resolveShortCode = async (req, res) => {
  try {
    const raw = (req.params.code || '').trim();
    const code = normalizeUsername(raw);
    if (!code || !SHORT_CODE_REGEX.test(code)) {
      return res.status(404).json({ success: false, message: 'Perfil nao encontrado' });
    }

    let userResult = await db.query(
      'SELECT username FROM users WHERE LOWER(public_short_code) = LOWER($1) LIMIT 1',
      [code]
    );

    if (userResult.rows.length === 0) {
      // Optional fallback: base36 user id
      const decodedId = parseInt(code, 36);
      if (!Number.isNaN(decodedId)) {
        userResult = await db.query('SELECT username FROM users WHERE id = $1 LIMIT 1', [decodedId]);
      }
    }

    if (userResult.rows.length === 0) {
      return res.status(404).json({ success: false, message: 'Perfil nao encontrado' });
    }

    res.json({ success: true, data: { username: userResult.rows[0].username } });
  } catch (error) {
    console.error('Erro ao resolver short code:', error);
    res.status(500).json({ success: false, message: 'Erro interno' });
  }
};

exports.getProfileByShareToken = async (req, res) => {
  try {
    const token = (req.params.token || '').trim();
    if (!token) {
      return res.status(404).json({ success: false, message: 'Perfil nao encontrado' });
    }

    const payload = decodeShareToken(token);
    if (!payload || payload.type !== 'public_share' || !payload.userId) {
      return res.status(404).json({ success: false, message: 'Perfil nao encontrado' });
    }

    if (payload.exp && payload.exp < Math.floor(Date.now() / 1000)) {
      return res.status(404).json({ success: false, message: 'Perfil nao encontrado' });
    }

    const result = await db.query(
      `SELECT u.id, u.first_name, u.last_name, u.username, u.bio, u.avatar_url, u.is_public, u.allow_indexing,
              u.public_profile_views, u.public_links, u.public_short_code, u.expertise, u.email_verified,
              mp.specialization, mp.expertise_areas, mp.is_verified
         FROM users u
         LEFT JOIN mentor_profiles mp ON u.id = mp.user_id
        WHERE u.id = $1
        LIMIT 1`,
      [payload.userId]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ success: false, message: 'Perfil nao encontrado' });
    }

    const user = result.rows[0];
    const previewAllowed = !user.is_public;

    if (user.is_public) {
      await trackPublicProfileView(user.id, req);
    }

    res.json({
      success: true,
      data: {
        profile: buildProfilePayload(user, req, { previewAllowed })
      }
    });
  } catch (error) {
    console.error('Erro ao buscar perfil por token:', error);
    res.status(500).json({ success: false, message: 'Erro interno' });
  }
};

exports.getPublicProfile = async (req, res) => {
  try {
    const rawUsername = req.params.username || '';
    const username = normalizeUsername(rawUsername);
    if (!username || !USERNAME_REGEX.test(username)) {
      return res.status(404).json({ success: false, message: 'Perfil nao encontrado' });
    }

    const result = await db.query(
      `SELECT u.id, u.first_name, u.last_name, u.username, u.bio, u.avatar_url, u.is_public, u.allow_indexing,
              u.public_profile_views, u.public_links, u.public_short_code, u.expertise, u.email_verified,
              mp.specialization, mp.expertise_areas, mp.is_verified
         FROM users u
         LEFT JOIN mentor_profiles mp ON u.id = mp.user_id
        WHERE LOWER(u.username) = LOWER($1)
        LIMIT 1`,
      [username]
    );

    if (result.rows.length === 0) {
      return res.status(404).json({ success: false, message: 'Perfil nao encontrado' });
    }

    const user = result.rows[0];

    let previewAllowed = false;
    const previewToken = req.query.preview_token;
    if (previewToken) {
      try {
        const decoded = jwt.verify(previewToken, process.env.JWT_SECRET);
        if (decoded.type === 'public_preview' && decoded.userId === user.id) {
          previewAllowed = true;
        }
      } catch (error) {
        previewAllowed = false;
      }
    }

    if (!user.is_public && !previewAllowed) {
      return res.status(404).json({ success: false, message: 'Perfil nao encontrado' });
    }

    if (!previewAllowed && user.is_public) {
      await trackPublicProfileView(user.id, req);
    }

    res.json({
      success: true,
      data: {
        profile: buildProfilePayload(user, req, { previewAllowed })
      }
    });
  } catch (error) {
    console.error('Erro ao buscar perfil publico:', error);
    res.status(500).json({ success: false, message: 'Erro interno' });
  }
};
