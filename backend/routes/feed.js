const express = require('express');
const { body, param, query } = require('express-validator');
const { authenticate } = require('../middlewares/auth');
const { validate } = require('../middlewares/validate');
const db = require('../config/database');

const router = express.Router();

router.use(authenticate);

const sanitizeText = (value, max = 2000) => {
  if (!value) return '';
  return String(value).trim().slice(0, max);
};

const sanitizeMeta = (postType, meta) => {
  if (!meta || typeof meta !== 'object' || Array.isArray(meta)) return null;

  const spec = {
    event: {
      title: 120,
      date: 30,
      time: 20,
      location: 120,
      link: 300
    },
    article: {
      title: 160,
      url: 300,
      summary: 400
    },
    media: {
      caption: 200
    }
  };

  const fields = spec[postType] || null;
  if (!fields) return null;

  const sanitized = {};
  Object.entries(fields).forEach(([key, max]) => {
    if (meta[key]) {
      const value = sanitizeText(meta[key], max);
      if (value) sanitized[key] = value;
    }
  });

  return Object.keys(sanitized).length ? sanitized : null;
};

router.get(
  '/',
  [
    query('limit').optional().isInt({ min: 1, max: 50 }),
    query('cursorCreatedAt').optional().isISO8601(),
    query('cursorId').optional().isInt({ min: 1 }),
    query('filter').optional().isString().isLength({ min: 1, max: 50 }),
    query('sort').optional().isIn(['recent', 'relevant']),
    query('interest').optional().isString().isLength({ min: 1, max: 50 })
  ],
  validate,
  async (req, res) => {
    try {
      const userId = req.user.id;
      const limit = Math.min(Number.parseInt(req.query.limit, 10) || 6, 50);
      const cursorCreatedAt = req.query.cursorCreatedAt;
      const cursorId = req.query.cursorId ? Number.parseInt(req.query.cursorId, 10) : null;
      const sort = req.query.sort === 'relevant' ? 'relevant' : 'recent';
      const filter = sanitizeText(req.query.filter, 50).toLowerCase();
      const interestKey = sanitizeText(req.query.interest, 50).toLowerCase();

      const params = [userId, limit];
      let cursorClause = '';
      let filterClause = '';

      if (filter && filter !== 'all') {
        if (filter === 'mentors') {
          filterClause = "AND (u.role ILIKE '%mentor%')";
        } else {
          params.push(filter);
          filterClause = `AND p.topic = $${params.length}`;
        }
      }

      if (cursorCreatedAt && cursorId) {
        params.push(cursorCreatedAt, cursorId);
        cursorClause = `AND (p.created_at < $${params.length - 1} OR (p.created_at = $${params.length - 1} AND p.id < $${params.length}))`;
      }

      params.push(interestKey || '');
      const interestParam = `$${params.length}`;

      const orderClause = sort === 'relevant'
        ? 'ORDER BY relevance_score DESC, created_at DESC, id DESC'
        : 'ORDER BY created_at DESC, id DESC';

      const queryText = `
        WITH feed_base AS (
          SELECT
            p.id,
            p.user_id,
            p.content,
            p.image_url,
            p.topic,
            p.post_type,
            p.meta,
            p.created_at,
            u.first_name,
            u.last_name,
            u.role,
            u.avatar_url,
            (SELECT COUNT(*)::int FROM feed_post_likes l WHERE l.post_id = p.id) AS likes_count,
            (SELECT COUNT(*)::int FROM feed_post_comments c WHERE c.post_id = p.id) AS comments_count,
            (SELECT COUNT(*)::int FROM feed_post_saves s WHERE s.post_id = p.id) AS saves_count,
            EXISTS (
              SELECT 1 FROM feed_post_likes l WHERE l.post_id = p.id AND l.user_id = $1
            ) AS liked_by_me,
            EXISTS (
              SELECT 1 FROM feed_post_saves s WHERE s.post_id = p.id AND s.user_id = $1
            ) AS saved_by_me
          FROM feed_posts p
          JOIN users u ON u.id = p.user_id
          WHERE 1=1
          ${filterClause}
          ${cursorClause}
        )
        SELECT
          *,
          (
            likes_count * 1.1 +
            comments_count * 1.6 +
            saves_count * 1.3 +
            (2.4 / LN(GREATEST(EXTRACT(EPOCH FROM (NOW() - created_at)) / 3600, 1) + 2)) +
            CASE
              WHEN ${interestParam}::text <> '' AND topic = ${interestParam}::text THEN 1.5
              ELSE 0
            END
          ) AS relevance_score
        FROM feed_base
        ${orderClause}
        LIMIT $2
      `;

      const result = await db.query(queryText, params);
      const rows = result.rows || [];
      const last = rows[rows.length - 1] || null;

      const nextCursor = last ? { createdAt: last.created_at, id: last.id } : null;

      return res.json({ success: true, data: rows, nextCursor });
    } catch (error) {
      console.error('Erro ao buscar feed:', error);
      return res.status(500).json({
        success: false,
        message: 'Erro ao buscar feed',
        error: error.message
      });
    }
  }
);

