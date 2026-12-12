// backend/services/oper1one/store.js
// Helpers partilhados pelas rotas do Oper1one: validação, acesso a projectos, histórico e uso de IA.
const db = require('../../config/database');

const MAX_AI_CALLS_PER_DAY = Number.parseInt(process.env.OPER1ONE_MAX_RUNS_PER_DAY || '20', 10);

const isAdmin = (user) => ['admin', 'administrator'].includes(user.role);

const text = (v, max) => {
  if (v === undefined || v === null) return null;
  const s = String(v).trim();
  return s ? s.slice(0, max) : null;
};

const money = (v) => {
  if (v === undefined || v === null || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) && n >= 0 ? n : null;
};

const numeric = (v) => {
  if (v === undefined || v === null || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

const isoDate = (v) => (typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : null);

const toId = (v) => (/^\d+$/.test(String(v)) ? Number(v) : null);

const toNum = (v) => (v === null || v === undefined ? null : Number(v));

// O pg converte DATE para Date à meia-noite local; devolvemos sempre AAAA-MM-DD.
const toDateOnly = (v) => {
  if (!(v instanceof Date)) return v || null;
  const pad = (n) => String(n).padStart(2, '0');
  return `${v.getFullYear()}-${pad(v.getMonth() + 1)}-${pad(v.getDate())}`;
};

const mapTask = (t) => ({
  ...t,
  estimated_cost: toNum(t.estimated_cost),
  actual_cost: toNum(t.actual_cost),
  due_date: toDateOnly(t.due_date)
});
const mapMetric = (m) => ({ ...m, baseline: toNum(m.baseline), target: toNum(m.target), current: toNum(m.current) });

// Progresso de 0 a 1 de um indicador face à meta, ou null se ainda não houver dados.
function metricProgress(m) {
  if (m.current === null || m.target === null) return null;
  if (m.baseline !== null && m.target !== m.baseline) {
    return Math.max(0, Math.min(1, (m.current - m.baseline) / (m.target - m.baseline)));
  }
  if (m.direction === 'reduzir') return m.current <= m.target ? 1 : 0;
  return m.target ? Math.max(0, Math.min(1, m.current / m.target)) : null;
}

const fail = (res, status, message) => res.status(status).json({ success: false, message });

const handle = (fn) => async (req, res) => {
  try {
    await fn(req, res);
  } catch (error) {
    console.error('❌ Oper1one:', error);
    fail(res, 500, 'Erro interno no Oper1one.');
  }
};

async function logEvent(client, projectId, userId, type, summary, data = null) {
  await client.query(
    'INSERT INTO op_events (project_id, user_id, type, summary, data) VALUES ($1, $2, $3, $4, $5)',
    [projectId, userId, type, summary, data ? JSON.stringify(data) : null]
  );
}

async function loadProject(req, projectId) {
  if (!toId(projectId)) return null;
  const result = await db.query('SELECT * FROM op_projects WHERE id = $1', [projectId]);
  const project = result.rows[0];
  if (!project) return null;
  if (project.owner_id !== req.user.id && !isAdmin(req.user)) return null;
  return project;
}

// Carrega um registo filho (run, task, metric, documento…) e confirma o acesso ao projecto.
async function loadChild(req, table, id) {
  if (!toId(id)) return null;
  const result = await db.query(`SELECT * FROM ${table} WHERE id = $1`, [id]);
  const row = result.rows[0];
  if (!row) return null;
  const project = await loadProject(req, row.project_id);
  return project ? { row, project } : null;
}

async function loadProjectState(project) {
  const [company, runs, tasks, metrics, documents, opinions] = await Promise.all([
    project.company_id ? db.query('SELECT * FROM op_companies WHERE id = $1', [project.company_id]) : { rows: [] },
    db.query('SELECT * FROM op_agent_runs WHERE project_id = $1 ORDER BY created_at DESC', [project.id]),
    db.query('SELECT * FROM op_tasks WHERE project_id = $1 ORDER BY created_at ASC, id ASC', [project.id]),
    db.query('SELECT * FROM op_metrics WHERE project_id = $1 ORDER BY id ASC', [project.id]),
    db.query('SELECT * FROM op_documents WHERE project_id = $1 ORDER BY created_at ASC', [project.id]),
    db.query(
      `SELECT r.topic, r.response, r.responded_at, u.first_name, u.last_name
         FROM op_expert_requests r JOIN users u ON u.id = r.mentor_id
        WHERE r.project_id = $1 AND r.status = 'concluido' AND r.response IS NOT NULL
        ORDER BY r.responded_at ASC`,
      [project.id]
    )
  ]);

  const approvedRuns = {};
  runs.rows.filter((r) => r.status === 'approved').forEach((r) => {
    if (!approvedRuns[r.agent]) approvedRuns[r.agent] = r;
  });

  return {
    project,
    company: company.rows[0] || null,
    runs: runs.rows,
    approvedRuns,
    pendingRuns: runs.rows.filter((r) => r.status === 'awaiting_review'),
    rejectedRuns: runs.rows.filter((r) => r.status === 'rejected'),
    tasks: tasks.rows.map(mapTask),
    metrics: metrics.rows.map(mapMetric),
    documents: documents.rows,
    expertOpinions: opinions.rows
  };
}

const gateState = (state) => ({
  approvedAgents: new Set(Object.keys(state.approvedRuns)),
  tasks: state.tasks,
  metrics: state.metrics
});

// ---------- uso de IA (controlo de custos) ----------

async function aiCallsLeft(userId) {
  const usage = await db.query(
    "SELECT COUNT(*)::int AS n FROM op_ai_usage WHERE user_id = $1 AND created_at > NOW() - INTERVAL '1 day'",
    [userId]
  );
  return Math.max(0, MAX_AI_CALLS_PER_DAY - usage.rows[0].n);
}

async function recordAiCall(userId, kind, projectId = null) {
  await db.query('INSERT INTO op_ai_usage (user_id, kind, project_id) VALUES ($1, $2, $3)', [userId, kind, projectId]);
}

const aiLimitMessage = () => `Limite diário de ${MAX_AI_CALLS_PER_DAY} utilizações de IA atingido. Tente novamente amanhã.`;

module.exports = {
  db,
  isAdmin,
  text,
  money,
  numeric,
  isoDate,
  toId,
  toNum,
  toDateOnly,
  mapTask,
  mapMetric,
  metricProgress,
  fail,
  handle,
  logEvent,
  loadProject,
  loadChild,
  loadProjectState,
  gateState,
  aiCallsLeft,
  recordAiCall,
  aiLimitMessage
};
