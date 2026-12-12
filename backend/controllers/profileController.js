// controllers/profileController.js
const db = require('../config/database');
const { createShareToken, getShareTokenTtlSeconds } = require('../utils/shareToken');

exports.getUserStats = async (req, res) => {
  try {
    const userId = req.userId;
    const role = req.user?.role || 'mentee';

    const statsQuery = role === 'mentor' ? `
      SELECT
        (SELECT COUNT(*) FROM mentorias WHERE mentor_id = $1 AND disponivel = true) as active_mentorships,
        (SELECT COUNT(*) FROM sessoes WHERE mentor_id = $1 AND status = 'concluida') as completed_sessions,
        (SELECT COUNT(*) FROM sessoes
          WHERE mentor_id = $1 AND status = 'agendada'
            AND data_sessao IS NOT NULL AND hora IS NOT NULL
            AND (data_sessao::timestamp + hora) > NOW()) as upcoming_sessions,
        COALESCE(u.progress, 0) as progress,
        COALESCE(u.streak, 0) as streak
      FROM users u
      WHERE u.id = $1
    ` : `
      SELECT
        (SELECT COUNT(*) FROM inscricoes WHERE user_id = $1 AND status = 'ativa') as active_mentorships,
        (SELECT COUNT(*) FROM sessoes WHERE user_id = $1 AND status = 'concluida') as completed_sessions,
        (SELECT COUNT(*) FROM sessoes
          WHERE user_id = $1 AND status = 'agendada'
            AND data_sessao IS NOT NULL AND hora IS NOT NULL
            AND (data_sessao::timestamp + hora) > NOW()) as upcoming_sessions,
        COALESCE(u.progress, 0) as progress,
        COALESCE(u.streak, 0) as streak
      FROM users u
      WHERE u.id = $1
    `;

    const statsResult = await db.query(statsQuery, [userId]);
    const stats = statsResult.rows[0] || {
      active_mentorships: 0,
      completed_sessions: 0,
      upcoming_sessions: 0,
      progress: 0,
      streak: 0
    };

    res.json({
      success: true,
      data: {
        mentorships: parseInt(stats.active_mentorships) || 0,
        sessions: parseInt(stats.completed_sessions) || 0,
        upcomingSessions: parseInt(stats.upcoming_sessions) || 0,
        progress: parseInt(stats.progress) || 0,
        rating: 4.8,
        streak: parseInt(stats.streak) || 0,
        hoursMentored: 0
      }
    });

  } catch (error) {
    console.error('?? Erro ao buscar estat?sticas:', error);
    res.json({
      success: true,
      data: {
        mentorships: 0,
        sessions: 0,
        upcomingSessions: 0,
        progress: 0,
        rating: 0,
        streak: 0,
        hoursMentored: 0
      }
    });
  }
};