router.get(
  '/:id',
  [param('id').isInt({ min: 1 })],
  validate,
  async (req, res) => {
    try {
      const userId = req.user.id;
      const postId = Number.parseInt(req.params.id, 10);

      const queryText = `
        SELECT
          p.id,
          p.user_id,
          p.content,
          p.image_url,
          p.topic,
          p.post_type,
          p.meta,
          p.created_at,
          u.first_name,
          u.last_name,
          u.role,
          u.avatar_url,
          (SELECT COUNT(*)::int FROM feed_post_likes l WHERE l.post_id = p.id) AS likes_count,
          (SELECT COUNT(*)::int FROM feed_post_comments c WHERE c.post_id = p.id) AS comments_count,
          (SELECT COUNT(*)::int FROM feed_post_saves s WHERE s.post_id = p.id) AS saves_count,
          EXISTS (
            SELECT 1 FROM feed_post_likes l WHERE l.post_id = p.id AND l.user_id = $1
          ) AS liked_by_me,
          EXISTS (
            SELECT 1 FROM feed_post_saves s WHERE s.post_id = p.id AND s.user_id = $1
          ) AS saved_by_me
        FROM feed_posts p
        JOIN users u ON u.id = p.user_id
        WHERE p.id = $2
        LIMIT 1
      `;

      const result = await db.query(queryText, [userId, postId]);
      if (!result.rows.length) {
        return res.status(404).json({ success: false, message: 'Post nao encontrado' });
      }
      return res.json({ success: true, data: result.rows[0] });
    } catch (error) {
      console.error('Erro ao buscar post:', error);
      return res.status(500).json({
        success: false,
        message: 'Erro ao buscar post',
        error: error.message
      });
    }
  }
);

