module.exports = {
  id: 'users',
  name: 'User profiles and settings',
  routes: [
    { path: '/perfil', page: 'pages/perfil.html', legacy: ['perfil.html'] },
    { path: '/config', page: 'pages/config.html', legacy: ['config.html'] },
    { path: '/public-profile.html', page: 'pages/public-profile.html', legacy: ['public-profile.html'] },
    { path: '/public-profile-404.html', page: 'pages/public-profile-404.html', legacy: ['public-profile-404.html'] }
  ]
};
