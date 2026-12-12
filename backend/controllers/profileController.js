// controllers/profileController.js
const db = require('../config/database');
const { createShareToken, getShareTokenTtlSeconds } = require('../utils/shareToken');

exports.getUserStats = async (req, res) => {
  try {
    const result = await db.query(
      'SELECT COALESCE(progress, 0) AS progress, COALESCE(streak, 0) AS streak FROM users WHERE id = $1',
      [req.userId]
    );
    const stats = result.rows[0] || { progress: 0, streak: 0 };
    res.json({ success: true, data: { progress: Number(stats.progress) || 0, streak: Number(stats.streak) || 0 } });
  } catch (error) {
    console.error('Erro ao buscar estatisticas do usuario:', error);
    res.status(500).json({ success: false, message: 'Erro ao buscar estatisticas' });
  }
};
exports.getSettings = async (req, res) => {
  try {
    res.json({
      success: true,
      data: {
        notifications: {
          email: true,
          push: true,
          sms: false,
          reminders: true
        },
        privacy: {
          profileVisible: true,
          showProgress: true,
          showRating: true
        },
        theme: 'system'
      }
    });
  } catch (error) {
    console.error('?? Erro ao buscar configura??es:', error);
    res.status(500).json({
      success: false,
      message: 'Erro interno do servidor'
    });
  }
};

exports.updateSettings = async (req, res) => {
  try {
    res.json({
      success: true,
      message: 'Configura??es atualizadas com sucesso'
    });
  } catch (error) {
    console.error('?? Erro ao atualizar configura??es:', error);
    res.status(500).json({
      success: false,
      message: 'Erro interno do servidor'
    });
  }
};

exports.getAccountInfo = async (req, res) => {
  try {
    const userId = req.userId;

    const userQuery = 'SELECT plan, status, created_at, last_login FROM users WHERE id = $1';
    const userResult = await db.query(userQuery, [userId]);
    const user = userResult.rows[0] || {
      plan: 'basic',
      status: 'active',
      created_at: new Date(),
      last_login: null
    };

    res.json({
      success: true,
      data: {
        plan: user.plan || 'basic',
        status: user.status === 'active' ? 'Ativo' : 'Inativo',
        nextBilling: '?',
        joinedDate: new Date(user.created_at).toLocaleDateString('pt-BR'),
        lastLogin: user.last_login ? new Date(user.last_login).toLocaleDateString('pt-BR') : '?'
      }
    });

  } catch (error) {
    console.error('?? Erro ao buscar informa??es da conta:', error);
    res.json({
      success: true,
      data: {
        plan: 'basic',
        status: 'Ativo',
        nextBilling: '?',
        joinedDate: new Date().toLocaleDateString('pt-BR'),
        lastLogin: '?'
      }
    });
  }
};

exports.shareProfile = async (req, res) => {
  try {
    const userId = req.userId;
    const { platform } = req.body;


    const userQuery = 'SELECT first_name, last_name, username, is_public FROM users WHERE id = $1';
    const userResult = await db.query(userQuery, [userId]);

    const user = userResult.rows[0] || {
      first_name: 'Usu?rio',
      last_name: 'FIN',
      username: null,
      is_public: false
    };

    const baseUrl = (process.env.FRONTEND_URL || `${req.protocol}://${req.get('host')}`).replace(/\/$/, '');
    const username = user.username;
    if (!username) {
      return res.status(400).json({
        success: false,
        message: 'Defina um username antes de compartilhar'
      });
    }
    const profileUrl = `${baseUrl}/@${username}`;
    const userName = `${user.first_name} ${user.last_name}`;
    const now = Math.floor(Date.now() / 1000);
    const ttlSeconds = getShareTokenTtlSeconds();
    let secureUrl = null;

    try {
      const token = createShareToken({
        type: 'public_share',
        userId,
        username,
        exp: now + ttlSeconds
      });
      secureUrl = `${baseUrl}/s/${token}`;
    } catch (error) {
      console.warn('N\u00e3o foi poss\u00edvel gerar link seguro:', error.message);
    }

    const shareTarget = secureUrl || profileUrl;
    let shareUrl;
    switch (platform) {
      case 'whatsapp':
        shareUrl = `https://wa.me/?text=Confira meu perfil na FIN: ${shareTarget}`;
        break;
      case 'linkedin':
        shareUrl = `https://www.linkedin.com/sharing/share-offsite/?url=${encodeURIComponent(shareTarget)}`;
        break;
      case 'twitter':
        shareUrl = `https://twitter.com/intent/tweet?text=Conhe?a ${encodeURIComponent(userName)} na FIN&url=${encodeURIComponent(shareTarget)}`;
        break;
      default:
        shareUrl = shareTarget;
    }

    res.json({
      success: true,
      data: {
        shareUrl,
        profileUrl,
        secureUrl,
        expiresIn: ttlSeconds,
        userName,
        isPublic: Boolean(user.is_public)
      }
    });

  } catch (error) {
    console.error('?? Erro ao compartilhar perfil:', error);
    res.status(500).json({
      success: false,
      message: 'Erro interno do servidor'
    });
  }
};

// Estatisticas do perfil publico (para painel do usuario)
exports.getPublicProfileAnalytics = async (req, res) => {
  try {
    const userId = req.userId;

    const userResult = await db.query(
      'SELECT public_profile_views, is_public, username, public_short_code FROM users WHERE id = $1',
      [userId]
    );
    const user = userResult.rows[0] || {};

    const sourcesResult = await db.query(
      `SELECT
         COALESCE(NULLIF(split_part(referrer, '/', 3), ''), 'Direto') as source,
         COUNT(*) as views
       FROM public_profile_views
       WHERE user_id = $1
       GROUP BY source
       ORDER BY views DESC
       LIMIT 5`,
      [userId]
    );

    const dailyResult = await db.query(
      `SELECT DATE(viewed_at) as day, COUNT(*) as views
       FROM public_profile_views
       WHERE user_id = $1
         AND viewed_at > NOW() - INTERVAL '30 days'
       GROUP BY day
       ORDER BY day ASC`,
      [userId]
    );

    const uniqueResult = await db.query(
      `SELECT COUNT(DISTINCT ip_hash) as unique_views
       FROM public_profile_views
       WHERE user_id = $1
         AND ip_hash IS NOT NULL`,
      [userId]
    );

    res.json({
      success: true,
      data: {
        totalViews: parseInt(user.public_profile_views || 0, 10),
        uniqueViews: parseInt(uniqueResult.rows[0]?.unique_views || 0, 10),
        isPublic: Boolean(user.is_public),
        username: user.username || null,
        shortCode: user.public_short_code || (userId ? userId.toString(36) : null),
        sources: sourcesResult.rows.map(row => ({
          source: row.source,
          views: parseInt(row.views, 10)
        })),
        last30Days: dailyResult.rows.map(row => ({
          day: row.day,
          views: parseInt(row.views, 10)
        }))
      }
    });
  } catch (error) {
    console.error('Erro ao buscar analytics do perfil publico:', error);
    res.json({
      success: true,
      data: {
        totalViews: 0,
        uniqueViews: 0,
        isPublic: false,
        username: null,
        shortCode: null,
        sources: [],
        last30Days: []
      }
    });
  }
};