router.post(
  '/',
  [
    body('content').isString().isLength({ min: 1, max: 2000 }),
    body('image_url').optional().isString().isLength({ max: 500 }),
    body('topic').optional().isString().isLength({ min: 1, max: 50 }),
    body('post_type').optional().isIn(['text', 'media', 'event', 'article']),
    body('meta').optional().isObject()
  ],
  validate,
  async (req, res) => {
    try {
      const userId = req.user.id;
      const content = sanitizeText(req.body.content, 2000);
      const imageUrl = sanitizeText(req.body.image_url, 500) || null;
      const topic = sanitizeText(req.body.topic, 50);
      const normalizedTopic = topic ? topic.toLowerCase() : null;
      const postType = ['media', 'event', 'article'].includes(req.body.post_type)
        ? req.body.post_type
        : 'text';
      const meta = sanitizeMeta(postType, req.body.meta);

      const result = await db.query(
        `
        WITH new_post AS (
          INSERT INTO feed_posts (user_id, content, image_url, topic, post_type, meta)
          VALUES ($1, $2, $3, $4, $5, $6)
          RETURNING id, user_id, content, image_url, topic, post_type, meta, created_at
        )
        SELECT
          np.id,
          np.user_id,
          np.content,
          np.image_url,
          np.topic,
          np.post_type,
          np.meta,
          np.created_at,
          u.first_name,
          u.last_name,
          u.role,
          u.avatar_url,
          0::int AS likes_count,
          0::int AS comments_count,
          0::int AS saves_count,
          false AS liked_by_me,
          false AS saved_by_me
        FROM new_post np
        JOIN users u ON u.id = np.user_id
        `,
        [userId, content, imageUrl, normalizedTopic, postType, meta]
      );

      return res.json({ success: true, data: result.rows[0] });
    } catch (error) {
      console.error('Erro ao criar post:', error);
      return res.status(500).json({
        success: false,
        message: 'Erro ao criar post',
        error: error.message
      });
    }
  }
);

router.put(
  '/:id',
  [
    param('id').isInt({ min: 1 }),
    body('content').optional().isString().isLength({ min: 1, max: 2000 }),
    body('image_url').optional().isString().isLength({ max: 500 }),
    body('topic').optional().isString().isLength({ min: 1, max: 50 }),
    body('post_type').optional().isIn(['text', 'media', 'event', 'article']),
    body('meta').optional().isObject()
  ],
  validate,
  async (req, res) => {
    try {
      const userId = req.user.id;
      const postId = Number.parseInt(req.params.id, 10);

      const hasUpdates = ['content', 'image_url', 'topic', 'post_type', 'meta']
        .some((key) => Object.prototype.hasOwnProperty.call(req.body, key));
      if (!hasUpdates) {
        return res.status(400).json({ success: false, message: 'Nenhum campo para atualizar' });
      }

      const existing = await db.query(
        'SELECT id, user_id, content, image_url, topic, post_type, meta, created_at FROM feed_posts WHERE id = $1',
        [postId]
      );

      if (!existing.rows.length) {
        return res.status(404).json({ success: false, message: 'Post nao encontrado' });
      }

      const currentPost = existing.rows[0];
      if (Number(currentPost.user_id) !== Number(userId)) {
        return res.status(403).json({ success: false, message: 'Sem permissao para editar este post' });
      }

      let content = currentPost.content;
      if (req.body.content !== undefined) {
        content = sanitizeText(req.body.content, 2000);
        if (!content) {
          return res.status(400).json({ success: false, message: 'Conteudo invalido' });
        }
      }

      let imageUrl = currentPost.image_url;
      if (req.body.image_url !== undefined) {
        imageUrl = sanitizeText(req.body.image_url, 500) || null;
      }

      let topic = currentPost.topic;
      if (req.body.topic !== undefined) {
        const rawTopic = sanitizeText(req.body.topic, 50);
        topic = rawTopic ? rawTopic.toLowerCase() : null;
      }

      const postType = req.body.post_type
        ? (['media', 'event', 'article'].includes(req.body.post_type) ? req.body.post_type : 'text')
        : currentPost.post_type;

      let meta = currentPost.meta;
      if (req.body.meta !== undefined) {
        meta = sanitizeMeta(postType, req.body.meta);
      } else if (postType !== currentPost.post_type) {
        meta = null;
      }

      if (postType === 'text') {
        meta = null;
      }

      const updatedResult = await db.query(
        `
        WITH updated AS (
          UPDATE feed_posts
          SET content = $1,
              image_url = $2,
              topic = $3,
              post_type = $4,
              meta = $5
          WHERE id = $6 AND user_id = $7
          RETURNING id, user_id, content, image_url, topic, post_type, meta, created_at
        )
        SELECT
          up.id,
          up.user_id,
          up.content,
          up.image_url,
          up.topic,
          up.post_type,
          up.meta,
          up.created_at,
          u.first_name,
          u.last_name,
          u.role,
          u.avatar_url,
          (SELECT COUNT(*)::int FROM feed_post_likes l WHERE l.post_id = up.id) AS likes_count,
          (SELECT COUNT(*)::int FROM feed_post_comments c WHERE c.post_id = up.id) AS comments_count,
          (SELECT COUNT(*)::int FROM feed_post_saves s WHERE s.post_id = up.id) AS saves_count,
          EXISTS (
            SELECT 1 FROM feed_post_likes l WHERE l.post_id = up.id AND l.user_id = $7
          ) AS liked_by_me,
          EXISTS (
            SELECT 1 FROM feed_post_saves s WHERE s.post_id = up.id AND s.user_id = $7
          ) AS saved_by_me
        FROM updated up
        JOIN users u ON u.id = up.user_id
        `,
        [content, imageUrl, topic, postType, meta, postId, userId]
      );

      return res.json({ success: true, data: updatedResult.rows[0] });
    } catch (error) {
      console.error('Erro ao editar post:', error);
      return res.status(500).json({
        success: false,
        message: 'Erro ao editar post',
        error: error.message
      });
    }
  }
);

