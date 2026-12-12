const db = require('../config/database');
const bcrypt = require('bcryptjs');

const normalizeEmailValue = (email) => (email || '').trim().toLowerCase();

const toLegacyUser = (user) => user && ({
  id: user.id,
  first_name: user.firstName,
  last_name: user.lastName,
  email: user.email,
  role: user.role,
  status: user.status,
  phone: user.phone,
  bio: user.bio,
  avatar_url: user.avatarUrl,
  last_login: user.lastLogin,
  email_verified: user.emailVerified,
  plan: user.plan,
  progress: user.progress,
  streak: user.streak,
  expertise: user.expertise,
  username: user.username,
  is_public: user.isPublic,
  allow_indexing: user.allowIndexing,
  public_profile_views: user.publicProfileViews,
  public_links: user.publicLinks,
  public_short_code: user.publicShortCode,
  password_hash: user.passwordHash,
  created_at: user.createdAt,
  updated_at: user.updatedAt
});

class User {
  static async findById(id) {
    try {
      const user = await db.prisma.user.findUnique({ where: { id: Number(id) } });
      const mapped = toLegacyUser(user);
      if (mapped) delete mapped.password_hash;
      return mapped;
    } catch (error) {
      console.error('Erro ao buscar usuário por ID:', error);
      throw error;
    }
  }

  static async findByEmail(email) {
    try {
      const normalized = normalizeEmailValue(email);
      if (!normalized) return null;

      const exact = await db.prisma.user.findFirst({
        where: { email: { equals: normalized, mode: 'insensitive' } }
      });
      if (exact) return toLegacyUser(exact);

      const [local, domain] = normalized.split('@');
      if (!local || !['gmail.com', 'googlemail.com'].includes(domain)) return null;
      const canonicalLocal = local.split('+')[0].replace(/\./g, '');
      if (!canonicalLocal) return null;

      const aliasResult = await db.query(
        `SELECT * FROM users
         WHERE (LOWER(email) LIKE '%@gmail.com' OR LOWER(email) LIKE '%@googlemail.com')
           AND REPLACE(SPLIT_PART(SPLIT_PART(LOWER(email), '@', 1), '+', 1), '.', '') = $1
         LIMIT 2`,
        [canonicalLocal]
      );

      if (aliasResult.rows.length === 1) return aliasResult.rows[0];
      if (aliasResult.rows.length > 1) {
        console.warn('Mais de um usuário encontrado para alias Gmail. Verifique duplicatas.');
      }
      return null;
    } catch (error) {
      console.error('Erro ao buscar usuário por email:', error);
      throw error;
    }
  }

  static async create(userData) {
    try {
      const { firstName, lastName, email, password, role = 'user', phone, username } = userData;
      const passwordHash = await bcrypt.hash(password, 10);
      const user = await db.prisma.user.create({
        data: { firstName, lastName, email, passwordHash, role, phone, username },
        select: { id: true, firstName: true, lastName: true, email: true, role: true, status: true, username: true, createdAt: true }
      });
      return toLegacyUser(user);
    } catch (error) {
      console.error('Erro ao criar usuário:', error);
      throw error;
    }
  }

  static async updatePassword(userId, newPassword) {
    try {
      const passwordHash = await bcrypt.hash(newPassword, 12);
      const user = await db.prisma.user.update({
        where: { id: Number(userId) },
        data: { passwordHash, updatedAt: new Date() },
        select: { id: true, email: true }
      });
      return { id: user.id, email: user.email };
    } catch (error) {
      console.error('Erro ao atualizar senha:', error);
      throw error;
    }
  }

  static async update(id, userData) {
    try {
      const fields = {
        firstName: 'firstName',
        lastName: 'lastName',
        email: 'email',
        phone: 'phone',
        bio: 'bio',
        avatar_url: 'avatarUrl',
        avatarUrl: 'avatarUrl',
        username: 'username',
        is_public: 'isPublic',
        isPublic: 'isPublic',
        allow_indexing: 'allowIndexing',
        allowIndexing: 'allowIndexing',
        public_links: 'publicLinks',
        publicLinks: 'publicLinks',
        public_short_code: 'publicShortCode',
        shortCode: 'publicShortCode',
        expertise: 'expertise'
      };
      const data = {};
      for (const [inputKey, modelKey] of Object.entries(fields)) {
        if (Object.hasOwn(userData, inputKey) && userData[inputKey] !== undefined) {
          data[modelKey] = userData[inputKey];
        }
      }
      if (Object.keys(data).length === 0) throw new Error('Nenhum campo válido para atualizar');
      data.updatedAt = new Date();

      const user = await db.prisma.user.update({
        where: { id: Number(id) },
        data,
        select: {
          id: true, firstName: true, lastName: true, email: true, role: true, status: true,
          phone: true, bio: true, avatarUrl: true, username: true, isPublic: true,
          allowIndexing: true, publicLinks: true, publicShortCode: true,
          publicProfileViews: true, expertise: true, updatedAt: true
        }
      });
      return toLegacyUser(user);
    } catch (error) {
      console.error('Erro ao atualizar usuário:', error);
      throw error;
    }
  }

  static async findAll(filters = {}) {
    try {
      const page = Math.max(1, Number.parseInt(filters.page, 10) || 1);
      const limit = Math.min(100, Math.max(1, Number.parseInt(filters.limit, 10) || 10));
      const conditions = [];

      if (filters.search) {
        const search = String(filters.search).trim();
        conditions.push({
          OR: ['firstName', 'lastName', 'email'].map((field) => ({
            [field]: { contains: search, mode: 'insensitive' }
          }))
        });
      }
      if (filters.role) conditions.push({ role: filters.role });
      if (filters.status) conditions.push({ status: filters.status });
      const where = conditions.length ? { AND: conditions } : {};

      const [users, total] = await db.prisma.$transaction([
        db.prisma.user.findMany({
          where,
          select: {
            id: true, firstName: true, lastName: true, email: true, role: true, status: true,
            phone: true, avatarUrl: true, lastLogin: true, emailVerified: true, createdAt: true
          },
          orderBy: { createdAt: 'desc' },
          skip: (page - 1) * limit,
          take: limit
        }),
        db.prisma.user.count({ where })
      ]);

      return {
        users: users.map(toLegacyUser),
        pagination: { page, limit, total, pages: Math.ceil(total / limit) }
      };
    } catch (error) {
      console.error('Erro ao listar usuários:', error);
      throw error;
    }
  }

  static async verifyPassword(plainPassword, hashedPassword) {
    return bcrypt.compare(plainPassword, hashedPassword);
  }

  static async updateLastLogin(userId) {
    try {
      await db.prisma.user.update({
        where: { id: Number(userId) },
        data: { lastLogin: new Date() },
        select: { id: true }
      });
    } catch (error) {
      console.error('Erro ao atualizar último login:', error);
      throw error;
    }
  }
}

module.exports = User;
