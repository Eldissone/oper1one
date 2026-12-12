-- Schema for the Mentor Monetization Engine

-- Tabela para registrar comissões pendentes para mentores por meta concluída
CREATE TABLE mentor_payments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    mentor_id UUID NOT NULL REFERENCES users(id),
    goal_id UUID NOT NULL REFERENCES goals(id),
    mentee_id UUID NOT NULL REFERENCES users(id),
    
    amount NUMERIC(10, 2) NOT NULL, -- Valor da comissão
    currency VARCHAR(3) DEFAULT 'BRL',
    
    status VARCHAR(50) DEFAULT 'pending' CHECK (status IN ('pending', 'processing', 'paid', 'failed')),
    
    calculation_details JSONB, -- Detalhes de como a comissão foi calculada (ex: plano do mentee, % da comissão)
    
    created_at TIMESTAMPTZ DEFAULT NOW(),
    processed_at TIMESTAMPTZ
);

CREATE INDEX idx_mentor_payments_mentor_id ON mentor_payments(mentor_id);
CREATE INDEX idx_mentor_payments_status ON mentor_payments(status);

-- Tabela para registrar os pagamentos (saques) efetivamente realizados aos mentores
CREATE TABLE mentor_payouts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    mentor_id UUID NOT NULL REFERENCES users(id),
    
    total_amount NUMERIC(10, 2) NOT NULL, -- Soma dos valores de várias comissões
    currency VARCHAR(3) DEFAULT 'BRL',
    
    status VARCHAR(50) DEFAULT 'completed' CHECK (status IN ('initiated', 'completed', 'failed')),
    
    payout_method VARCHAR(100), -- Ex: "Transferência Bancária", "PayPal"
    transaction_id VARCHAR(255), -- ID da transação externa
    
    requested_at TIMESTAMPTZ DEFAULT NOW(),
    completed_at TIMESTAMPTZ
);

CREATE INDEX idx_mentor_payouts_mentor_id ON mentor_payouts(mentor_id);

-- Tabela para associar pagamentos individuais a um saque geral
CREATE TABLE payout_items (
    payout_id UUID NOT NULL REFERENCES mentor_payouts(id) ON DELETE CASCADE,
    payment_id UUID NOT NULL REFERENCES mentor_payments(id) ON DELETE CASCADE,
    PRIMARY KEY (payout_id, payment_id)
);