router.delete(
  '/:id',
  [param('id').isInt({ min: 1 })],
  validate,
  async (req, res) => {
    try {
      const userId = req.user.id;
      const postId = Number.parseInt(req.params.id, 10);

      const existing = await db.query('SELECT user_id FROM feed_posts WHERE id = $1', [postId]);
      if (!existing.rows.length) {
        return res.status(404).json({ success: false, message: 'Post nao encontrado' });
      }

      if (Number(existing.rows[0].user_id) !== Number(userId)) {
        return res.status(403).json({ success: false, message: 'Sem permissao para excluir este post' });
      }

      await db.query('DELETE FROM feed_posts WHERE id = $1 AND user_id = $2', [postId, userId]);

      return res.json({ success: true, data: { id: postId } });
    } catch (error) {
      console.error('Erro ao excluir post:', error);
      return res.status(500).json({
        success: false,
        message: 'Erro ao excluir post',
        error: error.message
      });
    }
  }
);

router.post(
  '/:id/like',
  [param('id').isInt({ min: 1 })],
  validate,
  async (req, res) => {
    try {
      const userId = req.user.id;
      const postId = Number.parseInt(req.params.id, 10);

      const existing = await db.query(
        'SELECT id FROM feed_post_likes WHERE post_id = $1 AND user_id = $2',
        [postId, userId]
      );

      let liked = false;
      if (existing.rows.length) {
        await db.query('DELETE FROM feed_post_likes WHERE post_id = $1 AND user_id = $2', [postId, userId]);
        liked = false;
      } else {
        await db.query('INSERT INTO feed_post_likes (post_id, user_id) VALUES ($1, $2)', [postId, userId]);
        liked = true;
      }

      const countResult = await db.query(
        'SELECT COUNT(*)::int AS likes_count FROM feed_post_likes WHERE post_id = $1',
        [postId]
      );

      return res.json({
        success: true,
        data: {
          postId,
          liked,
          likesCount: countResult.rows[0].likes_count || 0
        }
      });
    } catch (error) {
      console.error('Erro ao curtir post:', error);
      return res.status(500).json({
        success: false,
        message: 'Erro ao curtir post',
        error: error.message
      });
    }
  }
);

