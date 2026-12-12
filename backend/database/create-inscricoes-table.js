// database/create-inscricoes-simple.js
const db = require('../config/database');

async function createInscricoesTableSimple() {
  try {
    
    // Passo 1: Criar tabela básica
    const createTable = `
      CREATE TABLE IF NOT EXISTS inscricoes (
          id SERIAL PRIMARY KEY,
          user_id INTEGER NOT NULL,
          mentoria_id INTEGER NOT NULL,
          status VARCHAR(20) DEFAULT 'ativa',
          data_inscricao TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
          data_cancelamento TIMESTAMP,
          data_conclusao TIMESTAMP,
          created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
          updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
          
          -- Constraint básica
          CONSTRAINT fk_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
          CONSTRAINT fk_mentoria FOREIGN KEY (mentoria_id) REFERENCES mentorias(id) ON DELETE CASCADE,
          CONSTRAINT check_status CHECK (status IN ('ativa', 'cancelada', 'concluida'))
      );
    `;
    
    await db.query(createTable);
    
    // Passo 2: Tentar criar índice único (pode falhar se já existir)
    try {
      const uniqueIndex = `
        CREATE UNIQUE INDEX idx_unique_inscricao_ativa 
        ON inscricoes(user_id, mentoria_id) 
        WHERE status = 'ativa';
      `;
      await db.query(uniqueIndex);
    } catch (indexError) {
      console.log('ℹ️  Índice já existe ou não pôde ser criado:', indexError.message);
    }
    
    // Passo 3: Criar outros índices
    const indexes = [
      'CREATE INDEX IF NOT EXISTS idx_insc_user ON inscricoes(user_id)',
      'CREATE INDEX IF NOT EXISTS idx_insc_mentoria ON inscricoes(mentoria_id)',
      'CREATE INDEX IF NOT EXISTS idx_insc_status ON inscricoes(status)'
    ];
    
    for (const indexQuery of indexes) {
      try {
        await db.query(indexQuery);
      } catch (error) {
        // Ignorar erros de índice já existente
      }
    }
    
    // Passo 4: Adicionar dados de exemplo
    await addSampleData();
    
  } catch (error) {
    console.error('❌ Erro ao criar tabela:', error);
  }
}

async function addSampleData() {
  try {
    // Verificar dados existentes
    const countResult = await db.query('SELECT COUNT(*) as count FROM inscricoes');
    const count = parseInt(countResult.rows[0].count);
    
    if (count === 0) {
      console.log('📝 Adicionando dados de exemplo...');
      
      // Buscar alguns usuários e mentorias existentes
      const users = await db.query("SELECT id FROM users WHERE role = 'mentee' LIMIT 3");
      const mentorias = await db.query('SELECT id FROM mentorias LIMIT 3');
      
      if (users.rows.length > 0 && mentorias.rows.length > 0) {
        // Criar algumas inscrições
        const sampleInscricoes = [
          { user_id: users.rows[0].id, mentoria_id: mentorias.rows[0].id, status: 'ativa' },
          { user_id: users.rows[1].id, mentoria_id: mentorias.rows[1].id, status: 'ativa' },
          { user_id: users.rows[0].id, mentoria_id: mentorias.rows[2].id, status: 'cancelada' }
        ];
        
        for (const insc of sampleInscricoes) {
          try {
            await db.query(
              `INSERT INTO inscricoes (user_id, mentoria_id, status) 
               VALUES ($1, $2, $3)`,
              [insc.user_id, insc.mentoria_id, insc.status]
            );
          } catch (error) {
            // Ignorar erros de duplicidade
          }
        }
        
      } else {
      }
    } else {
      console.log(`ℹ️  Tabela já contém ${count} registros`);
    }
    
  } catch (error) {
    console.log('⚠️  Não foi possível adicionar dados de exemplo:', error.message);
  }
}

// Executar
if (require.main === module) {
  createInscricoesTableSimple();
}

module.exports = createInscricoesTableSimple;