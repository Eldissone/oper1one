// backend/database/reset.js
const db = require('../config/database');

async function resetDatabase() {
  try {
    
    // Dropar tabelas na ordem correta (devido a foreign keys)
    const tables = [
      'conversation_topics',
      'fin_feedback',
      'mentioned_skills',
      'user_intents',
      'fin_conversations',
      'sessions',
      'presencas_sessoes',
      'sessao_participantes',
      'mensagens_sessao',
      'chat_messages',
      'materiais',
      'apontamentos',
      'sessoes',
      'inscricoes',
      'mentor_profiles',
      'mentorias',
      'mentorship_goal_updates',
      'mentorship_goals',
      'users'
    ];
    
    for (const table of tables) {
      try {
        await db.query(`DROP TABLE IF EXISTS ${table} CASCADE`);
      } catch (error) {
        console.log(`⚠️  Erro ao remover tabela ${table}: ${error.message}`);
      }
    }
    
    
    // Recriar tabelas usando o script de migração
    const migrate = require('./migrate');
    await migrate();
    
  } catch (error) {
    console.error('❌ Erro ao resetar banco:', error);
    throw error;
  }
}

// Executar se chamado diretamente
if (require.main === module) {
  console.log('⚠️  ATENÇÃO: Isso irá APAGAR TODOS os dados do banco!');
  console.log('Pressione Ctrl+C para cancelar ou aguarde 5 segundos...');
  
  setTimeout(async () => {
    resetDatabase()
      .then(() => {
        console.log('🎉 Banco resetado com sucesso!');
        process.exit(0);
      })
      .catch(error => {
        console.error('💥 Falha no reset:', error);
        process.exit(1);
      });
  }, 5000);
}

module.exports = resetDatabase;
