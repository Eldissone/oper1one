// backend/routes/payments.js
const express = require('express');
const router = express.Router();
const db = require('../config/database');
const { isAdmin } = require('../middlewares/auth'); // Usar um middleware que verifica se o usuário é admin

// Endpoint para o Admin listar todos os pagamentos (com filtro de status)
router.get('/', isAdmin, async (req, res) => {
    try {
        const { status } = req.query;
        let query = `
            SELECT 
                p.id, p.amount, p.status, p.created_at, 
                m.first_name as mentor_first_name, m.last_name as mentor_last_name, 
                u.first_name as mentee_first_name, u.last_name as mentee_last_name,
                g.title as goal_title
            FROM mentor_payments p
            JOIN users m ON p.mentor_id = m.id
            JOIN users u ON p.mentee_id = u.id
            JOIN goals g ON p.goal_id = g.id
        `;
        const params = [];

        if (status) {
            query += ' WHERE p.status = $1';
            params.push(status);
        }

        query += ' ORDER BY p.created_at DESC';

        const paymentsRes = await db.query(query, params);
        res.json({ success: true, data: paymentsRes.rows });

    } catch (error) {
        console.error('Erro ao listar pagamentos:', error);
        res.status(500).json({ success: false, message: 'Erro interno do servidor.' });
    }
});

// Endpoint para o Admin atualizar o status de um pagamento
router.put('/:paymentId/status', isAdmin, async (req, res) => {
    const { paymentId } = req.params;
    const { status } = req.body;

    if (!status || !['pending', 'processing', 'paid', 'failed'].includes(status)) {
        return res.status(400).json({ success: false, message: 'Status inválido.' });
    }

    try {
        const result = await db.query(
            `UPDATE mentor_payments SET status = $1, processed_at = CASE WHEN $1 = 'paid' THEN NOW() ELSE processed_at END WHERE id = $2 RETURNING *`,
            [status, paymentId]
        );

        if (result.rows.length === 0) {
            return res.status(404).json({ success: false, message: 'Pagamento não encontrado.' });
        }

        res.json({ success: true, data: result.rows[0] });

    } catch (error) {
        console.error(`Erro ao atualizar status do pagamento ${paymentId}:`, error);
        res.status(500).json({ success: false, message: 'Erro interno do servidor.' });
    }
});

module.exports = router;
