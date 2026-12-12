// routes/auth.js - VERSÃO FUNCIONAL
const express = require('express');
const { body } = require('express-validator');
const authController = require('../controllers/authController');
const { authenticate } = require('../middlewares/auth'); 
const adminMiddleware = require('../middlewares/adminMiddleware');
const { authRateLimit, authResetRateLimit } = require('../middlewares/publicRateLimit');

const router = express.Router();


// Validações de registro
const registerValidation = [
  body('firstName')
    .notEmpty().withMessage('Nome é obrigatório')
    .isLength({ min: 2 }).withMessage('Nome deve ter pelo menos 2 caracteres'),
  body('lastName')
    .notEmpty().withMessage('Sobrenome é obrigatório')
    .isLength({ min: 2 }).withMessage('Sobrenome deve ter pelo menos 2 caracteres'),
  body('email')
    .isEmail().withMessage('Email deve ser válido')
    .normalizeEmail({
      gmail_remove_dots: false,
      gmail_remove_subaddress: false,
      gmail_convert_googlemaildotcom: false,
      all_lowercase: true
    }),
  body('password')
    .isLength({ min: 8 }).withMessage('Senha deve ter pelo menos 8 caracteres')
];

// Validações de login
const loginValidation = [
  body('email')
    .isEmail().withMessage('Email deve ser válido')
    .normalizeEmail({
      gmail_remove_dots: false,
      gmail_remove_subaddress: false,
      gmail_convert_googlemaildotcom: false,
      all_lowercase: true
    }),
  body('password')
    .notEmpty().withMessage('Senha é obrigatória')
];

// Validações de recuperação de senha
const forgotPasswordValidation = [
  body('email')
    .isEmail().withMessage('Email deve ser v?lido')
    .normalizeEmail({
      gmail_remove_dots: false,
      gmail_remove_subaddress: false,
      gmail_convert_googlemaildotcom: false,
      all_lowercase: true
    })
];

const resetPasswordValidation = [
  body('token')
    .notEmpty().withMessage('Token é obrigatório'),
  body('newPassword')
    .isLength({ min: 8 }).withMessage('Nova senha deve ter pelo menos 8 caracteres')
];

// 🔄 ROTAS PÚBLICAS
router.post('/register', authRateLimit, registerValidation, authController.register);
router.post('/login', authRateLimit, loginValidation, authController.login);

// 🔐 ROTAS DE RECUPERAÇÃO DE SENHA
router.post('/forgot-password', authResetRateLimit, forgotPasswordValidation, authController.forgotPassword);
router.post('/reset-password', authResetRateLimit, resetPasswordValidation, authController.resetPassword);
router.post('/verify-reset-token', authResetRateLimit, authController.verifyResetToken);

router.get('/oauth/google', authRateLimit, authController.oauthGoogleStart);
router.get('/oauth/google/callback', authRateLimit, authController.oauthGoogleCallback);
router.get('/oauth/linkedin', authRateLimit, authController.oauthLinkedInStart);
router.get('/oauth/linkedin/callback', authRateLimit, authController.oauthLinkedInCallback);

// 👥 Rota de debug (listar usuários) - protegida (admin)
router.get('/users', authenticate, adminMiddleware, authController.listUsers);

// 🔄 ROTAS PROTEGIDAS - ATUALIZAÇÃO DE PERFIL
router.get('/profile', authenticate, authController.getProfile);
router.put('/profile', authenticate, authController.updateProfile);
router.put('/password', authenticate, authController.updatePassword);

// ⚠️ ROTA DE AVATAR COMENTADA TEMPORARIAMENTE
// router.post('/avatar', authenticate, upload.single('avatar'), authController.updateAvatar);


module.exports = router;
