-- Schema for the Reputation and Scoring Engine

-- Tabela para consolidar os scores de todos os usuários (mentores e mentorados)
CREATE TABLE user_scores (
    user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
    
    -- Métricas para Mentores
    mentor_goals_completed INT DEFAULT 0,
    mentor_goals_total INT DEFAULT 0,
    mentor_avg_rating NUMERIC(3, 2) DEFAULT 0.00, -- Média das avaliações recebidas
    mentor_completion_rate NUMERIC(5, 2) GENERATED ALWAYS AS (CASE WHEN mentor_goals_total > 0 THEN (mentor_goals_completed::NUMERIC / mentor_goals_total) * 100 ELSE 0 END) STORED,

    -- Métricas para Mentorados
    mentee_tasks_completed INT DEFAULT 0,
    mentee_tasks_total INT DEFAULT 0,
    mentee_commitment_rate NUMERIC(5, 2) GENERATED ALWAYS AS (CASE WHEN mentee_tasks_total > 0 THEN (mentee_tasks_completed::NUMERIC / mentee_tasks_total) * 100 ELSE 0 END) STORED,

    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- Tabela para feedback detalhado após a conclusão de uma meta
CREATE TABLE goal_feedback (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    goal_id UUID NOT NULL REFERENCES goals(id) ON DELETE CASCADE,
    reviewer_id UUID NOT NULL REFERENCES users(id), -- Quem está a avaliar (ex: mentee)
    subject_id UUID NOT NULL REFERENCES users(id),  -- Quem está a ser avaliado (ex: mentor)
    
    rating INT NOT NULL CHECK (rating >= 1 AND rating <= 5), -- Avaliação de 1 a 5 estrelas
    comment TEXT,
    
    -- Impacto gerado (opcional, preenchido pelo mentee)
    impact_metric VARCHAR(100), -- Ex: "Aumento de receita", "Redução de tempo"
    impact_value_change VARCHAR(100), -- Ex: "+20%", "-5 dias"

    created_at TIMESTAMPTZ DEFAULT NOW(),
    
    UNIQUE(goal_id, reviewer_id, subject_id) -- Garante que um usuário só pode avaliar o outro uma vez por meta
);

CREATE INDEX idx_user_scores_user_id ON user_scores(user_id);
CREATE INDEX idx_goal_feedback_subject_id ON goal_feedback(subject_id);

-- Trigger para atualizar 'updated_at' na tabela de scores
CREATE TRIGGER update_user_scores_updated_at BEFORE UPDATE ON user_scores FOR EACH ROW EXECUTE PROCEDURE update_updated_at_column();

-- Função para inicializar o score de um usuário quando ele é criado
CREATE OR REPLACE FUNCTION initialize_user_score()
RETURNS TRIGGER AS $$
BEGIN
    INSERT INTO user_scores (user_id) VALUES (NEW.id);
    RETURN NEW;
END;
$$ language 'plpgsql';

-- Trigger para chamar a função acima quando um novo usuário é inserido
CREATE TRIGGER trigger_initialize_user_score
AFTER INSERT ON users
FOR EACH ROW
EXECUTE FUNCTION initialize_user_score();
