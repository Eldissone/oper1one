module.exports = {
  id: 'about',
  name: 'About and marketing pages',
  routes: [
    { path: '/', page: 'pages/home.html', legacy: ['index.html'] },
    { path: '/sobre', page: 'pages/sobre.html', legacy: ['sobre.html'] }
  ]
};