router.post(
  '/:id/save',
  [param('id').isInt({ min: 1 })],
  validate,
  async (req, res) => {
    try {
      const userId = req.user.id;
      const postId = Number.parseInt(req.params.id, 10);

      const existing = await db.query(
        'SELECT id FROM feed_post_saves WHERE post_id = $1 AND user_id = $2',
        [postId, userId]
      );

      let saved = false;
      if (existing.rows.length) {
        await db.query('DELETE FROM feed_post_saves WHERE post_id = $1 AND user_id = $2', [postId, userId]);
        saved = false;
      } else {
        await db.query('INSERT INTO feed_post_saves (post_id, user_id) VALUES ($1, $2)', [postId, userId]);
        saved = true;
      }

      const countResult = await db.query(
        'SELECT COUNT(*)::int AS saves_count FROM feed_post_saves WHERE post_id = $1',
        [postId]
      );

      return res.json({
        success: true,
        data: {
          postId,
          saved,
          savesCount: countResult.rows[0].saves_count || 0
        }
      });
    } catch (error) {
      console.error('Erro ao salvar post:', error);
      return res.status(500).json({
        success: false,
        message: 'Erro ao salvar post',
        error: error.message
      });
    }
  }
);

router.post(
  '/:id/comments',
  [param('id').isInt({ min: 1 }), body('comment').isString().isLength({ min: 1, max: 500 })],
  validate,
  async (req, res) => {
    try {
      const userId = req.user.id;
      const postId = Number.parseInt(req.params.id, 10);
      const comment = sanitizeText(req.body.comment, 500);

      const result = await db.query(
        `
        WITH inserted AS (
          INSERT INTO feed_post_comments (post_id, user_id, comment)
          VALUES ($1, $2, $3)
          RETURNING id, post_id, user_id, comment, created_at
        )
        SELECT
          i.id,
          i.post_id,
          i.user_id,
          i.comment,
          i.created_at,
          u.first_name,
          u.last_name,
          u.avatar_url
        FROM inserted i
        JOIN users u ON u.id = i.user_id
        `,
        [postId, userId, comment]
      );

      const countResult = await db.query(
        'SELECT COUNT(*)::int AS comments_count FROM feed_post_comments WHERE post_id = $1',
        [postId]
      );

      return res.json({
        success: true,
        data: {
          ...result.rows[0],
          commentsCount: countResult.rows[0].comments_count || 0
        }
      });
    } catch (error) {
      console.error('Erro ao comentar post:', error);
      return res.status(500).json({
        success: false,
        message: 'Erro ao comentar post',
        error: error.message
      });
    }
  }
);

router.get(
  '/:id/comments',
  [
    param('id').isInt({ min: 1 }),
    query('limit').optional().isInt({ min: 1, max: 50 }),
    query('cursorCreatedAt').optional().isISO8601(),
    query('cursorId').optional().isInt({ min: 1 })
  ],
  validate,
  async (req, res) => {
    try {
      const postId = Number.parseInt(req.params.id, 10);
      const limit = Math.min(Number.parseInt(req.query.limit, 10) || 10, 50);
      const cursorCreatedAt = req.query.cursorCreatedAt;
      const cursorId = req.query.cursorId ? Number.parseInt(req.query.cursorId, 10) : null;

      const params = [postId, limit];
      let cursorClause = '';

      if (cursorCreatedAt && cursorId) {
        params.push(cursorCreatedAt, cursorId);
        cursorClause = 'AND (c.created_at < $3 OR (c.created_at = $3 AND c.id < $4))';
      }

      const queryText = `
        SELECT
          c.id,
          c.post_id,
          c.comment,
          c.created_at,
          u.first_name,
          u.last_name,
          u.avatar_url
        FROM feed_post_comments c
        JOIN users u ON u.id = c.user_id
        WHERE c.post_id = $1
        ${cursorClause}
        ORDER BY c.created_at DESC, c.id DESC
        LIMIT $2
      `;

      const result = await db.query(queryText, params);
      const rows = result.rows || [];
      const last = rows[rows.length - 1] || null;
      const nextCursor = last ? { createdAt: last.created_at, id: last.id } : null;

      return res.json({ success: true, data: rows, nextCursor });
    } catch (error) {
      console.error('Erro ao buscar comentarios:', error);
      return res.status(500).json({
        success: false,
        message: 'Erro ao buscar comentarios',
        error: error.message
      });
    }
  }
);

module.exports = router;