exports.getActiveMentorships = async (req, res) => {
  try {
    const userId = req.userId;
    const role = req.user?.role || 'mentee';

    if (role === 'mentor') {
      const query = `
        SELECT
          m.id,
          m.titulo,
          m.descricao,
          m.duracao,
          m.data_criacao,
          (SELECT COUNT(*) FROM inscricoes i WHERE i.mentoria_id = m.id AND i.status = 'ativa') as inscritos_ativos,
          (SELECT MIN(s.data_sessao::timestamp + s.hora)
             FROM sessoes s
             WHERE s.mentoria_id = m.id
               AND s.status = 'agendada'
               AND s.data_sessao IS NOT NULL AND s.hora IS NOT NULL) as proxima_sessao
        FROM mentorias m
        WHERE m.mentor_id = $1
        ORDER BY m.data_criacao DESC
        LIMIT 5
      `;

      const result = await db.query(query, [userId]);
      const mentorships = result.rows.map(row => ({
        id: row.id,
        title: row.titulo || 'Mentoria',
        description: row.descricao,
        progress: row.duracao ? Math.round(0) : 0,
        nextSession: row.proxima_sessao
          ? new Date(row.proxima_sessao).toLocaleDateString('pt-BR') + ' - ' +
            new Date(row.proxima_sessao).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
          : 'Não agendada',
        partner: `${row.inscritos_ativos || 0} alunos`,
        partnerAvatar: null
      }));

      return res.json({ success: true, data: mentorships });
    }

    const query = `
      SELECT
        m.id,
        m.titulo,
        m.descricao,
        m.duracao,
        i.data_inscricao,
        u.first_name,
        u.last_name,
        u.avatar_url,
        (SELECT COUNT(*) FROM sessoes s
          WHERE s.mentoria_id = m.id AND s.user_id = $1 AND s.status = 'concluida') as sessoes_concluidas,
        (SELECT MIN(s.data_sessao::timestamp + s.hora)
          FROM sessoes s
          WHERE s.mentoria_id = m.id AND s.user_id = $1
            AND s.status = 'agendada'
            AND s.data_sessao IS NOT NULL AND s.hora IS NOT NULL) as proxima_sessao
      FROM inscricoes i
      JOIN mentorias m ON i.mentoria_id = m.id
      LEFT JOIN users u ON m.mentor_id = u.id
      WHERE i.user_id = $1 AND i.status = 'ativa'
      ORDER BY i.data_inscricao DESC
      LIMIT 5
    `;

    const result = await db.query(query, [userId]);
    const mentorships = result.rows.map(row => ({
      id: row.id,
      title: row.titulo || 'Mentoria',
      description: row.descricao,
      progress: row.duracao ? Math.round((parseInt(row.sessoes_concluidas || 0) / row.duracao) * 100) : 0,
      nextSession: row.proxima_sessao
        ? new Date(row.proxima_sessao).toLocaleDateString('pt-BR') + ' - ' +
          new Date(row.proxima_sessao).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
        : 'Não agendada',
      partner: `${row.first_name || ''} ${row.last_name || ''}`.trim() || 'Mentor',
      partnerAvatar: row.avatar_url
    }));

    res.json({ success: true, data: mentorships });

  } catch (error) {
    console.error('?? Erro ao buscar mentorias:', error);
    res.json({ success: true, data: [] });
  }
};

exports.getUpcomingSessions = async (req, res) => {
  try {
    const userId = req.userId;
    const role = req.user?.role || 'mentee';

    const query = role === 'mentor' ? `
      SELECT
        s.id,
        s.titulo,
        s.descricao,
        s.data_sessao,
        s.hora,
        s.tipo,
        s.status,
        s.link_meet,
        m.titulo as mentoria_titulo,
        u.first_name,
        u.last_name,
        u.avatar_url
      FROM sessoes s
      JOIN mentorias m ON s.mentoria_id = m.id
      LEFT JOIN users u ON s.user_id = u.id
      WHERE s.mentor_id = $1
        AND s.status = 'agendada'
        AND s.data_sessao IS NOT NULL AND s.hora IS NOT NULL
        AND (s.data_sessao::timestamp + s.hora) > NOW()
      ORDER BY s.data_sessao ASC, s.hora ASC
      LIMIT 5
    ` : `
      SELECT
        s.id,
        s.titulo,
        s.descricao,
        s.data_sessao,
        s.hora,
        s.tipo,
        s.status,
        s.link_meet,
        m.titulo as mentoria_titulo,
        u.first_name,
        u.last_name,
        u.avatar_url
      FROM sessoes s
      JOIN mentorias m ON s.mentoria_id = m.id
      JOIN users u ON m.mentor_id = u.id
      WHERE s.user_id = $1
        AND s.status = 'agendada'
        AND s.data_sessao IS NOT NULL AND s.hora IS NOT NULL
        AND (s.data_sessao::timestamp + s.hora) > NOW()
      ORDER BY s.data_sessao ASC, s.hora ASC
      LIMIT 5
    `;

    const sessionsResult = await db.query(query, [userId]);
    const sessions = sessionsResult.rows.map(row => ({
      id: row.id,
      title: row.titulo || row.mentoria_titulo || 'sessão',
      description: row.descricao,
      date: row.data_sessao ? new Date(row.data_sessao).toLocaleDateString('pt-BR') : '',
      time: row.hora ? row.hora.toString().slice(0, 5) : '',
      type: row.tipo || 'video',
      status: row.status,
      meetingLink: row.link_meet,
      partner: `${row.first_name || ''} ${row.last_name || ''}`.trim() || 'Parceiro',
      partnerAvatar: row.avatar_url
    }));

    res.json({ success: true, data: sessions });

  } catch (error) {
    console.error('?? Erro ao buscar sessões:', error);
    res.json({ success: true, data: [] });
  }
};

// M?todos simples para outras funcionalidades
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
