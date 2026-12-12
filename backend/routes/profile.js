// routes/profile.js
const express = require('express');
const router = express.Router();
const profileController = require('../controllers/profileController');
const { authenticate } = require('../middlewares/auth');

// Todas as rotas requerem autenticação
router.use(authenticate);

// Estatísticas do usuário
router.get('/stats', profileController.getUserStats);

// Mentorias ativas
router.get('/active-mentorships', profileController.getActiveMentorships);

// Próximas sessões
router.get('/upcoming-sessions', profileController.getUpcomingSessions);

// Configurações
router.get('/settings', profileController.getSettings);
router.put('/settings', profileController.updateSettings);

// Informações da conta
router.get('/account-info', profileController.getAccountInfo);

// Compartilhamento
router.post('/share-profile', profileController.shareProfile);

// Analytics do perfil publico
router.get('/public-analytics', profileController.getPublicProfileAnalytics);

module.exports = router;
