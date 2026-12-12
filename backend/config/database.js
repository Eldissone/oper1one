require('dotenv').config();

const { PrismaClient } = require('@prisma/client');

const buildDatabaseUrl = () => {
  if (process.env.DATABASE_URL) return process.env.DATABASE_URL;

  const user = process.env.DB_USER;
  const password = process.env.DB_PASSWORD;
  const host = process.env.DB_HOST;
  const database = process.env.DB_NAME;
  if (!user || !password || !host || !database) {
    throw new Error('Configure DATABASE_URL ou DB_USER, DB_PASSWORD, DB_HOST e DB_NAME.');
  }

  const port = process.env.DB_PORT || '5432';
  const ssl = process.env.NODE_ENV === 'production' ? '?sslmode=require' : '';
  return `postgresql://${encodeURIComponent(user)}:${encodeURIComponent(password)}@${host}:${port}/${encodeURIComponent(database)}${ssl}`;
};

const databaseUrl = buildDatabaseUrl();
const prisma = new PrismaClient({
  datasources: { db: { url: databaseUrl } },
  log: process.env.NODE_ENV === 'development' ? ['warn', 'error'] : ['error']
});

const toPostgresArrayLiteral = (values) => `{${values.map((value) => {
  if (value === null || value === undefined) return 'NULL';
  const text = String(value).replace(/\\/g, '\\\\').replace(/"/g, '\\"');
  return `"${text}"`;
}).join(',')}}`;

const normalizeParameters = (params = []) => params.map((value) => {
  if (Array.isArray(value)) return toPostgresArrayLiteral(value);
  if (value && typeof value === 'object' && !Array.isArray(value) && !(value instanceof Date) && !Buffer.isBuffer(value)) {
    return JSON.stringify(value);
  }
  return value;
});

const queryWith = async (executor, text, params = []) => {
  const sql = String(text || '').trim();
  const values = normalizeParameters(params);
  const returnsRows = /\bRETURNING\b/i.test(sql) || /^(SELECT|WITH|VALUES|SHOW|EXPLAIN)\b/i.test(sql);

  if (returnsRows) {
    const rows = await executor.$queryRawUnsafe(sql, ...values);
    return { rows, rowCount: rows.length, command: sql.split(/\s+/, 1)[0].toUpperCase() };
  }

  const rowCount = await executor.$executeRawUnsafe(sql, ...values);
  return { rows: [], rowCount, command: sql.split(/\s+/, 1)[0].toUpperCase() };
};

const query = (text, params) => queryWith(prisma, text, params);

const getClient = async () => {
  let resolveReady;
  let rejectReady;
  let finishTransaction;
  let isFinished = false;
  let started = false;
  const ready = new Promise((resolve, reject) => {
    resolveReady = resolve;
    rejectReady = reject;
  });
  const finished = new Promise((resolve) => {
    finishTransaction = resolve;
  });

  const transaction = prisma.$transaction(async (tx) => {
    started = true;
    resolveReady(tx);
    const outcome = await finished;
    if (outcome === 'rollback') {
      const rollback = new Error('Transaction rolled back');
      rollback.code = 'OPER1ONE_TRANSACTION_ROLLBACK';
      throw rollback;
    }
  }, { maxWait: 15000, timeout: 120000 });

  transaction.catch((error) => {
    if (!started) rejectReady(error);
  });

  const tx = await ready;
  const client = {
    query: async (text, params) => {
      const command = String(text || '').trim().toUpperCase();
      if (command === 'BEGIN' || command === 'BEGIN;') {
        return { rows: [], rowCount: null, command: 'BEGIN' };
      }
      if (command === 'COMMIT' || command === 'COMMIT;') {
        if (!isFinished) {
          isFinished = true;
          finishTransaction('commit');
        }
        await transaction;
        return { rows: [], rowCount: null, command: 'COMMIT' };
      }
      if (command === 'ROLLBACK' || command === 'ROLLBACK;') {
        if (!isFinished) {
          isFinished = true;
          finishTransaction('rollback');
        }
        try {
          await transaction;
        } catch (error) {
          if (error.code !== 'OPER1ONE_TRANSACTION_ROLLBACK') throw error;
        }
        return { rows: [], rowCount: null, command: 'ROLLBACK' };
      }
      return queryWith(tx, text, params);
    },
    release: () => {
      if (isFinished) return;
      isFinished = true;
      finishTransaction('rollback');
      transaction.catch(() => {});
    }
  };

  return client;
};

const pool = { connect: getClient, query };

module.exports = {
  query,
  pool,
  getClient,
  prisma,
  connect: () => prisma.$connect(),
  disconnect: () => prisma.$disconnect()
};
