const { Pool } = require('pg');
require('dotenv').config();

const buildPoolConfig = () => {
  const databaseUrl = (process.env.DATABASE_URL || '').trim();
  if (databaseUrl) {
    return {
      connectionString: databaseUrl,
      ssl: process.env.NODE_ENV === 'production' ? { rejectUnauthorized: false } : false
    };
  }

  const raw = {
    user: (process.env.DB_USER || '').trim() || undefined,
    host: (process.env.DB_HOST || '').trim() || undefined,
    database: (process.env.DB_NAME || '').trim() || undefined,
    password: (process.env.DB_PASSWORD || '').trim() || undefined,
    port: (process.env.DB_PORT || '').trim() || undefined
  };

  const cleaned = Object.fromEntries(
    Object.entries(raw).filter(([, value]) => value !== undefined && value !== null && value !== '')
  );

  if (cleaned.port !== undefined) {
    const parsed = Number.parseInt(String(cleaned.port), 10);
    cleaned.port = Number.isNaN(parsed) ? cleaned.port : parsed;
  }

  return cleaned;
};

const poolConfig = buildPoolConfig();

const pool = new Pool({
  ...poolConfig,
  connectionTimeoutMillis: 10000,
  idleTimeoutMillis: 30000,
  max: 20
});

// Testar conexão
const testConnection = async () => {
  try {
    const client = await pool.connect();
    client.release();
  } catch (err) {
    console.error('❌ ERRO na conexão PostgreSQL:', err.message);
  }
};

testConnection();

pool.on('error', (err) => {
  console.error('❌ Erro inesperado na pool PostgreSQL:', err);
});

module.exports = {
  query: (text, params) => pool.query(text, params),
  pool,
  getClient: () => pool.connect()
};
