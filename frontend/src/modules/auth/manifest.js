module.exports = {
  id: 'auth',
  name: 'Authentication',
  routes: [
    { path: '/login', page: 'pages/login.html', legacy: ['login.html'] },
    { path: '/register', page: 'pages/register.html', legacy: ['register.html'] },
    { path: '/forgot-password', page: 'pages/forgot-password.html', legacy: ['forgot-password.html'] },
    { path: '/reset-password', page: 'pages/reset-password.html', legacy: ['reset-password.html'] }
  ]
};
