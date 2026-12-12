// backend/services/reputationService.js
const db = require('../config/database');

class ReputationService {

    /**
     * Recalcula os scores de um mentor com base em todos os seus feedbacks e metas.
     * @param {string} mentorId - O ID do mentor.
     */
    async recalculateMentorScore(mentorId) {
        try {
            // 1. Calcular a média de ratings dos feedbacks
            const ratingRes = await db.query(
                `SELECT AVG(rating) as avg_rating FROM goal_feedback WHERE subject_id = $1`,
                [mentorId]
            );
            const avgRating = ratingRes.rows[0]?.avg_rating || 0;

            // 2. Calcular o número total de metas e as concluídas
            const goalsRes = await db.query(
                `SELECT 
                    COUNT(*) as total, 
                    COUNT(*) FILTER (WHERE status = 'completed') as completed 
                 FROM goals WHERE mentor_id = $1`,
                [mentorId]
            );
            const totalGoals = goalsRes.rows[0]?.total || 0;
            const completedGoals = goalsRes.rows[0]?.completed || 0;

            // 3. Atualizar a tabela user_scores
            const updateRes = await db.query(
                `UPDATE user_scores 
                 SET 
                    mentor_avg_rating = $1, 
                    mentor_goals_total = $2, 
                    mentor_goals_completed = $3,
                    updated_at = NOW()
                 WHERE user_id = $4 RETURNING *`,
                [avgRating, totalGoals, completedGoals, mentorId]
            );
            
            return { success: true, data: updateRes.rows[0] };

        } catch (error) {
            console.error(`❌ Erro ao recalcular score do mentor ${mentorId}:`, error);
            return { success: false, message: error.message };
        }
    }

    /**
     * Recalcula os scores de um mentorado com base nas suas tarefas.
     * @param {string} menteeId - O ID do mentorado.
     */
    async recalculateMenteeScore(menteeId) {
        try {
            // 1. Calcular o total de tarefas e as concluídas
            const tasksRes = await db.query(
                `SELECT 
                    COUNT(t.id) as total,
                    COUNT(t.id) FILTER (WHERE t.status = 'completed') as completed
                 FROM tasks t
                 JOIN milestones m ON t.milestone_id = m.id
                 JOIN goals g ON m.goal_id = g.id
                 WHERE g.user_id = $1`, // Assumindo que o mentee é o dono da meta
                [menteeId]
            );
            const totalTasks = tasksRes.rows[0]?.total || 0;
            const completedTasks = tasksRes.rows[0]?.completed || 0;

            // 2. Atualizar a tabela user_scores
            const updateRes = await db.query(
                `UPDATE user_scores 
                 SET 
                    mentee_tasks_total = $1, 
                    mentee_tasks_completed = $2,
                    updated_at = NOW()
                 WHERE user_id = $3 RETURNING *`,
                [totalTasks, completedTasks, menteeId]
            );

            return { success: true, data: updateRes.rows[0] };

        } catch (error) {
            console.error(`❌ Erro ao recalcular score do mentorado ${menteeId}:`, error);
            return { success: false, message: error.message };
        }
    }
}

module.exports = new ReputationService();
