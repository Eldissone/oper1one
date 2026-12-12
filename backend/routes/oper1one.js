// backend/routes/oper1one.js
// Oper1one CRM — empresas, projectos (ideias e empresas), agentes de IA, execução e resultados.
const express = require('express');
const router = express.Router();
const {
  db, isAdmin, text, money, numeric, isoDate, toId, toNum, toDateOnly, mapTask, mapMetric, fail, handle,
  logEvent, loadProject, loadChild, loadProjectState, gateState, aiCallsLeft, recordAiCall, aiLimitMessage
} = require('../services/oper1one/store');
const { authenticate } = require('../middlewares/auth');
const { STAGES, STAGE_KEYS, checkTransition, exitBlocker } = require('../services/oper1one/journey');
const { AGENTS, isRunnable, runAgent, nextStep } = require('../services/oper1one/agents');

const STALE_RUN_MINUTES = 5;
const INTAKE_FIELDS = ['problema', 'objectivo', 'publico_alvo', 'contexto', 'recursos', 'restricoes', 'dados'];
const RELATIONSHIP_STAGES = ['lead', 'diagnostico', 'cliente', 'parceiro', 'inactivo'];
const COMPANY_FIELDS = ['name', 'sector', 'size', 'location', 'description', 'contact_name', 'contact_email', 'contact_phone', 'relationship_stage'];

router.use(authenticate);

const pickIntake = (body) => {
  const intake = {};
  INTAKE_FIELDS.forEach((key) => {
    const value = text(body && body[key], 5000);
    if (value) intake[key] = value;
  });
  return intake;
};

// ---------- catálogo ----------

router.get('/catalog', (req, res) => {
  res.json({ success: true, data: { stages: STAGES, agents: Object.values(AGENTS) } });
});

// ---------- CRM: empresas ----------

router.get('/companies', handle(async (req, res) => {
  const result = await db.query(
    `SELECT c.*, COUNT(p.id)::int AS projects_count
       FROM op_companies c
       LEFT JOIN op_projects p ON p.company_id = c.id
      WHERE c.owner_id = $1
      GROUP BY c.id
      ORDER BY c.updated_at DESC`,
    [req.user.id]
  );
  res.json({ success: true, data: result.rows });
}));

function readCompany(body) {
  const data = {};
  COMPANY_FIELDS.forEach((key) => {
    if (body[key] !== undefined) data[key] = text(body[key], key === 'description' ? 5000 : 255);
  });
  if (data.sector === null) delete data.sector;
  if (data.relationship_stage === null) delete data.relationship_stage;
  if (data.relationship_stage && !RELATIONSHIP_STAGES.includes(data.relationship_stage)) delete data.relationship_stage;
  return data;
}

async function insertCompany(client, ownerId, data) {
  const fields = Object.keys(data);
  const result = await client.query(
    `INSERT INTO op_companies (owner_id, ${fields.join(', ')})
     VALUES ($1, ${fields.map((_, i) => `$${i + 2}`).join(', ')}) RETURNING *`,
    [ownerId, ...fields.map((f) => data[f])]
  );
  return result.rows[0];
}

router.post('/companies', handle(async (req, res) => {
  const data = readCompany(req.body || {});
  if (!data.name) return fail(res, 400, 'O nome da empresa é obrigatório.');
  const company = await insertCompany(db, req.user.id, data);
  res.status(201).json({ success: true, data: company });
}));

router.put('/companies/:id', handle(async (req, res) => {
  if (!toId(req.params.id)) return fail(res, 404, 'Empresa não encontrada.');
  const data = readCompany(req.body || {});
  if ('name' in data && !data.name) return fail(res, 400, 'O nome da empresa é obrigatório.');
  const fields = Object.keys(data);
  if (!fields.length) return fail(res, 400, 'Nada para actualizar.');
  const result = await db.query(
    `UPDATE op_companies SET ${fields.map((f, i) => `${f} = $${i + 3}`).join(', ')}, updated_at = NOW()
      WHERE id = $1 AND owner_id = $2 RETURNING *`,
    [req.params.id, req.user.id, ...fields.map((f) => data[f])]
  );
  if (!result.rows[0]) return fail(res, 404, 'Empresa não encontrada.');
  res.json({ success: true, data: result.rows[0] });
}));

// ---------- projectos ----------

