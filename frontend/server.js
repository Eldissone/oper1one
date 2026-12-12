const express = require('express');
const path = require('path');
const fs = require('fs');
const http = require('http');
const https = require('https');
require('dotenv').config();

const app = express();

// 🔥 PORTA CORRETA
const PORT = process.env.PORT || 10000;
const HOST = '0.0.0.0';

// 🎯 CONFIGURAÇÃO DE AMBIENTE
const isProduction = process.env.NODE_ENV === 'production';
const BACKEND_URL = process.env.BACKEND_URL;

console.log('🚀 Iniciando Oper1One Frontend...');
console.log('🌐 Ambiente:', process.env.NODE_ENV || 'development');
console.log('🔗 Backend:', BACKEND_URL);
console.log('📡 Porta:', PORT);

// ─────────────────────────────────────────────────────────────
// 🎯 SERVIR ESTÁTICOS (DEVE FICAR NO TOPO)
// Serve arquivos estáticos (CSS, JS, Imagens, Fontes) prioritariamente
// ─────────────────────────────────────────────────────────────
app.use(express.static(__dirname));
app.use('/src', express.static(path.join(__dirname, 'src')));

const TEMPLATE_PATHS = {
  profile: path.join(__dirname, 'public-profile.html'),
  notFound: path.join(__dirname, 'public-profile-404.html')
};

let publicProfileTemplate = null;
let publicProfileNotFoundTemplate = null;

const loadTemplates = () => {
  if (!publicProfileTemplate && fs.existsSync(TEMPLATE_PATHS.profile)) {
    publicProfileTemplate = fs.readFileSync(TEMPLATE_PATHS.profile, 'utf8');
  }
  if (!publicProfileNotFoundTemplate && fs.existsSync(TEMPLATE_PATHS.notFound)) {
    publicProfileNotFoundTemplate = fs.readFileSync(TEMPLATE_PATHS.notFound, 'utf8');
  }
};

