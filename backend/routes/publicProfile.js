const express = require('express');
const router = express.Router();

const publicProfileController = require('../controllers/publicProfileController');
const { authenticate } = require('../middlewares/auth');
const { publicRateLimit } = require('../middlewares/publicRateLimit');

router.get('/profile/:username', publicRateLimit, publicProfileController.getPublicProfile);
router.get('/resolve/:code', publicRateLimit, publicProfileController.resolveShortCode);
router.post('/preview-token', authenticate, publicProfileController.createPreviewToken);
router.post('/share-token', authenticate, publicProfileController.createShareToken);
router.get('/share/:token', publicRateLimit, publicProfileController.getProfileByShareToken);

module.exports = router;