router.get('/projects', handle(async (req, res) => {
  const result = await db.query(
    `SELECT p.id, p.kind, p.title, p.sector, p.stage, p.status, p.company_id, p.created_at, p.updated_at,
            c.name AS company_name,
            (SELECT COUNT(*)::int FROM op_tasks t WHERE t.project_id = p.id) AS tasks_total,
            (SELECT COUNT(*)::int FROM op_tasks t WHERE t.project_id = p.id AND t.status = 'concluida') AS tasks_done,
            (SELECT COUNT(*)::int FROM op_agent_runs r WHERE r.project_id = p.id AND r.status = 'awaiting_review') AS pending_reviews
       FROM op_projects p
       LEFT JOIN op_companies c ON c.id = p.company_id
      WHERE p.owner_id = $1
      ORDER BY p.updated_at DESC`,
    [req.user.id]
  );
  res.json({ success: true, data: result.rows });
}));

router.post('/projects', handle(async (req, res) => {
  const body = req.body || {};
  const kind = body.kind === 'empresa' ? 'empresa' : body.kind === 'ideia' ? 'ideia' : null;
  const title = text(body.title, 200);
  const intake = pickIntake(body.intake);
  if (!kind) return fail(res, 400, 'Indique se é uma ideia nova ou uma empresa existente.');
  if (!title) return fail(res, 400, 'O título é obrigatório.');
  if (!intake.problema) return fail(res, 400, 'Descreva o problema ou a ideia.');

  const client = await db.getClient();
  try {
    await client.query('BEGIN');

    let companyId = null;
    if (body.company_id) {
      if (!toId(body.company_id)) {
        await client.query('ROLLBACK');
        return fail(res, 404, 'Empresa não encontrada.');
      }
      const owned = await client.query('SELECT id FROM op_companies WHERE id = $1 AND owner_id = $2', [body.company_id, req.user.id]);
      if (!owned.rows[0]) {
        await client.query('ROLLBACK');
        return fail(res, 404, 'Empresa não encontrada.');
      }
      companyId = owned.rows[0].id;
    } else if (body.company && text(body.company.name, 200)) {
      const company = await insertCompany(client, req.user.id, readCompany(body.company));
      companyId = company.id;
    }

    const sector = text(body.sector, 80) || 'agronegocio';
    const result = await client.query(
      `INSERT INTO op_projects (owner_id, company_id, kind, title, sector, intake)
       VALUES ($1, $2, $3, $4, $5, $6::jsonb) RETURNING *`,
      [req.user.id, companyId, kind, title, sector, JSON.stringify(intake)]
    );
    const project = result.rows[0];
    await logEvent(client, project.id, req.user.id, 'projecto_criado',
      `${kind === 'ideia' ? 'Ideia' : 'Problema empresarial'} registado: ${title}`);
    await client.query('COMMIT');
    res.status(201).json({ success: true, data: project });
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}));

router.get('/projects/:id', handle(async (req, res) => {
  const project = await loadProject(req, req.params.id);
  if (!project) return fail(res, 404, 'Projecto não encontrado.');

  const state = await loadProjectState(project);
  const events = await db.query(
    `SELECT e.*, u.first_name, u.last_name FROM op_events e
       LEFT JOIN users u ON u.id = e.user_id
      WHERE e.project_id = $1 ORDER BY e.created_at DESC LIMIT 100`,
    [project.id]
  );

  res.json({
    success: true,
    data: {
      project,
      company: state.company,
      runs: state.runs,
      tasks: state.tasks,
      metrics: state.metrics,
      events: events.rows,
      next_step: nextStep(state),
      stage_blocker: project.stage === 'escalar' ? null : exitBlocker(project.stage, gateState(state))
    }
  });
}));

router.put('/projects/:id', handle(async (req, res) => {
  const project = await loadProject(req, req.params.id);
  if (!project) return fail(res, 404, 'Projecto não encontrado.');
  const body = req.body || {};

  const title = body.title !== undefined ? text(body.title, 200) : project.title;
  if (!title) return fail(res, 400, 'O título é obrigatório.');
  const status = body.status !== undefined ? body.status : project.status;
  if (!['activo', 'pausado', 'concluido', 'arquivado'].includes(status)) return fail(res, 400, 'Estado inválido.');
  const intake = body.intake !== undefined ? pickIntake(body.intake) : project.intake;
  if (!intake.problema) return fail(res, 400, 'Descreva o problema ou a ideia.');

  const result = await db.query(
    `UPDATE op_projects SET title = $2, status = $3, intake = $4::jsonb, updated_at = NOW() WHERE id = $1 RETURNING *`,
    [project.id, title, status, JSON.stringify(intake)]
  );
  const changes = [];
  if (body.intake !== undefined) changes.push('informação do projecto');
  if (status !== project.status) changes.push(`estado → ${status}`);
  if (title !== project.title) changes.push('título');
  if (changes.length) await logEvent(db, project.id, req.user.id, 'projecto_actualizado', `Actualizado: ${changes.join(', ')}`);
  res.json({ success: true, data: result.rows[0] });
}));

router.post('/projects/:id/stage', handle(async (req, res) => {
  const project = await loadProject(req, req.params.id);
  if (!project) return fail(res, 404, 'Projecto não encontrado.');
  const target = req.body && req.body.stage;
  if (!STAGE_KEYS.includes(target)) return fail(res, 400, 'Etapa inválida.');

  const state = await loadProjectState(project);
  const blocker = checkTransition(project.stage, target, gateState(state));
  if (blocker) return fail(res, 409, blocker);

  const result = await db.query(
    'UPDATE op_projects SET stage = $2, updated_at = NOW() WHERE id = $1 RETURNING *',
    [project.id, target]
  );
  const label = (key) => STAGES.find((s) => s.key === key).label;
  await logEvent(db, project.id, req.user.id, 'etapa_alterada', `Etapa: ${label(project.stage)} → ${label(target)}`,
    { from: project.stage, to: target });
  res.json({ success: true, data: result.rows[0] });
}));

router.post('/projects/:id/notes', handle(async (req, res) => {
  const project = await loadProject(req, req.params.id);
  if (!project) return fail(res, 404, 'Projecto não encontrado.');
  const note = text(req.body && req.body.text, 3000);
  if (!note) return fail(res, 400, 'Escreva a nota ou decisão.');
  await logEvent(db, project.id, req.user.id, 'nota', note);
  res.status(201).json({ success: true });
}));

// ---------- agentes de IA ----------

router.post('/projects/:id/runs', handle(async (req, res) => {
  const project = await loadProject(req, req.params.id);
  if (!project) return fail(res, 404, 'Projecto não encontrado.');
  const agentKey = req.body && req.body.agent;
  if (!isRunnable(agentKey)) return fail(res, 400, 'Este agente ainda não está disponível.');

  const state = await loadProjectState(project);
  const missing = AGENTS[agentKey].requires.filter((dep) => !state.approvedRuns[dep]);
  if (missing.length) {
    return fail(res, 409, `Primeiro aprove o resultado de: ${missing.map((m) => AGENTS[m].name).join(', ')}.`);
  }

  // Execuções que ficaram presas (ex.: servidor reiniciado) deixam de bloquear.
  await db.query(
    `UPDATE op_agent_runs SET status = 'failed', error = 'Execução interrompida', completed_at = NOW()
      WHERE project_id = $1 AND status = 'running' AND created_at < NOW() - INTERVAL '${STALE_RUN_MINUTES} minutes'`,
    [project.id]
  );
  const running = await db.query(
    "SELECT id FROM op_agent_runs WHERE project_id = $1 AND agent = $2 AND status = 'running'",
    [project.id, agentKey]
  );
  if (running.rows[0]) return fail(res, 409, 'Este agente já está a trabalhar neste projecto.');

  // Limite diário por utilizador para controlar custos de IA.
  if (await aiCallsLeft(req.user.id) <= 0) return fail(res, 429, aiLimitMessage());

  const instructions = text(req.body.instructions, 2000);
  const inserted = await db.query(
    `INSERT INTO op_agent_runs (project_id, agent, status, instructions, requested_by)
     VALUES ($1, $2, 'running', $3, $4) RETURNING *`,
    [project.id, agentKey, instructions, req.user.id]
  );
  const run = inserted.rows[0];
  await recordAiCall(req.user.id, `agente:${agentKey}`, project.id);

  try {
    const { output, model } = await runAgent(agentKey, state, instructions);
    const done = await db.query(
      `UPDATE op_agent_runs SET status = 'awaiting_review', output = $2::jsonb, model = $3, completed_at = NOW()
        WHERE id = $1 RETURNING *`,
      [run.id, JSON.stringify(output), model]
    );
    await logEvent(db, project.id, req.user.id, 'agente_executado',
      `${AGENTS[agentKey].name} entregou um resultado para revisão.`, { run_id: run.id });
    res.status(201).json({ success: true, data: done.rows[0] });
  } catch (error) {
    console.error(`❌ Oper1one agente ${agentKey}:`, error.message);
    const failed = await db.query(
      "UPDATE op_agent_runs SET status = 'failed', error = $2, completed_at = NOW() WHERE id = $1 RETURNING *",
      [run.id, String(error.message || error).slice(0, 1000)]
    );
    res.status(502).json({ success: false, message: `O agente não conseguiu concluir: ${error.message}`, data: failed.rows[0] });
  }
}));

// Ao aprovar o plano do Agente de Negócio, as acções tornam-se tarefas e os indicadores tornam-se métricas.
// Tarefas com custo estimado ficam pendentes de aprovação humana.
async function materializeBusinessPlan(client, project, run, userId) {
  const output = run.output || {};
  const plan = Array.isArray(output.plano_accao) ? output.plano_accao : [];
  const indicators = Array.isArray(output.indicadores) ? output.indicadores : [];

  for (const action of plan) {
    const cost = money(action.custo_estimado_aoa);
    const days = Number.isFinite(action.prazo_dias) && action.prazo_dias > 0 ? Math.round(action.prazo_dias) : null;
    await client.query(
      `INSERT INTO op_tasks (project_id, title, description, owner_type, approval_status, estimated_cost, due_date, source_run_id)
       VALUES ($1, $2, $3, $4, $5, $6, CASE WHEN $7::int IS NULL THEN NULL ELSE CURRENT_DATE + $7::int END, $8)`,
      [project.id, action.titulo, action.descricao || null, action.responsavel_sugerido || 'humano',
        cost ? 'pendente' : 'nao_requer', cost, days, run.id]
    );
  }
  for (const ind of indicators) {
    await client.query(
      `INSERT INTO op_metrics (project_id, name, unit, baseline, target, direction, source_run_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [project.id, ind.nome, ind.unidade || null, numeric(ind.linha_base), numeric(ind.meta), ind.direccao || 'aumentar', run.id]
    );
  }
  await logEvent(client, project.id, userId, 'plano_gerado',
    `Plano aprovado gerou ${plan.length} tarefa(s) e ${indicators.length} indicador(es).`, { run_id: run.id });
}

router.post('/runs/:id/review', handle(async (req, res) => {
  const found = await loadChild(req, 'op_agent_runs', req.params.id);
  if (!found) return fail(res, 404, 'Resultado não encontrado.');
  const { row: run, project } = found;
  const decision = req.body && req.body.decision;
  const notes = text(req.body && req.body.notes, 2000);
  if (!['approve', 'reject'].includes(decision)) return fail(res, 400, 'Decisão inválida.');
  if (run.status !== 'awaiting_review') return fail(res, 409, 'Este resultado já foi revisto.');
  if (decision === 'reject' && !notes) return fail(res, 400, 'Explique o que deve mudar para o agente melhorar a próxima versão.');

  const client = await db.getClient();
  try {
    await client.query('BEGIN');
    if (decision === 'approve') {
      // Só existe uma versão aprovada por agente. O trabalho gerado pela versão anterior
      // que ainda não começou é substituído; o que já está em curso mantém-se.
      const previous = await client.query(
        "UPDATE op_agent_runs SET status = 'superseded' WHERE project_id = $1 AND agent = $2 AND status = 'approved' RETURNING id",
        [project.id, run.agent]
      );
      const previousIds = previous.rows.map((r) => r.id);
      if (previousIds.length) {
        await client.query(
          "DELETE FROM op_tasks WHERE source_run_id = ANY($1::int[]) AND status = 'a_fazer' AND actual_cost IS NULL",
          [previousIds]
        );
        await client.query('DELETE FROM op_metrics WHERE source_run_id = ANY($1::int[]) AND current IS NULL', [previousIds]);
      }
    }

    const result = await client.query(
      `UPDATE op_agent_runs SET status = $2, review_notes = $3, reviewed_by = $4, reviewed_at = NOW()
        WHERE id = $1 RETURNING *`,
      [run.id, decision === 'approve' ? 'approved' : 'rejected', notes, req.user.id]
    );
    const agentName = AGENTS[run.agent] ? AGENTS[run.agent].name : run.agent;
    await logEvent(client, project.id, req.user.id, decision === 'approve' ? 'resultado_aprovado' : 'resultado_rejeitado',
      `${agentName}: resultado ${decision === 'approve' ? 'aprovado' : 'rejeitado'}${notes ? ` — ${notes}` : ''}`,
      { run_id: run.id });

    if (decision === 'approve' && run.agent === 'negocio') {
      await materializeBusinessPlan(client, project, result.rows[0], req.user.id);
    }
    await client.query('UPDATE op_projects SET updated_at = NOW() WHERE id = $1', [project.id]);
    await client.query('COMMIT');
    res.json({ success: true, data: result.rows[0] });
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}));

// ---------- execução: tarefas ----------

const TASK_STATUSES = ['a_fazer', 'em_curso', 'bloqueada', 'concluida'];
const OWNER_TYPES = ['humano', 'agente', 'especialista'];

router.post('/projects/:id/tasks', handle(async (req, res) => {
  const project = await loadProject(req, req.params.id);
  if (!project) return fail(res, 404, 'Projecto não encontrado.');
  const body = req.body || {};
  const title = text(body.title, 255);
  if (!title) return fail(res, 400, 'O título da tarefa é obrigatório.');
  const cost = money(body.estimated_cost);
  const ownerType = OWNER_TYPES.includes(body.owner_type) ? body.owner_type : 'humano';
  if (body.due_date && !isoDate(body.due_date)) return fail(res, 400, 'Data inválida (use AAAA-MM-DD).');

  const result = await db.query(
    `INSERT INTO op_tasks (project_id, title, description, owner_type, assignee, approval_status, estimated_cost, due_date)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING *`,
    [project.id, title, text(body.description, 3000), ownerType, text(body.assignee, 150),
      cost ? 'pendente' : 'nao_requer', cost, isoDate(body.due_date)]
  );
  await logEvent(db, project.id, req.user.id, 'tarefa_criada', `Tarefa criada: ${title}`);
  res.status(201).json({ success: true, data: mapTask(result.rows[0]) });
}));

router.put('/tasks/:id', handle(async (req, res) => {
  const found = await loadChild(req, 'op_tasks', req.params.id);
  if (!found) return fail(res, 404, 'Tarefa não encontrada.');
  const { row: task, project } = found;
  const body = req.body || {};

  const status = body.status !== undefined ? body.status : task.status;
  if (!TASK_STATUSES.includes(status)) return fail(res, 400, 'Estado inválido.');
  if (['em_curso', 'concluida'].includes(status) && ['pendente', 'rejeitada'].includes(task.approval_status)) {
    return fail(res, 409, task.approval_status === 'pendente'
      ? 'Esta tarefa tem custo e precisa de aprovação antes de começar.'
      : 'Esta tarefa foi rejeitada e não pode ser executada.');
  }
  const ownerType = body.owner_type !== undefined ? body.owner_type : task.owner_type;
  if (!OWNER_TYPES.includes(ownerType)) return fail(res, 400, 'Responsável inválido.');
  const title = body.title !== undefined ? text(body.title, 255) : task.title;
  if (!title) return fail(res, 400, 'O título da tarefa é obrigatório.');
  if (body.due_date && !isoDate(body.due_date)) return fail(res, 400, 'Data inválida (use AAAA-MM-DD).');

  const result = await db.query(
    `UPDATE op_tasks SET title = $2, description = $3, owner_type = $4, assignee = $5, status = $6,
            actual_cost = $7, due_date = $8, updated_at = NOW()
      WHERE id = $1 RETURNING *`,
    [task.id, title,
      body.description !== undefined ? text(body.description, 3000) : task.description,
      ownerType,
      body.assignee !== undefined ? text(body.assignee, 150) : task.assignee,
      status,
      body.actual_cost !== undefined ? money(body.actual_cost) : task.actual_cost,
      body.due_date !== undefined ? isoDate(body.due_date) : toDateOnly(task.due_date)]
  );
  if (status !== task.status) {
    const labels = { a_fazer: 'A fazer', em_curso: 'Em curso', bloqueada: 'Bloqueada', concluida: 'Concluída' };
    await logEvent(db, project.id, req.user.id, 'tarefa_estado', `"${title}": ${labels[task.status]} → ${labels[status]}`);
  }
  res.json({ success: true, data: mapTask(result.rows[0]) });
}));

router.post('/tasks/:id/approval', handle(async (req, res) => {
  const found = await loadChild(req, 'op_tasks', req.params.id);
  if (!found) return fail(res, 404, 'Tarefa não encontrada.');
  const { row: task, project } = found;
  // Aprovar despesas é uma decisão do dono do projecto, não do administrador da plataforma.
  if (project.owner_id !== req.user.id) return fail(res, 403, 'Só o dono do projecto pode aprovar despesas.');
  const decision = req.body && req.body.decision;
  if (!['aprovada', 'rejeitada'].includes(decision)) return fail(res, 400, 'Decisão inválida.');
  if (task.approval_status !== 'pendente') return fail(res, 409, 'Esta tarefa não está a aguardar aprovação.');

  const result = await db.query(
    'UPDATE op_tasks SET approval_status = $2, updated_at = NOW() WHERE id = $1 RETURNING *',
    [task.id, decision]
  );
  const cost = task.estimated_cost ? ` (${Number(task.estimated_cost).toLocaleString('pt-PT')} AOA)` : '';
  await logEvent(db, project.id, req.user.id, 'despesa_decidida',
    `Despesa ${decision === 'aprovada' ? 'aprovada' : 'rejeitada'}: ${task.title}${cost}`);
  res.json({ success: true, data: mapTask(result.rows[0]) });
}));

router.delete('/tasks/:id', handle(async (req, res) => {
  const found = await loadChild(req, 'op_tasks', req.params.id);
  if (!found) return fail(res, 404, 'Tarefa não encontrada.');
  await db.query('DELETE FROM op_tasks WHERE id = $1', [found.row.id]);
  await logEvent(db, found.project.id, req.user.id, 'tarefa_removida', `Tarefa removida: ${found.row.title}`);
  res.json({ success: true });
}));

// ---------- resultados: indicadores ----------

router.post('/projects/:id/metrics', handle(async (req, res) => {
  const project = await loadProject(req, req.params.id);
  if (!project) return fail(res, 404, 'Projecto não encontrado.');
  const body = req.body || {};
  const name = text(body.name, 150);
  if (!name) return fail(res, 400, 'O nome do indicador é obrigatório.');
  const result = await db.query(
    `INSERT INTO op_metrics (project_id, name, unit, baseline, target, direction)
     VALUES ($1, $2, $3, $4, $5, $6) RETURNING *`,
    [project.id, name, text(body.unit, 40), numeric(body.baseline), numeric(body.target),
      body.direction === 'reduzir' ? 'reduzir' : 'aumentar']
  );
  await logEvent(db, project.id, req.user.id, 'indicador_criado', `Indicador criado: ${name}`);
  res.status(201).json({ success: true, data: mapMetric(result.rows[0]) });
}));

router.put('/metrics/:id', handle(async (req, res) => {
  const found = await loadChild(req, 'op_metrics', req.params.id);
  if (!found) return fail(res, 404, 'Indicador não encontrado.');
  const { row: metric, project } = found;
  const body = req.body || {};
  const pick = (key) => (body[key] !== undefined ? numeric(body[key]) : metric[key]);

  const result = await db.query(
    `UPDATE op_metrics SET baseline = $2, target = $3, current = $4, updated_at = NOW() WHERE id = $1 RETURNING *`,
    [metric.id, pick('baseline'), pick('target'), pick('current')]
  );
  const updated = mapMetric(result.rows[0]);
  if (body.current !== undefined && updated.current !== toNum(metric.current)) {
    await logEvent(db, project.id, req.user.id, 'resultado_registado',
      `Resultado observado em "${metric.name}": ${updated.current ?? '—'}${metric.unit ? ` ${metric.unit}` : ''} (meta ${updated.target ?? '—'})`,
      { metric_id: metric.id, previous: toNum(metric.current), current: updated.current });
  }
  res.json({ success: true, data: updated });
}));

module.exports = router;
