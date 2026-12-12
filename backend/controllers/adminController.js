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
            
            const activeUsersResult = await db.query(
                'SELECT COUNT(*) as count FROM users WHERE status = $1',
                ['active']
            );
            const activeUsers = parseInt(activeUsersResult.rows[0].count);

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

            res.json({

                success: true,
                data: {
                    totalUsers,
                    newUsersThisMonth,
                    activeUsers,
                    admins,
                    inactiveUsers,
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
                    u.email_verified as "emailVerified"
                FROM users u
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
                    u.email_verified as "emailVerified"
                FROM users u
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
