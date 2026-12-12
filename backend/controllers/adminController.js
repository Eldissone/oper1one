// backend/controllers/adminController.js
const db = require('../config/database');
const bcrypt = require('bcryptjs');
const crypto = require('crypto');

const adminController = {
    
    // GET /api/admin/stats - Estatísticas gerais (REAL)
    async getStats(req, res) {
        try {
            
            // Contar usuários totais
            const totalUsersResult = await db.query('SELECT COUNT(*) as count FROM users');
            const totalUsers = parseInt(totalUsersResult.rows[0].count);
            
            // Contar mentores ativos
            const activeMentorsResult = await db.query(
                'SELECT COUNT(*) as count FROM users WHERE role = $1 AND status = $2',
                ['mentor', 'active']
            );
            const activeMentors = parseInt(activeMentorsResult.rows[0].count);
            
            // Contar mentorados ativos
            const activeMenteesResult = await db.query(
                'SELECT COUNT(*) as count FROM users WHERE role = $1 AND status = $2',
                ['mentee', 'active']
            );
            const activeMentees = parseInt(activeMenteesResult.rows[0].count);

            // Contar admins
            const adminsResult = await db.query(
                'SELECT COUNT(*) as count FROM users WHERE role = $1',
                ['admin']
            );
            const admins = parseInt(adminsResult.rows[0].count);

            // Usuários inativos/suspensos
            const inactiveUsersResult = await db.query(
                'SELECT COUNT(*) as count FROM users WHERE status != $1',
                ['active']
            );
            const inactiveUsers = parseInt(inactiveUsersResult.rows[0].count);

            // Novos usuários este mês
            const newUsersThisMonthResult = await db.query(
                `SELECT COUNT(*) as count 
                 FROM users 
                 WHERE EXTRACT(MONTH FROM created_at) = EXTRACT(MONTH FROM CURRENT_DATE) 
                 AND EXTRACT(YEAR FROM created_at) = EXTRACT(YEAR FROM CURRENT_DATE)`
            );
            const newUsersThisMonth = parseInt(newUsersThisMonthResult.rows[0].count);

            // Mentores verificados
            let verifiedMentors = 0;
            try {
                const verifiedMentorsResult = await db.query(`
                    SELECT COUNT(*) as count 
                    FROM mentor_profiles mp
                    JOIN users u ON mp.user_id = u.id
                    WHERE mp.is_verified = true AND u.status = 'active'
                `);
                verifiedMentors = parseInt(verifiedMentorsResult.rows[0].count);
            } catch (error) {
                console.log('Tabela mentor_profiles nao encontrada');
            }

            // Estatisticas de mentorias
            let activeMentorships = 0;
            let completedMentorships = 0;
            let pendingMentorships = 0;
            let completionRate = '0%';

            try {
                const mentorshipsStatsResult = await db.query(`
                    SELECT
                        COUNT(*) as total,
                        COUNT(*) FILTER (WHERE status IN ('ativa', 'active')) as active,
                        COUNT(*) FILTER (WHERE status IN ('concluida', 'completed')) as completed,
                        COUNT(*) FILTER (WHERE status IN ('pendente', 'pending')) as pending
                    FROM mentorias
                `);

                const stats = mentorshipsStatsResult.rows[0] || {};
                const totalMentorships = parseInt(stats.total) || 0;
                activeMentorships = parseInt(stats.active) || 0;
                completedMentorships = parseInt(stats.completed) || 0;
                pendingMentorships = parseInt(stats.pending) || 0;

                completionRate = totalMentorships > 0
                    ? `${Math.round((completedMentorships / totalMentorships) * 100)}%`
                    : '0%';
            } catch (error) {
                console.log('Tabela mentorias nao encontrada');
            }

            res.json({

                success: true,
                data: {
                    totalUsers,
                    activeMentors,
                    activeMentorships,
                    completionRate,
                    newUsersThisMonth,
                    pendingMentorships,
                    activeMentees,
                    admins,
                    inactiveUsers,
                    verifiedMentors,
                    revenue: 0 // Implementar se tiver sistema de pagamento
                }
            });
        } catch (error) {
            console.error('❌ Erro em getStats:', error);
            res.status(500).json({ 
                success: false, 
                message: 'Erro ao buscar estatísticas',
                error: process.env.NODE_ENV === 'development' ? error.message : undefined
            });
        }
    },

    // GET /api/admin/users - Listar usuários com paginação e filtros (REAL)
    async getUsers(req, res) {
        try {
            const { search = '', status = '', role = '', page = 1, limit = 10 } = req.query;
            

            // Construir a query base
            let query = `
                SELECT 
                    u.id,
                    u.first_name as "firstName",
                    u.last_name as "lastName", 
                    u.email,
                    u.role,
                    u.status,
                    u.created_at as "createdAt",
                    u.updated_at as "updatedAt",
                    u.last_login as "lastLogin",
                    u.phone,
                    u.bio,
                    u.avatar_url as "avatarUrl",
                    u.email_verified as "emailVerified",
                    mp.specialization,
                    mp.experience_years as "experienceYears",
                    mp.rating,
                    mp.is_verified as "isVerified"
                FROM users u
                LEFT JOIN mentor_profiles mp ON u.id = mp.user_id
                WHERE 1=1
            `;
            const params = [];

            // Aplicar filtros
            if (search) {
                query += ' AND (u.first_name ILIKE $' + (params.length + 1) + 
                         ' OR u.last_name ILIKE $' + (params.length + 1) + 
                         ' OR u.email ILIKE $' + (params.length + 1) + ')';
                const searchTerm = `%${search}%`;
                params.push(searchTerm);
            }

            if (status && status !== '') {
                query += ' AND u.status = $' + (params.length + 1);
                params.push(status);
            }

            if (role && role !== '') {
                query += ' AND u.role = $' + (params.length + 1);
                params.push(role);
            }

            // Ordenação
            query += ' ORDER BY u.created_at DESC';

            // Paginação
            const offset = (page - 1) * limit;
            query += ' LIMIT $' + (params.length + 1) + ' OFFSET $' + (params.length + 2);
            params.push(parseInt(limit), offset);

            // Executar query principal
            const result = await db.query(query, params);
            const users = result.rows;

            // Contar total para paginação
            let countQuery = `
                SELECT COUNT(*) as total 
                FROM users u
                WHERE 1=1
            `;
            const countParams = [];

            if (search) {
                countQuery += ' AND (u.first_name ILIKE $' + (countParams.length + 1) + 
                            ' OR u.last_name ILIKE $' + (countParams.length + 1) + 
                            ' OR u.email ILIKE $' + (countParams.length + 1) + ')';
                const searchTerm = `%${search}%`;
                countParams.push(searchTerm);
            }

            if (status && status !== '') {
                countQuery += ' AND u.status = $' + (countParams.length + 1);
                countParams.push(status);
            }

            if (role && role !== '') {
                countQuery += ' AND u.role = $' + (countParams.length + 1);
                countParams.push(role);
            }

            const countResult = await db.query(countQuery, countParams);
            const total = parseInt(countResult.rows[0].total);

            // Formatar dados para o frontend
            const formattedUsers = users.map(user => ({
                id: user.id,
                firstName: user.firstName,
                lastName: user.lastName,
                email: user.email,
                role: user.role,
                status: user.status,
                createdAt: user.createdAt,
                lastLogin: user.lastLogin,
                phone: user.phone,
                bio: user.bio,
                avatarUrl: user.avatarUrl,
                emailVerified: user.emailVerified,
                specialization: user.specialization || null,
                experienceYears: user.experienceYears || 0,
                rating: user.rating || 0,
                isVerified: Boolean(user.isVerified)
            }));


            res.json({
                success: true,
                data: {
                    users: formattedUsers,
                    pagination: {
                        total,
                        page: parseInt(page),
                        limit: parseInt(limit),
                        pages: Math.ceil(total / limit)
                    }
                }
            });

        } catch (error) {
            console.error('❌ Erro ao buscar usuários do banco:', error);
            res.status(500).json({ 
                success: false, 
                message: 'Erro ao buscar usuários',
                error: process.env.NODE_ENV === 'development' ? error.message : undefined
            });
        }
    },

    // GET /api/admin/users/:id - Buscar usuário específico (REAL)
    async getUser(req, res) {
        try {
            const { id } = req.params;

            const result = await db.query(`
                SELECT 
                    u.id,
                    u.first_name as "firstName",
                    u.last_name as "lastName",
                    u.email,
                    u.role,
                    u.status,
                    u.created_at as "createdAt",
                    u.updated_at as "updatedAt",
                    u.last_login as "lastLogin",
                    u.phone,
                    u.bio,
                    u.avatar_url as "avatarUrl",
                    u.email_verified as "emailVerified",
                    mp.specialization,
                    mp.experience_years as "experienceYears",
                    mp.rating,
                    mp.is_verified as "isVerified",
                    mp.hourly_rate as "hourlyRate",
                    mp.bio as "mentorBio",
                    mp.expertise_areas as "expertiseAreas",
                    mp.availability
                FROM users u
                LEFT JOIN mentor_profiles mp ON u.id = mp.user_id
                WHERE u.id = $1
            `, [id]);

            if (result.rows.length === 0) {
                return res.status(404).json({
                    success: false,
                    message: 'Usuário não encontrado'
                });
            }

            const user = result.rows[0];

            res.json({
                success: true,
                data: {
                    user: {
                        ...user,
                        isVerified: Boolean(user.isVerified),
                        emailVerified: Boolean(user.emailVerified)
                    }
                }
            });
        } catch (error) {
            console.error('❌ Erro em getUser:', error);
            res.status(500).json({
                success: false,
                message: 'Erro ao buscar usuário',
                error: process.env.NODE_ENV === 'development' ? error.message : undefined
            });
        }
    },

    // PUT /api/admin/users/:id - Atualizar usuário (REAL)
    async updateUser(req, res) {
        try {
            const { id } = req.params;
            const { firstName, lastName, email, role, status, phone, bio } = req.body;


            // Verificar se usuário existe
            const existingUser = await db.query('SELECT id FROM users WHERE id = $1', [id]);
            if (existingUser.rows.length === 0) {
                return res.status(404).json({
                    success: false,
                    message: 'Usuário não encontrado'
                });
            }

            // Atualizar usuário
            const updateQuery = `
                UPDATE users 
                SET 
                    first_name = COALESCE($1, first_name),
                    last_name = COALESCE($2, last_name),
                    email = COALESCE($3, email),
                    role = COALESCE($4, role),
                    status = COALESCE($5, status),
                    phone = COALESCE($6, phone),
                    bio = COALESCE($7, bio),
                    updated_at = CURRENT_TIMESTAMP
                WHERE id = $8
                RETURNING *
            `;
            
            const updateResult = await db.query(updateQuery, [
                firstName, lastName, email, role, status, phone, bio, id
            ]);

            const updatedUser = updateResult.rows[0];

            res.json({
                success: true,
                message: 'Usuário atualizado com sucesso',
                data: {
                    user: {
                        id: updatedUser.id,
                        firstName: updatedUser.first_name,
                        lastName: updatedUser.last_name,
                        email: updatedUser.email,
                        role: updatedUser.role,
                        status: updatedUser.status,
                        phone: updatedUser.phone,
                        bio: updatedUser.bio,
                        updatedAt: updatedUser.updated_at
                    }
                }
            });
        } catch (error) {
            console.error('❌ Erro em updateUser:', error);
            res.status(500).json({
                success: false,
                message: 'Erro ao atualizar usuário',
                error: process.env.NODE_ENV === 'development' ? error.message : undefined
            });
        }
    },

    // PATCH /api/admin/users/:id/promote - Promover para mentor (REAL)
    async promoteToMentor(req, res) {
        try {
            const { id } = req.params;

            // Verificar se usuário existe
            const userResult = await db.query('SELECT id, role FROM users WHERE id = $1', [id]);
            if (userResult.rows.length === 0) {
                return res.status(404).json({
                    success: false,
                    message: 'Usuário não encontrado'
                });
            }

            const user = userResult.rows[0];

            if (user.role === 'mentor') {
                return res.status(400).json({
                    success: false,
                    message: 'Usuário já é um mentor'
                });
            }

            // Atualizar role para mentor
            await db.query(
                'UPDATE users SET role = $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2',
                ['mentor', id]
            );

            // Criar perfil de mentor básico se não existir
            try {
                const mentorProfileExists = await db.query(
                    'SELECT id FROM mentor_profiles WHERE user_id = $1',
                    [id]
                );

                if (mentorProfileExists.rows.length === 0) {
                    await db.query(
                        `INSERT INTO mentor_profiles (user_id, specialization, bio, is_verified) 
                         VALUES ($1, $2, $3, $4)`,
                        [id, 'Geral', 'Mentor promovido pelo administrador', false]
                    );
                }
            } catch (error) {
                console.log('⚠️ Não foi possível criar perfil de mentor:', error.message);
            }

            res.json({
                success: true,
                message: 'Usuário promovido a mentor com sucesso',
                data: { userId: id, role: 'mentor' }
            });
        } catch (error) {
            console.error('❌ Erro em promoteToMentor:', error);
            res.status(500).json({
                success: false,
                message: 'Erro ao promover usuário',
                error: process.env.NODE_ENV === 'development' ? error.message : undefined
            });
        }
    },

    // PATCH /api/admin/users/:id/status - Alterar status do usuário (REAL)
    async toggleUserStatus(req, res) {
        try {
            const { id } = req.params;
            const { status } = req.body;

            // Validar status
            const validStatuses = ['active', 'inactive', 'suspended'];
            if (!validStatuses.includes(status)) {
                return res.status(400).json({
                    success: false,
                    message: 'Status inválido. Use: active, inactive ou suspended'
                });
            }

            // Verificar se usuário existe
            const userResult = await db.query('SELECT id FROM users WHERE id = $1', [id]);
            if (userResult.rows.length === 0) {
                return res.status(404).json({
                    success: false,
                    message: 'Usuário não encontrado'
                });
            }

            // Atualizar status
            await db.query(
                'UPDATE users SET status = $1, updated_at = CURRENT_TIMESTAMP WHERE id = $2',
                [status, id]
            );

            res.json({
                success: true,
                message: `Status do usuário alterado para ${status}`,
                data: { userId: id, status }
            });
        } catch (error) {
            console.error('❌ Erro em toggleUserStatus:', error);
            res.status(500).json({
                success: false,
                message: 'Erro ao alterar status do usuário',
                error: process.env.NODE_ENV === 'development' ? error.message : undefined
            });
        }
    },

    // GET /api/admin/mentors - Listar mentores (REAL)
    async getMentors(req, res) {
        try {
            const { search = '', status = '', area = '', page = 1, limit = 10 } = req.query;

            let query = `
                SELECT 
                    u.id,
                    u.first_name as "firstName",
                    u.last_name as "lastName",
                    u.email,
                    u.avatar_url as "avatarUrl",
                    u.status,
                    u.created_at as "createdAt",
                    u.last_login as "lastLogin",
                    mp.specialization,
                    mp.area,
                    mp.experience_years as "experienceYears",
                    mp.rating,
                    mp.is_verified as "isVerified",
                    mp.bio,
                    mp.hourly_rate as "hourlyRate",
                    mp.total_sessions as "totalSessions",
                    (SELECT COUNT(*) FROM mentorias m WHERE m.mentor_id = u.id) as "mentorshipCount"
                FROM users u
                INNER JOIN mentor_profiles mp ON u.id = mp.user_id
                WHERE u.role = 'mentor'
            `;
            const params = [];

            if (search) {
                query += ' AND (u.first_name ILIKE $' + (params.length + 1) + 
                         ' OR u.last_name ILIKE $' + (params.length + 1) + 
                         ' OR u.email ILIKE $' + (params.length + 1) + 
                         ' OR mp.specialization ILIKE $' + (params.length + 1) + 
                         ' OR mp.area ILIKE $' + (params.length + 1) + ')';
                const searchTerm = `%${search}%`;
                params.push(searchTerm);
            }

            if (status && status !== '') {
                query += ' AND u.status = $' + (params.length + 1);
                params.push(status);
            }

            query += ' ORDER BY u.created_at DESC LIMIT $' + (params.length + 1) + ' OFFSET $' + (params.length + 2);
            const offset = (page - 1) * limit;
            params.push(parseInt(limit), offset);

            const result = await db.query(query, params);
            const mentors = result.rows;

            // Contar total
            let countQuery = `
                SELECT COUNT(*) as total 
                FROM users u
                INNER JOIN mentor_profiles mp ON u.id = mp.user_id
                WHERE u.role = 'mentor'
            `;
            const countParams = [];

            if (search) {
                countQuery += ' AND (u.first_name ILIKE $' + (countParams.length + 1) + 
                            ' OR u.last_name ILIKE $' + (countParams.length + 1) + 
                            ' OR u.email ILIKE $' + (countParams.length + 1) + 
                            ' OR mp.specialization ILIKE $' + (countParams.length + 1) + 
                            ' OR mp.area ILIKE $' + (countParams.length + 1) + ')';
                const searchTerm = `%${search}%`;
                countParams.push(searchTerm);
            }

            if (status && status !== '') {
                countQuery += ' AND u.status = $' + (countParams.length + 1);
                countParams.push(status);
            }

            const countResult = await db.query(countQuery, countParams);
            const total = parseInt(countResult.rows[0].total);

            res.json({
                success: true,
                data: {
                    mentors: mentors.map(mentor => ({
                        ...mentor,
                        isVerified: Boolean(mentor.isVerified),
                        rating: mentor.rating || 0,
                        experienceYears: mentor.experienceYears || 0,
                        totalSessions: mentor.totalSessions || 0,
                        mentorshipCount: mentor.mentorshipCount || 0
                    })),
                    pagination: {
                        total,
                        page: parseInt(page),
                        limit: parseInt(limit),
                        pages: Math.ceil(total / limit)
                    }
                }
            });
        } catch (error) {
            console.error('❌ Erro em getMentors:', error);
            res.status(500).json({ 
                success: false, 
                message: 'Erro ao buscar mentores',
                error: process.env.NODE_ENV === 'development' ? error.message : undefined
            });
        }
    },

    // GET /api/admin/mentors/:id - Buscar mentor (REAL)
    async getMentor(req, res) {
        try {
            const { id } = req.params;

            const result = await db.query(
                `
                SELECT 
                    u.id,
                    u.first_name as "firstName",
                    u.last_name as "lastName",
                    u.email,
                    u.avatar_url as "avatarUrl",
                    u.status,
                    u.created_at as "createdAt",
                    mp.specialization,
                    mp.area,
                    mp.experience_years as "experienceYears",
                    mp.hourly_rate as "hourlyRate",
                    mp.rating,
                    mp.bio,
                    mp.expertise_areas as "expertise",
                    mp.total_sessions as "totalSessions",
                    mp.is_verified as "isVerified"
                FROM users u
                LEFT JOIN mentor_profiles mp ON u.id = mp.user_id
                WHERE u.id = $1 AND u.role = 'mentor'
                `,
                [id]
            );

            if (result.rows.length === 0) {
                return res.status(404).json({
                    success: false,
                    message: 'Mentor não encontrado'
                });
            }

            const mentor = result.rows[0];

            res.json({
                success: true,
                data: {
                    ...mentor,
                    isVerified: Boolean(mentor.isVerified),
                    rating: mentor.rating || 0,
                    experienceYears: mentor.experienceYears || 0,
                    totalSessions: mentor.totalSessions || 0
                }
            });
        } catch (error) {
            console.error('❌ Erro em getMentor:', error);
            res.status(500).json({
                success: false,
                message: 'Erro ao buscar mentor',
                error: process.env.NODE_ENV === 'development' ? error.message : undefined
            });
        }
    },

    // POST /api/admin/mentors - Criar mentor (REAL)
    async createMentor(req, res) {
        try {
            const {
                firstName,
                lastName,
                email,
                specialization = 'Geral',
                area,
                experienceYears = 0,
                hourlyRate = 0,
                rating = 0,
                bio = '',
                expertise = [],
                isVerified = false
            } = req.body;

            if (!firstName || !lastName || !email) {
                return res.status(400).json({
                    success: false,
                    message: 'Campos obrigatórios: firstName, lastName, email'
                });
            }

            const parsedExperienceYears = parseInt(experienceYears, 10);
            if (Number.isNaN(parsedExperienceYears) || parsedExperienceYears < 0 || parsedExperienceYears > 50) {
                return res.status(400).json({
                    success: false,
                    message: 'Experiência inválida. Use um valor entre 0 e 50.'
                });
            }

            const parsedHourlyRate = parseFloat(hourlyRate);
            if (Number.isNaN(parsedHourlyRate) || parsedHourlyRate < 0) {
                return res.status(400).json({
                    success: false,
                    message: 'Preço por hora inválido. Use um valor maior ou igual a 0.'
                });
            }

            const parsedRating = parseFloat(rating);
            if (Number.isNaN(parsedRating) || parsedRating < 0 || parsedRating > 5) {
                return res.status(400).json({
                    success: false,
                    message: 'Avaliação inválida. Use um valor entre 0 e 5.'
                });
            }

            const normalizedExpertise = Array.isArray(expertise)
                ? expertise.filter(Boolean)
                : String(expertise || '')
                    .split(',')
                    .map(item => item.trim())
                    .filter(Boolean);

            let userId = null;
            const existingUserResult = await db.query(
                'SELECT id, role FROM users WHERE email = $1',
                [email]
            );

            if (existingUserResult.rows.length > 0) {
                userId = existingUserResult.rows[0].id;
                await db.query(
                    `
                    UPDATE users
                    SET first_name = $1, last_name = $2, email = $3, role = $4, updated_at = CURRENT_TIMESTAMP
                    WHERE id = $5
                    `,
                    [firstName, lastName, email, 'mentor', userId]
                );
            } else {
                const tempPassword = crypto.randomBytes(12).toString('base64url');
                const hashedPassword = await bcrypt.hash(tempPassword, 10);
                const usernameBase = (email.split('@')[0] || `mentor${Date.now()}`)
                    .toLowerCase()
                    .replace(/[^a-z0-9._-]/g, '')
                    .slice(0, 30) || `mentor${Date.now()}`;

                const userResult = await db.query(
                    `
                    INSERT INTO users (first_name, last_name, email, password_hash, role, status, username)
                    VALUES ($1, $2, $3, $4, $5, $6, $7)
                    RETURNING id
                    `,
                    [firstName, lastName, email, hashedPassword, 'mentor', 'active', usernameBase]
                );

                userId = userResult.rows[0].id;
            }

            const verifiedAt = isVerified ? new Date() : null;

            const mentorProfileResult = await db.query(
                `
                INSERT INTO mentor_profiles 
                    (user_id, specialization, area, experience_years, hourly_rate, rating, bio, expertise_areas, is_verified, verified_at)
                VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
                ON CONFLICT (user_id)
                DO UPDATE SET
                    specialization = EXCLUDED.specialization,
                    area = EXCLUDED.area,
                    experience_years = EXCLUDED.experience_years,
                    hourly_rate = EXCLUDED.hourly_rate,
                    rating = EXCLUDED.rating,
                    bio = EXCLUDED.bio,
                    expertise_areas = EXCLUDED.expertise_areas,
                    is_verified = EXCLUDED.is_verified,
                    verified_at = EXCLUDED.verified_at,
                    updated_at = CURRENT_TIMESTAMP
                RETURNING *
                `,
                [
                    userId,
                    specialization,
                    area,
                    parsedExperienceYears,
                    parsedHourlyRate,
                    parsedRating,
                    bio,
                    normalizedExpertise,
                    Boolean(isVerified),
                    verifiedAt
                ]
            );

            res.status(201).json({
                success: true,
                message: 'Mentor criado com sucesso',
                data: {
                    userId,
                    mentorProfile: mentorProfileResult.rows[0]
                }
            });
        } catch (error) {
            console.error('❌ Erro em createMentor:', error);
            res.status(500).json({
                success: false,
                message: 'Erro ao criar mentor',
                error: process.env.NODE_ENV === 'development' ? error.message : undefined
            });
        }
    },

    // PUT /api/admin/mentors/:id - Atualizar mentor (REAL)
    async updateMentor(req, res) {
        try {
            const { id } = req.params;
            const {
                firstName,
                lastName,
                email,
                specialization,
                area,
                experienceYears,
                hourlyRate,
                rating,
                bio,
                expertise,
                isVerified
            } = req.body;

            if (experienceYears !== undefined) {
                const parsedExperienceYears = parseInt(experienceYears, 10);
                if (Number.isNaN(parsedExperienceYears) || parsedExperienceYears < 0 || parsedExperienceYears > 50) {
                    return res.status(400).json({
                        success: false,
                        message: 'Experiência inválida. Use um valor entre 0 e 50.'
                    });
                }
            }

            if (hourlyRate !== undefined) {
                const parsedHourlyRate = parseFloat(hourlyRate);
                if (Number.isNaN(parsedHourlyRate) || parsedHourlyRate < 0) {
                    return res.status(400).json({
                        success: false,
                        message: 'Preço por hora inválido. Use um valor maior ou igual a 0.'
                    });
                }
            }

            const ratingValue = rating !== undefined ? parseFloat(rating) : null;
            if (rating !== undefined && (Number.isNaN(ratingValue) || ratingValue < 0 || ratingValue > 5)) {
                return res.status(400).json({
                    success: false,
                    message: 'Avaliação inválida. Use um valor entre 0 e 5.'
                });
            }

            const userResult = await db.query('SELECT id FROM users WHERE id = $1', [id]);
            if (userResult.rows.length === 0) {
                return res.status(404).json({
                    success: false,
                    message: 'Mentor não encontrado'
                });
            }

            await db.query(
                `
                UPDATE users
                SET first_name = COALESCE($1, first_name),
                    last_name = COALESCE($2, last_name),
                    email = COALESCE($3, email),
                    role = $4,
                    updated_at = CURRENT_TIMESTAMP
                WHERE id = $5
                `,
                [firstName, lastName, email, 'mentor', id]
            );

            const normalizedExpertise = Array.isArray(expertise)
                ? expertise.filter(Boolean)
                : String(expertise || '')
                    .split(',')
                    .map(item => item.trim())
                    .filter(Boolean);

            const verifiedAt = isVerified ? new Date() : null;

            const parsedExperienceYears = experienceYears !== undefined ? parseInt(experienceYears) : null;
            const parsedHourlyRate = hourlyRate !== undefined ? parseFloat(hourlyRate) : null;
            const parsedRating = rating !== undefined ? ratingValue : null;

            const safeExperienceYears = Number.isFinite(parsedExperienceYears) ? parsedExperienceYears : null;
            const safeHourlyRate = Number.isFinite(parsedHourlyRate) ? parsedHourlyRate : null;
            const safeRating = Number.isFinite(parsedRating) ? parsedRating : null;

            const profileResult = await db.query(
                `
                INSERT INTO mentor_profiles 
                    (user_id, specialization, area, experience_years, hourly_rate, rating, bio, expertise_areas, is_verified, verified_at)
                VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
                ON CONFLICT (user_id)
                DO UPDATE SET
                    specialization = COALESCE(EXCLUDED.specialization, mentor_profiles.specialization),
                    area = COALESCE(EXCLUDED.area, mentor_profiles.area),
                    experience_years = COALESCE(EXCLUDED.experience_years, mentor_profiles.experience_years),
                    hourly_rate = COALESCE(EXCLUDED.hourly_rate, mentor_profiles.hourly_rate),
                    rating = COALESCE(EXCLUDED.rating, mentor_profiles.rating),
                    bio = COALESCE(EXCLUDED.bio, mentor_profiles.bio),
                    expertise_areas = COALESCE(EXCLUDED.expertise_areas, mentor_profiles.expertise_areas),
                    is_verified = COALESCE(EXCLUDED.is_verified, mentor_profiles.is_verified),
                    verified_at = COALESCE(EXCLUDED.verified_at, mentor_profiles.verified_at),
                    updated_at = CURRENT_TIMESTAMP
                RETURNING *
                `,
                [
                    id,
                    specialization,
                    area,
                    safeExperienceYears,
                    safeHourlyRate,
                    safeRating,
                    bio,
                    normalizedExpertise.length ? normalizedExpertise : null,
                    isVerified !== undefined ? Boolean(isVerified) : null,
                    isVerified !== undefined ? verifiedAt : null
                ]
            );

            res.json({
                success: true,
                message: 'Mentor atualizado com sucesso',
                data: {
                    userId: id,
                    mentorProfile: profileResult.rows[0]
                }
            });
        } catch (error) {
            console.error('❌ Erro em updateMentor:', error);
            res.status(500).json({
                success: false,
                message: 'Erro ao atualizar mentor',
                error: process.env.NODE_ENV === 'development' ? error.message : undefined
            });
        }
    },

    // DELETE /api/admin/mentors/:id - Excluir mentor (REAL)
    async deleteMentor(req, res) {
        try {
            const { id } = req.params;

            const userResult = await db.query(
                'SELECT id FROM users WHERE id = $1 AND role = $2',
                [id, 'mentor']
            );

            if (userResult.rows.length === 0) {
                return res.status(404).json({
                    success: false,
                    message: 'Mentor não encontrado'
                });
            }

            await db.query('DELETE FROM users WHERE id = $1', [id]);

            res.json({
                success: true,
                message: 'Mentor excluído com sucesso',
                data: { id }
            });
        } catch (error) {
            console.error('❌ Erro em deleteMentor:', error);
            res.status(500).json({
                success: false,
                message: 'Erro ao excluir mentor',
                error: process.env.NODE_ENV === 'development' ? error.message : undefined
            });
        }
    },

    // PATCH /api/admin/mentors/:id/verify - Verificar mentor (REAL)
    async verifyMentor(req, res) {
        try {
            const { id } = req.params;

            // Verificar se é um mentor
            const mentorResult = await db.query(
                'SELECT id FROM users WHERE id = $1 AND role = $2',
                [id, 'mentor']
            );

            if (mentorResult.rows.length === 0) {
                return res.status(404).json({
                    success: false,
                    message: 'Mentor não encontrado'
                });
            }

            // Verificar se tem perfil de mentor
            const profileResult = await db.query(
                'SELECT is_verified FROM mentor_profiles WHERE user_id = $1',
                [id]
            );

            if (profileResult.rows.length === 0) {
                return res.status(404).json({
                    success: false,
                    message: 'Perfil de mentor não encontrado'
                });
            }

            const currentVerification = profileResult.rows[0].is_verified;
            const newVerificationStatus = !currentVerification;

            // Atualizar verificação
            await db.query(
                `UPDATE mentor_profiles 
                 SET is_verified = $1, 
                     verified_at = $2,
                     updated_at = CURRENT_TIMESTAMP 
                 WHERE user_id = $3`,
                [newVerificationStatus, newVerificationStatus ? new Date() : null, id]
            );

            res.json({
                success: true,
                message: `Mentor ${newVerificationStatus ? 'verificado' : 'desverificado'} com sucesso`,
                data: { 
                    mentorId: id, 
                    isVerified: newVerificationStatus 
                }
            });
        } catch (error) {
            console.error('❌ Erro em verifyMentor:', error);
            res.status(500).json({
                success: false,
                message: 'Erro ao verificar mentor',
                error: process.env.NODE_ENV === 'development' ? error.message : undefined
            });
        }
    },

    // GET /api/admin/mentorships - Listar mentorias (REAL)
    async getMentorships(req, res) {
        try {
            const { search = '', status = '', area = '', page = 1, limit = 10 } = req.query;

            let query = `
                SELECT 
                    m.id,
                    m.mentor_id as "mentorId",
                    m.titulo,
                    m.descricao,
                    m.area,
                    m.preco,
                    m.duracao as "duration",
                    m.disponivel,
                    m.status,
                    m.data_criacao as "createdAt",
                    u.first_name as "mentorFirstName",
                    u.last_name as "mentorLastName",
                    u.email as "mentorEmail",
                    u.avatar_url as "mentorAvatarUrl",
                    COUNT(DISTINCT i.id) FILTER (WHERE i.status = 'ativa') as inscritos_ativos,
                    COUNT(DISTINCT s.id) as "totalSessions",
                    COUNT(DISTINCT s.id) FILTER (WHERE s.status = 'concluida') as "completedSessions"
                FROM mentorias m
                LEFT JOIN users u ON m.mentor_id = u.id
                LEFT JOIN inscricoes i ON i.mentoria_id = m.id
                LEFT JOIN sessoes s ON s.mentoria_id = m.id
                WHERE 1=1
            `;

            const params = [];
            if (search) {
                query += ' AND (m.titulo ILIKE $' + (params.length + 1) +
                         ' OR m.descricao ILIKE $' + (params.length + 1) +
                         ' OR u.first_name ILIKE $' + (params.length + 1) +
                         ' OR u.last_name ILIKE $' + (params.length + 1) +
                         ' OR u.email ILIKE $' + (params.length + 1) + ')';
                params.push(`%${search}%`);
            }

            if (status) {
                const statusMap = {
                    active: ['active', 'ativa'],
                    completed: ['completed', 'concluida'],
                    cancelled: ['cancelled', 'cancelada'],
                    pending: ['pending', 'pendente']
                };
                const normalizedStatuses = statusMap[status] || [status];
                query += ' AND m.status = ANY($' + (params.length + 1) + ')';
                params.push(normalizedStatuses);
            }

            query += ' GROUP BY m.id, u.first_name, u.last_name, u.email, u.avatar_url';
            query += ' ORDER BY m.data_criacao DESC';

            const offset = (page - 1) * limit;
            query += ' LIMIT $' + (params.length + 1) + ' OFFSET $' + (params.length + 2);
            params.push(parseInt(limit), offset);

            const result = await db.query(query, params);

            // Count total
            let countQuery = `
                SELECT COUNT(*) as total
                FROM mentorias m
                LEFT JOIN users u ON m.mentor_id = u.id
                WHERE 1=1
            `;
            const countParams = [];

            if (search) {
                countQuery += ' AND (m.titulo ILIKE $' + (countParams.length + 1) +
                             ' OR m.descricao ILIKE $' + (countParams.length + 1) +
                             ' OR u.first_name ILIKE $' + (countParams.length + 1) +
                             ' OR u.last_name ILIKE $' + (countParams.length + 1) +
                             ' OR u.email ILIKE $' + (countParams.length + 1) + ')';
                countParams.push(`%${search}%`);
            }

            if (status) {
                const statusMap = {
                    active: ['active', 'ativa'],
                    completed: ['completed', 'concluida'],
                    cancelled: ['cancelled', 'cancelada'],
                    pending: ['pending', 'pendente']
                };
                const normalizedStatuses = statusMap[status] || [status];
                countQuery += ' AND m.status = ANY($' + (countParams.length + 1) + ')';
                countParams.push(normalizedStatuses);
            }

            const countResult = await db.query(countQuery, countParams);
            const total = parseInt(countResult.rows[0].total);

            res.json({
                success: true,
                data: {
                    mentorships: result.rows,
                    pagination: {
                        total,
                        page: parseInt(page),
                        limit: parseInt(limit),
                        pages: Math.ceil(total / limit)
                    }
                }
            });
        } catch (error) {
            console.error('Erro em getMentorships:', error);
            res.status(500).json({ 
                success: false, 
                message: 'Erro ao buscar mentorias' 
            });
        }
    },

    // GET /api/admin/mentorships/:id - Buscar mentoria (REAL)
    async getMentorship(req, res) {
        try {
            const { id } = req.params;

            const query = `
                SELECT 
                    m.id,
                    m.mentor_id as "mentorId",
                    m.titulo,
                    m.descricao,
                    m.area,
                    m.preco,
                    m.duracao as "duration",
                    m.disponivel,
                    m.status,
                    m.data_criacao as "createdAt",
                    u.first_name as "mentorFirstName",
                    u.last_name as "mentorLastName",
                    u.email as "mentorEmail",
                    u.avatar_url as "mentorAvatarUrl",
                    COUNT(DISTINCT i.id) FILTER (WHERE i.status = 'ativa') as inscritos_ativos,
                    COUNT(DISTINCT s.id) as "totalSessions",
                    COUNT(DISTINCT s.id) FILTER (WHERE s.status = 'concluida') as "completedSessions"
                FROM mentorias m
                LEFT JOIN users u ON m.mentor_id = u.id
                LEFT JOIN inscricoes i ON i.mentoria_id = m.id
                LEFT JOIN sessoes s ON s.mentoria_id = m.id
                WHERE m.id = $1
                GROUP BY m.id, u.first_name, u.last_name, u.email, u.avatar_url
            `;

            const result = await db.query(query, [id]);
            if (result.rows.length === 0) {
                return res.status(404).json({
                    success: false,
                    message: 'Mentoria não encontrada'
                });
            }

            res.json({
                success: true,
                data: result.rows[0]
            });
        } catch (error) {
            console.error('Erro em getMentorship:', error);
            res.status(500).json({
                success: false,
                message: 'Erro ao buscar mentoria'
            });
        }
    },

    // DELETE /api/admin/mentorships/:id - Excluir mentoria (REAL)
    async deleteMentorship(req, res) {
        try {
            const { id } = req.params;

            const result = await db.query(
                'DELETE FROM mentorias WHERE id = $1 RETURNING id',
                [id]
            );

            if (result.rows.length === 0) {
                return res.status(404).json({
                    success: false,
                    message: 'Mentoria não encontrada'
                });
            }

            res.json({
                success: true,
                message: 'Mentoria excluída com sucesso',
                data: { id: result.rows[0].id }
            });
        } catch (error) {
            console.error('Erro em deleteMentorship:', error);
            res.status(500).json({
                success: false,
                message: 'Erro ao excluir mentoria'
            });
        }
    },

    // POST /api/admin/mentorships - Criar mentoria (REAL)
    async createMentorship(req, res) {
        try {
            const { mentor_id, titulo, descricao, area, duracao, preco, disponivel = true, status } = req.body;

            if (!mentor_id || !titulo || !descricao || !area || !duracao || preco === undefined) {
                return res.status(400).json({
                    success: false,
                    message: 'Campos obrigatórios: mentor_id, titulo, descricao, area, duracao, preco'
                });
            }

            const mentorResult = await db.query(
                'SELECT first_name, last_name, role FROM users WHERE id = $1',
                [mentor_id]
            );

            if (mentorResult.rows.length === 0) {
                return res.status(404).json({
                    success: false,
                    message: 'Mentor não encontrado'
                });
            }

            const mentor = mentorResult.rows[0];
            const mentorNome = `${mentor.first_name} ${mentor.last_name}`.trim();

            const insertQuery = `
                INSERT INTO mentorias 
                    (titulo, descricao, area, duracao, preco, disponivel, mentor_id, mentor_nome, mentor_role, status)
                VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, COALESCE($10, 'ativa'))
                RETURNING *
            `;

            const result = await db.query(insertQuery, [
                titulo, descricao, area, parseInt(duracao), parseFloat(preco), disponivel, mentor_id, mentorNome, mentor.role, status
            ]);

            res.status(201).json({
                success: true,
                message: 'Mentoria criada com sucesso',
                data: result.rows[0]
            });
        } catch (error) {
            console.error('Erro em createMentorship:', error);
            res.status(500).json({
                success: false,
                message: 'Erro ao criar mentoria'
            });
        }
    },

    // PUT /api/admin/mentorships/:id - Atualizar mentoria (REAL)
    async updateMentorship(req, res) {
        try {
            const { id } = req.params;
            const { mentor_id, titulo, descricao, area, duracao, preco, disponivel, status } = req.body;

            let mentorNome = null;
            let mentorRole = null;
            let mentorId = null;

            if (mentor_id) {
                mentorId = parseInt(mentor_id);
                const mentorResult = await db.query(
                    'SELECT first_name, last_name, role FROM users WHERE id = $1',
                    [mentorId]
                );

                if (mentorResult.rows.length === 0) {
                    return res.status(404).json({
                        success: false,
                        message: 'Mentor não encontrado'
                    });
                }

                const mentor = mentorResult.rows[0];
                mentorNome = `${mentor.first_name} ${mentor.last_name}`.trim();
                mentorRole = mentor.role;
            }

            const updateQuery = `
                UPDATE mentorias 
                SET 
                    mentor_id = COALESCE($1, mentor_id),
                    mentor_nome = COALESCE($2, mentor_nome),
                    mentor_role = COALESCE($3, mentor_role),
                    titulo = COALESCE($4, titulo),
                    descricao = COALESCE($5, descricao),
                    area = COALESCE($6, area),
                    duracao = COALESCE($7, duracao),
                    preco = COALESCE($8, preco),
                    disponivel = COALESCE($9, disponivel),
                    status = COALESCE($10, status),
                    data_atualizacao = CURRENT_TIMESTAMP
                WHERE id = $11
                RETURNING *
            `;

            const result = await db.query(updateQuery, [
                mentorId, mentorNome, mentorRole, titulo, descricao, area, duracao, preco, disponivel, status, id
            ]);

            if (result.rows.length === 0) {
                return res.status(404).json({
                    success: false,
                    message: 'Mentoria não encontrada'
                });
            }

            res.json({
                success: true,
                message: 'Mentoria atualizada com sucesso',
                data: result.rows[0]
            });
        } catch (error) {
            console.error('Erro em updateMentorship:', error);
            res.status(500).json({
                success: false,
                message: 'Erro ao atualizar mentoria'
            });
        }
    },

    // GET /api/admin/activity - Atividades recentes (REAL)
    async getRecentActivity(req, res) {
        try {

            // Buscar últimos usuários registrados
            const recentUsersResult = await db.query(`
                SELECT 
                    id, 
                    first_name as "firstName", 
                    last_name as "lastName", 
                    email, 
                    role, 
                    avatar_url as "avatarUrl",
                    created_at as "createdAt"
                FROM users 
                ORDER BY created_at DESC 
                LIMIT 10
            `);

            const activities = recentUsersResult.rows.map((user) => {
                const initials = `${user.firstName?.[0] || ''}${user.lastName?.[0] || ''}`.trim().toUpperCase() || 'U';
                const fullName = `${user.firstName || ''} ${user.lastName || ''}`.trim() || 'Usuário';
                return {
                    id: `user_${user.id}`,
                    userId: user.id,
                    firstName: user.firstName,
                    lastName: user.lastName,
                    avatarUrl: user.avatarUrl,
                    userInitials: initials,
                    description: `Novo usuário registrado - ${fullName} (${user.role})`,
                    type: 'user_registered',
                    timestamp: user.createdAt
                };
            });

            // Buscar atualizações de perfis de mentores
            try {
                const recentMentorUpdates = await db.query(`
                    SELECT 
                        mp.updated_at as "updatedAt",
                        u.id,
                        u.first_name as "firstName",
                        u.last_name as "lastName",
                        u.avatar_url as "avatarUrl"
                    FROM mentor_profiles mp
                    JOIN users u ON mp.user_id = u.id
                    WHERE mp.updated_at > mp.created_at
                    ORDER BY mp.updated_at DESC
                    LIMIT 5
                `);

                recentMentorUpdates.rows.forEach(mentor => {
                    const initials = `${mentor.firstName?.[0] || ''}${mentor.lastName?.[0] || ''}`.trim().toUpperCase() || 'U';
                    const fullName = `${mentor.firstName || ''} ${mentor.lastName || ''}`.trim() || 'Mentor';
                    activities.push({
                        id: `mentor_update_${mentor.id}`,
                        userId: mentor.id,
                        firstName: mentor.firstName,
                        lastName: mentor.lastName,
                        avatarUrl: mentor.avatarUrl,
                        userInitials: initials,
                        description: `Perfil de mentor atualizado - ${fullName}`,
                        type: 'mentor_updated',
                        timestamp: mentor.updatedAt
                    });
                });
            } catch (error) {
                console.log('⚠️ Não foi possível buscar atualizações de mentores:', error.message);
            }

            // Ordenar por timestamp (mais recente primeiro) e pegar apenas 10
            const sortedActivities = activities
                .sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp))
                .slice(0, 10);

            res.json({
                success: true,
                data: sortedActivities
            });
        } catch (error) {
            console.error('❌ Erro em getRecentActivity:', error);
            res.status(500).json({ 
                success: false, 
                message: 'Erro ao buscar atividades',
                error: process.env.NODE_ENV === 'development' ? error.message : undefined
            });
        }
    }
};

module.exports = adminController;
