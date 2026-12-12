require('dotenv').config();

const { spawnSync } = require('node:child_process');
const path = require('node:path');

if (!process.env.DATABASE_URL) {
  const { DB_USER, DB_PASSWORD, DB_HOST, DB_NAME } = process.env;
  if (DB_USER && DB_PASSWORD && DB_HOST && DB_NAME) {
    const port = process.env.DB_PORT || '5432';
    const ssl = process.env.NODE_ENV === 'production' ? '?sslmode=require' : '';
    process.env.DATABASE_URL = `postgresql://${encodeURIComponent(DB_USER)}:${encodeURIComponent(DB_PASSWORD)}@${DB_HOST}:${port}/${encodeURIComponent(DB_NAME)}${ssl}`;
  }
}

if (!process.env.DATABASE_URL) {
  console.error('Configure DATABASE_URL ou DB_USER, DB_PASSWORD, DB_HOST e DB_NAME no ficheiro .env.');
  process.exit(1);
}

const prismaCli = require.resolve('prisma/build/index.js');
const result = spawnSync(process.execPath, [prismaCli, ...process.argv.slice(2)], {
  stdio: 'inherit',
  env: process.env,
  cwd: path.resolve(__dirname, '..')
});

if (result.error) {
  console.error('Não foi possível iniciar a CLI do Prisma:', result.error.message);
  process.exit(1);
}

process.exit(result.status ?? 1);
