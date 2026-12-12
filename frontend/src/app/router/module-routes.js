const path = require('node:path');

const definitions = [
  {
    id: 'auth',
    load: () => require('../../modules/auth/manifest'),
    fallback: [
      ['/login', 'pages/login.html', 'login.html'],
      ['/register', 'pages/register.html', 'register.html'],
      ['/forgot-password', 'pages/forgot-password.html', 'forgot-password.html'],
      ['/reset-password', 'pages/reset-password.html', 'reset-password.html']
    ]
  },
  {
    id: 'users',
    load: () => require('../../modules/users/manifest'),
    fallback: [
      ['/perfil', 'pages/perfil.html', 'perfil.html'],
      ['/config', 'pages/config.html', 'config.html'],
      ['/public-profile.html', 'pages/public-profile.html', 'public-profile.html'],
      ['/public-profile-404.html', 'pages/public-profile-404.html', 'public-profile-404.html']
    ]
  },
  {
    id: 'feed',
    load: () => require('../../modules/feed/manifest'),
    fallback: [['/feed', 'pages/feed.html', 'feed.html']]
  },
  {
    id: 'about',
    load: () => require('../../modules/about/manifest'),
    fallback: [['/', 'pages/home.html', 'index.html'], ['/sobre', 'pages/sobre.html', 'sobre.html']]
  },
  {
    id: 'admin',
    load: () => require('../../modules/admin/manifest'),
    fallback: [['/admin', 'pages/index.html', 'admin/index.html']]
  }
];

const routes = [];
const failedModules = [];

for (const definition of definitions) {
  try {
    const manifest = definition.load();
    if (manifest.id !== definition.id || !Array.isArray(manifest.routes)) {
      throw new Error('Invalid module manifest contract');
    }

    for (const route of manifest.routes) {
      routes.push({
        ...route,
        moduleId: manifest.id,
        file: path.join(__dirname, '..', '..', 'modules', manifest.id, route.page)
      });
    }
  } catch (error) {
    failedModules.push(definition.id);
    console.error(`[module:${definition.id}] Manifest failed to load:`, error.message);
    for (const [routePath, page, legacyPath] of definition.fallback) {
      routes.push({
        path: routePath,
        page,
        legacy: [legacyPath],
        moduleId: definition.id,
        file: null
      });
    }
  }
}

module.exports = routes;
module.exports.failedModules = failedModules;