const escapeHtml = (value = '') => String(value)
  .replace(/&/g, '&amp;')
  .replace(/</g, '&lt;')
  .replace(/>/g, '&gt;')
  .replace(/"/g, '&quot;')
  .replace(/'/g, '&#39;');

const escapeAttr = (value = '') => escapeHtml(value).replace(/\n/g, ' ');

const truncate = (value = '', length = 160) => {
  const textValue = String(value || '').trim();
  if (textValue.length <= length) return textValue;
  return textValue.slice(0, length - 1).trim() + '?';
};

const serializeJson = (value) => {
  return JSON.stringify(value)
    .replace(/</g, '\\u003c')
    .replace(/>/g, '\\u003e')
    .replace(/&/g, '\\u0026');
};

const resolveAvatarUrl = (avatarUrl) => {
  if (!avatarUrl) return null;

  const cleanUrl = avatarUrl.replace(/undefined\//g, '');

  if (cleanUrl.startsWith('http')) {
    return cleanUrl;
  }

  if (cleanUrl.startsWith('/uploads/')) {
    return `${BACKEND_URL}${cleanUrl}`;
  }

  if (cleanUrl.startsWith('uploads/')) {
    return `${BACKEND_URL}/${cleanUrl}`;
  }

  return `${BACKEND_URL}/uploads/avatars/${cleanUrl}`;
};

const buildInitials = (fullName = '', username = '') => {
  const source = (fullName || username || 'F').trim();
  const parts = source.split(/\s+/).filter(Boolean);
  const initials = parts.slice(0, 2).map(part => part[0].toUpperCase()).join('');
  return initials || 'F';
};

const getBaseUrl = (req) => {
  const forwardedProto = req.headers['x-forwarded-proto'];
  const proto = forwardedProto ? forwardedProto.split(',')[0] : req.protocol;
  return `${proto}://${req.get('host')}`;
};

const requestJson = (url, headers = {}) => new Promise((resolve, reject) => {
  try {
    const target = new URL(url);
    const lib = target.protocol === 'https:' ? https : http;
    const req = lib.request(target, { method: 'GET', headers }, (res) => {
      let body = '';
      res.on('data', chunk => { body += chunk; });
      res.on('end', () => {
        let json = null;
        if (body) {
          try {
            json = JSON.parse(body);
          } catch (error) {
            json = null;
          }
        }
        resolve({ status: res.statusCode || 500, data: json });
      });
    });
    req.on('error', reject);
    req.end();
  } catch (error) {
    reject(error);
  }
});

const renderPublicProfileHtml = (profile, req, options = {}) => {
  loadTemplates();
  if (!publicProfileTemplate) {
    return '<h1>Perfil</h1>';
  }

  const baseUrl = getBaseUrl(req);
  const username = profile.username || '';
  const fullName = profile.fullName || `@${username}`;
  const bio = profile.bio || 'Perfil Público na Oper1One.';
  const description = truncate(bio, 180);
  const profileUrl = username ? `${baseUrl}/@${username}` : baseUrl;
  const shortCode = profile.shortCode || '';
  const shortUrl = shortCode ? `${baseUrl}/p/${shortCode}` : '';
  const resolvedAvatarUrl = resolveAvatarUrl(profile.avatarUrl);
  const avatarUrl = resolvedAvatarUrl || `${baseUrl}/src/public/Oper1One.ico`;
  const previewToken = options.previewToken || '';
  const shareToken = options.shareToken || '';
  const shareUrl = shareToken
    ? `${baseUrl}/s/${shareToken}`
    : (previewToken ? `${profileUrl}?preview_token=${previewToken}` : (shortUrl || profileUrl));
  const views = profile.views ?? 0;
  const verified = Boolean(profile.verified);
  const preview = Boolean(profile.preview);
  const tags = Array.isArray(profile.tags) ? profile.tags : [];
  const links = profile.links && typeof profile.links === 'object' ? profile.links : {};
  const allowIndexing = profile.allowIndexing !== false;
  const canonicalUrl = (shareToken || previewToken) ? shareUrl : profileUrl;

  const robotsMeta = options.forceNoIndex || !allowIndexing
    ? '<meta name="robots" content="noindex">'
    : '';

  const tagsHtml = tags.length
    ? tags.map(tag => `<span class="tag">${escapeHtml(tag)}</span>`).join('')
    : '<span class="tag tag-empty">Sem Áreas definidas</span>';

  const linkMeta = {
    website: { label: 'Website', icon: 'fa-globe', style: 'fa-solid' },
    linkedin: { label: 'LinkedIn', icon: 'fa-linkedin-in', style: 'fa-brands' },
    twitter: { label: 'Twitter/X', icon: 'fa-x-twitter', style: 'fa-brands' },
    instagram: { label: 'Instagram', icon: 'fa-instagram', style: 'fa-brands' },
    github: { label: 'GitHub', icon: 'fa-github', style: 'fa-brands' },
    youtube: { label: 'YouTube', icon: 'fa-youtube', style: 'fa-brands' },
    tiktok: { label: 'TikTok', icon: 'fa-tiktok', style: 'fa-brands' }
  };

  const linksHtml = Object.keys(linkMeta)
    .filter(key => links[key])
    .map(key => {
      const meta = linkMeta[key];
      return `<a class="link-pill" href="${escapeAttr(links[key])}" target="_blank" rel="noopener">
        <i class="${meta.style} ${meta.icon}"></i>
        <span>${escapeHtml(meta.label)}</span>
      </a>`;
    })
    .join('') || '<span class="link-empty">Sem links externos</span>';

  const avatarHtml = resolvedAvatarUrl
    ? `<img src="${escapeAttr(resolvedAvatarUrl)}" alt="Foto de ${escapeAttr(fullName)}" loading="lazy" decoding="async">`
    : `${escapeHtml(buildInitials(fullName, username))}`;

  const verifiedBadge = verified
    ? '<span class="badge badge-verified"><i class="fa-solid fa-circle-check"></i>Verificado</span>'
    : '';

  const previewBadge = preview
    ? '<span class="badge badge-preview">Preview privado</span>'
    : '';

  const schema = {
    '@context': 'https://schema.org',
    '@type': 'ProfilePage',
    name: fullName,
    url: profileUrl,
    description: bio,
    image: avatarUrl,
    mainEntity: {
      '@type': 'Person',
      name: fullName,
      url: profileUrl,
      identifier: username,
      description: bio,
      sameAs: Object.values(links).filter(Boolean)
    }
  };

  const profileData = {
    fullName,
    username,
    bio,
    avatarUrl: resolvedAvatarUrl || null,
    tags,
    links,
    views,
    verified,
    profileUrl,
    shortUrl,
    shareUrl,
    shareToken: shareToken || null,
    secureShare: Boolean(shareToken),
    isPublic: Boolean(profile.isPublic),
    allowIndexing,
    preview,
    previewToken: previewToken || null
  };

  const replacements = {
    TITLE: escapeHtml(`${fullName} (@${username}) | Oper1One`),
    DESCRIPTION: escapeAttr(description),
    OG_TITLE: escapeAttr(fullName),
    OG_DESCRIPTION: escapeAttr(description),
    OG_IMAGE: escapeAttr(avatarUrl),
    OG_URL: escapeAttr(canonicalUrl),
    TW_TITLE: escapeAttr(fullName),
    TW_DESCRIPTION: escapeAttr(description),
    TW_IMAGE: escapeAttr(avatarUrl),
    CANONICAL: escapeAttr(canonicalUrl),
    ROBOTS_META: robotsMeta,
    FULL_NAME: escapeHtml(fullName),
    USERNAME: escapeHtml(username),
    BIO: escapeHtml(bio),
    TAGS_HTML: tagsHtml,
    LINKS_HTML: linksHtml,
    AVATAR_HTML: avatarHtml,
    VERIFIED_BADGE: verifiedBadge,
    PREVIEW_BADGE: previewBadge,
    VIEWS: escapeHtml(String(views)),
    PROFILE_URL: escapeHtml(profileUrl),
    SHORT_URL: escapeHtml(shortUrl || '-'),
    SCHEMA_JSON: serializeJson(schema),
    PROFILE_DATA: serializeJson(profileData)
  };

  let html = publicProfileTemplate;
  Object.keys(replacements).forEach((key) => {
    const value = String(replacements[key]).replace(/\$/g, '$$$$');
    html = html.replace(new RegExp(`{{${key}}}`, 'g'), value);
  });

  return html;
};

const renderPublicProfileNotFound = (req, username = '') => {
  loadTemplates();
  const baseUrl = getBaseUrl(req);
  if (!publicProfileNotFoundTemplate) {
    return '<h1>Perfil Não encontrado</h1>';
  }
  return publicProfileNotFoundTemplate
    .replace(/{{USERNAME}}/g, escapeHtml(username))
    .replace(/{{BASE_URL}}/g, escapeAttr(baseUrl));
};

// 🎯 GERAR env.js DINÂMICO
app.get('/src/js/env.js', (req, res) => {
  res.setHeader('Content-Type', 'application/javascript');

  res.send(`
    const BACKEND_URL = '${BACKEND_URL}';
    const API_BASE = BACKEND_URL + '/api';
    const IS_LOCAL = ${BACKEND_URL ? BACKEND_URL.includes('localhost') : false};

    window.BACKEND_URL = BACKEND_URL;
    window.API_BASE = API_BASE;
    window.IS_LOCAL = IS_LOCAL;

    console.log('🚀 Oper1One Frontend');
    console.log('🔗 Backend:', BACKEND_URL);
    console.log('📡 API:', API_BASE);
  `);
});

// 🎯 PERFIL PÚBLICO SSR
app.get(['/u/:username', '/@:username'], async (req, res) => {
  const username = (req.params.username || '').trim();
  if (!username) {
    res.status(404).set('Cache-Control', 'no-store').send(renderPublicProfileNotFound(req));
    return;
  }

  const previewToken = req.query.preview_token;
  const apiUrl = `${BACKEND_URL}/api/public/profile/${encodeURIComponent(username)}${previewToken ? `?preview_token=${encodeURIComponent(previewToken)}` : ''}`;

  try {
    const headers = {
      'x-forwarded-for': req.headers['x-forwarded-for'] || req.socket?.remoteAddress || '',
      'user-agent': req.get('user-agent') || '',
      'accept': 'application/json'
    };

    const { data } = await requestJson(apiUrl, headers);
    if (!data || !data.success || !data.data?.profile) {
      res.status(404).set('Cache-Control', 'no-store').send(renderPublicProfileNotFound(req, username));
      return;
    }

    const profile = data.data.profile;
    const html = renderPublicProfileHtml(profile, req, { forceNoIndex: Boolean(previewToken), previewToken });

    if (profile.isPublic && !previewToken) {
      res.set('Cache-Control', 'public, max-age=60, stale-while-revalidate=30');
    } else {
      res.set('Cache-Control', 'no-store');
    }

    res.status(200).send(html);
  } catch (error) {
    console.error('Erro ao renderizar perfil Público:', error);
    res.status(500).set('Cache-Control', 'no-store').send(renderPublicProfileNotFound(req, username));
  }
});

// 🎯 Link seguro /s/:token
app.get('/s/:token', async (req, res) => {
  const token = (req.params.token || '').trim();
  if (!token) {
    res.status(404).set('Cache-Control', 'no-store').send(renderPublicProfileNotFound(req));
    return;
  }

  try {
    const headers = {
      'x-forwarded-for': req.headers['x-forwarded-for'] || req.socket?.remoteAddress || '',
      'user-agent': req.get('user-agent') || '',
      'accept': 'application/json'
    };

    const apiUrl = `${BACKEND_URL}/api/public/share/${encodeURIComponent(token)}`;
    const { data } = await requestJson(apiUrl, headers);

    if (!data || !data.success || !data.data?.profile) {
      res.status(404).set('Cache-Control', 'no-store').send(renderPublicProfileNotFound(req));
      return;
    }

    const profile = data.data.profile;
    const html = renderPublicProfileHtml(profile, req, { forceNoIndex: true, shareToken: token });
    res.set('Cache-Control', 'no-store');
    res.status(200).send(html);
  } catch (error) {
    console.error('Erro ao renderizar link seguro:', error);
    res.status(500).set('Cache-Control', 'no-store').send(renderPublicProfileNotFound(req));
  }
});

// 🎯 Link curto /p/:code
app.get('/p/:code', async (req, res) => {
  const code = (req.params.code || '').trim();
  if (!code) {
    res.status(404).set('Cache-Control', 'no-store').send(renderPublicProfileNotFound(req));
    return;
  }

  try {
    const headers = {
      'x-forwarded-for': req.headers['x-forwarded-for'] || req.socket?.remoteAddress || '',
      'user-agent': req.get('user-agent') || '',
      'accept': 'application/json'
    };

    const apiUrl = `${BACKEND_URL}/api/public/resolve/${encodeURIComponent(code)}`;
    const { data } = await requestJson(apiUrl, headers);

    if (!data || !data.success || !data.data?.username) {
      res.status(404).set('Cache-Control', 'no-store').send(renderPublicProfileNotFound(req));
      return;
    }

    const previewToken = req.query.preview_token;
    const target = previewToken
      ? `/@${data.data.username}?preview_token=${encodeURIComponent(previewToken)}`
      : `/@${data.data.username}`;

    res.redirect(302, target);
  } catch (error) {
    console.error('Erro ao resolver link curto:', error);
    res.status(500).set('Cache-Control', 'no-store').send(renderPublicProfileNotFound(req));
  }
});

// ─────────────────────────────────────────────────────────────
// 🎯 URLs AMIGÁVEIS – sem extensão .html
// ─────────────────────────────────────────────────────────────
const PAGES_DIR = path.join(__dirname, 'src', 'pages');

const PAGE_MAP = {
  'login':             'login.html',
  'register':          'register.html',
  'reset-password':    'reset-password.html',
  'forgot-password':   'forgot-password.html',
  'feed':              'feed.html',
  'mentores':          'mentores.html',
  'mentoria':          'mentoria.html',
  'perfil':            'perfil.html',
  'perfil-mentor':     'perfilMentor.html',
  'areas-mentorias':   'areasMentorias.html',
  'planos':            'planos.html',
  'config':            'config.html',
  'chat':              'chat.html',
  'sessao':            'sessao.html',
  'sobre':             'sobre.html',
  'workspace':         'workspace.html',
};

Object.entries(PAGE_MAP).forEach(([slug, file]) => {
  app.get(`/${slug}`, (req, res) => {
    res.sendFile(path.join(PAGES_DIR, file));
  });
});

// Dashboard
app.get('/dashboard', (req, res) => {
  res.sendFile(path.join(__dirname, 'src', 'dashboard', 'index.html'));
});

// 🎯 Redirecionamentos de Compatibilidade
app.get('/src/pages/:file', (req, res) => {
  const file = req.params.file.replace(/\.html$/i, '');
  const entry = Object.entries(PAGE_MAP).find(
    ([, f]) => f === req.params.file || f.replace(/\.html$/i, '') === file
  );
  const slug = entry ? entry[0] : file;
  const qs = Object.keys(req.query).length
    ? '?' + new URLSearchParams(req.query).toString()
    : '';
  res.redirect(301, `/${slug}${qs}`);
});

app.get('/pages/:file', (req, res) => {
  const file = req.params.file.replace(/\.html$/i, '');
  const entry = Object.entries(PAGE_MAP).find(
    ([, f]) => f === req.params.file || f.replace(/\.html$/i, '') === file
  );
  const slug = entry ? entry[0] : file;
  const qs = Object.keys(req.query).length
    ? '?' + new URLSearchParams(req.query).toString()
    : '';
  res.redirect(301, `/${slug}${qs}`);
});

// 🎯 SPA FALLBACK / ROTA RAIZ
app.get('/', (req, res) => {
  const filePath = path.join(__dirname, 'index.html');

  if (fs.existsSync(filePath)) {
    res.sendFile(filePath);
  } else {
    res.status(404).send('index.html não encontrado');
  }
});

// 🎯 INICIAR SERVIDOR (Apenas fora da produção Vercel)
if (!process.env.VERCEL) {
  app.listen(PORT, HOST, () => {
    console.log(`
============================================
✅ Oper1One FRONTEND EM EXECUÇÃO (LOCAL)
============================================
🌍 URL: http://${HOST}:${PORT}
🔗 Backend: ${BACKEND_URL}
============================================
    `);
  });
}

// 🎯 EXPORTAÇÃO EXPRESS PARA O VERCEL SERVERLESS
module.exports = app;