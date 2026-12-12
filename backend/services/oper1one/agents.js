// backend/services/oper1one/agents.js
// AI Agent Hub da FINEV Oper1one.
// Cada agente trabalha apenas com o contexto autorizado do projecto (o próprio projecto,
// a empresa associada e resultados já aprovados). Nada de outros clientes entra no prompt.
// Os resultados ficam sempre a aguardar revisão humana antes de terem efeito.

const { GoogleGenAI } = require('@google/genai');
const { STAGES, stageIndex } = require('./journey');

const MODEL = process.env.OPER1ONE_MODEL || 'gemini-2.5-flash';
const apiKey = process.env.GEMINI_API_KEY || process.env.GOOGLE_GENAI_API_KEY;
const ai = apiKey ? new GoogleGenAI({ apiKey }) : null;

const AGENTS = {
  diagnostico: {
    key: 'diagnostico',
    number: '01',
    name: 'Agente de Diagnóstico',
    role: 'Identifica problemas, recolhe informação, analisa processos e prepara o diagnóstico inicial.',
    delivers: 'Relatório de diagnóstico e mapa de oportunidades',
    status: 'activo',
    requires: []
  },
  negocio: {
    key: 'negocio',
    number: '02',
    name: 'Agente de Negócio',
    role: 'Estrutura a ideia: clientes, proposta de valor, concorrência, receitas, custos e hipóteses.',
    delivers: 'Modelo de negócio, plano de validação, plano de acção e indicadores',
    status: 'activo',
    requires: ['diagnostico']
  },
  solucoes: {
    key: 'solucoes',
    number: '03',
    name: 'Agente de Soluções Tecnológicas',
    role: 'Traduz necessidades em requisitos funcionais, automações, integrações e protótipos.',
    delivers: 'Especificações, arquitectura proposta e plano de desenvolvimento',
    status: 'planeado',
    requires: ['negocio']
  },
  execucao: {
    key: 'execucao',
    number: '04',
    name: 'Agente de Execução',
    role: 'Converte o plano aprovado em tarefas, acompanha prazos e sinaliza bloqueios.',
    delivers: 'Plano operacional, tarefas e relatórios de progresso',
    status: 'planeado',
    requires: ['negocio']
  },
  resultados: {
    key: 'resultados',
    number: '05',
    name: 'Agente de Resultados',
    role: 'Compara metas e resultados, analisa desvios e recomenda ajustes.',
    delivers: 'Painel de indicadores e recomendações de melhoria',
    status: 'planeado',
    requires: ['negocio']
  }
};

const BASE_PROMPT = `
És um agente da FINEV Oper1one, uma plataforma de desenvolvimento empresarial que ajuda
empreendedores e empresas (com foco inicial no agronegócio em Angola) a passar
da ideia à operação e da operação à escala: Diagnosticar → Estruturar → Construir → Testar → Medir → Escalar.

Regras:
- Escreve em português de Angola/Portugal, de forma clara, concreta e prática.
- Trabalha apenas com a informação do projecto fornecida. Não inventes números, clientes ou factos;
  quando faltar informação, regista-a como informação em falta ou como hipótese a validar.
- Valores monetários em Kwanzas (AOA). Usa null quando não houver base para estimar.
- Prefere soluções simples, baratas e testáveis numa operação limitada antes de investir.
- Se a decisão exigir experiência humana (jurídica, técnica especializada, financiamento), indica-o em "precisa_especialista".
- Responde APENAS com um objecto JSON válido no formato pedido, sem texto adicional.
`.trim();

const AGENT_PROMPTS = {
  diagnostico: `
És o Agente de Diagnóstico. Analisa o problema ou ideia descrita e produz o diagnóstico inicial.
Formato JSON:
{
  "resumo": "string — síntese do diagnóstico em 3 a 5 frases",
  "problema_central": "string",
  "causas_provaveis": [{ "causa": "string", "evidencia": "string", "confianca": "alta|media|baixa" }],
  "necessidades": ["string"],
  "riscos": [{ "risco": "string", "impacto": "alto|medio|baixo", "mitigacao": "string" }],
  "oportunidades": [{ "oportunidade": "string", "impacto_esperado": "string" }],
  "informacao_em_falta": ["string"],
  "perguntas_ao_cliente": ["string"],
  "precisa_especialista": { "necessario": true|false, "area": "string", "motivo": "string" }
}`.trim(),

  negocio: `
És o Agente de Negócio. Com base no diagnóstico aprovado, estrutura o modelo de negócio e um plano
executável. O plano deve começar por validar a procura antes de construir e privilegiar ofertas replicáveis.
Formato JSON:
{
  "proposta_valor": "string",
  "segmentos_clientes": [{ "segmento": "string", "dor_principal": "string" }],
  "modelo_receita": [{ "fonte": "string", "descricao": "string" }],
  "estrutura_custos": [{ "item": "string", "tipo": "fixo|variavel", "estimativa_aoa": number|null }],
  "concorrencia_a_investigar": ["string"],
  "hipoteses": [{ "hipotese": "string", "como_validar": "string", "criterio_sucesso": "string" }],
  "plano_accao": [{
    "titulo": "string",
    "descricao": "string",
    "responsavel_sugerido": "humano|agente|especialista",
    "custo_estimado_aoa": number|null,
    "prazo_dias": number|null
  }],
  "indicadores": [{ "nome": "string", "unidade": "string", "linha_base": number|null, "meta": number, "direccao": "aumentar|reduzir" }],
  "precisa_especialista": { "necessario": true|false, "area": "string", "motivo": "string" }
}
Limites: no máximo 8 acções no plano e 5 indicadores.`.trim()
};

// ---------- normalização defensiva da saída do modelo ----------

const str = (v, max = 2000) => (v === undefined || v === null ? '' : String(v).trim().slice(0, max));
const num = (v) => {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};
const oneOf = (v, allowed, fallback) => (allowed.includes(v) ? v : fallback);
const list = (v, max = 12) => (Array.isArray(v) ? v.slice(0, max) : []);
const strList = (v, max = 12) => list(v, max).map((x) => str(x, 500)).filter(Boolean);

const normalizeSpecialist = (v) => ({
  necessario: Boolean(v && v.necessario),
  area: str(v && v.area, 150),
  motivo: str(v && v.motivo, 500)
});

const NORMALIZERS = {
  diagnostico: (o) => ({
    resumo: str(o.resumo),
    problema_central: str(o.problema_central, 1000),
    causas_provaveis: list(o.causas_provaveis).map((c) => ({
      causa: str(c && c.causa, 500),
      evidencia: str(c && c.evidencia, 500),
      confianca: oneOf(c && c.confianca, ['alta', 'media', 'baixa'], 'media')
    })).filter((c) => c.causa),
    necessidades: strList(o.necessidades),
    riscos: list(o.riscos).map((r) => ({
      risco: str(r && r.risco, 500),
      impacto: oneOf(r && r.impacto, ['alto', 'medio', 'baixo'], 'medio'),
      mitigacao: str(r && r.mitigacao, 500)
    })).filter((r) => r.risco),
    oportunidades: list(o.oportunidades).map((p) => ({
      oportunidade: str(p && p.oportunidade, 500),
      impacto_esperado: str(p && p.impacto_esperado, 500)
    })).filter((p) => p.oportunidade),
    informacao_em_falta: strList(o.informacao_em_falta),
    perguntas_ao_cliente: strList(o.perguntas_ao_cliente),
    precisa_especialista: normalizeSpecialist(o.precisa_especialista)
  }),

  negocio: (o) => ({
    proposta_valor: str(o.proposta_valor, 1000),
    segmentos_clientes: list(o.segmentos_clientes).map((s) => ({
      segmento: str(s && s.segmento, 300),
      dor_principal: str(s && s.dor_principal, 500)
    })).filter((s) => s.segmento),
    modelo_receita: list(o.modelo_receita).map((r) => ({
      fonte: str(r && r.fonte, 300),
      descricao: str(r && r.descricao, 500)
    })).filter((r) => r.fonte),
    estrutura_custos: list(o.estrutura_custos).map((c) => ({
      item: str(c && c.item, 300),
      tipo: oneOf(c && c.tipo, ['fixo', 'variavel'], 'variavel'),
      estimativa_aoa: num(c && c.estimativa_aoa)
    })).filter((c) => c.item),
    concorrencia_a_investigar: strList(o.concorrencia_a_investigar),
    hipoteses: list(o.hipoteses).map((h) => ({
      hipotese: str(h && h.hipotese, 500),
      como_validar: str(h && h.como_validar, 500),
      criterio_sucesso: str(h && h.criterio_sucesso, 500)
    })).filter((h) => h.hipotese),
    plano_accao: list(o.plano_accao, 8).map((a) => ({
      titulo: str(a && a.titulo, 255),
      descricao: str(a && a.descricao, 1000),
      responsavel_sugerido: oneOf(a && a.responsavel_sugerido, ['humano', 'agente', 'especialista'], 'humano'),
      custo_estimado_aoa: num(a && a.custo_estimado_aoa),
      prazo_dias: num(a && a.prazo_dias)
    })).filter((a) => a.titulo),
    indicadores: list(o.indicadores, 5).map((i) => ({
      nome: str(i && i.nome, 150),
      unidade: str(i && i.unidade, 40),
      linha_base: num(i && i.linha_base),
      meta: num(i && i.meta),
      direccao: oneOf(i && i.direccao, ['aumentar', 'reduzir'], 'aumentar')
    })).filter((i) => i.nome),
    precisa_especialista: normalizeSpecialist(o.precisa_especialista)
  })
};

// ---------- contexto do projecto ----------

const INTAKE_LABELS = {
  problema: 'Problema ou ideia',
  objectivo: 'Objectivo',
  publico_alvo: 'Público-alvo / clientes',
  contexto: 'Como funciona hoje',
  recursos: 'Recursos disponíveis (orçamento, equipa, terreno, equipamento)',
  restricoes: 'Restrições e riscos conhecidos',
  dados: 'Dados e números disponíveis'
};

// ctx: { project, company, approvedRuns: {agent: run}, rejectedRuns: [run], tasks, metrics }
function buildContext(agentKey, ctx, instructions) {
  const { project, company } = ctx;
  const lines = [];
  lines.push(`PROJECTO: ${project.title}`);
  lines.push(`Tipo: ${project.kind === 'ideia' ? 'Ideia de negócio nova' : 'Empresa existente'}`);
  lines.push(`Sector: ${project.sector}`);
  lines.push(`Etapa actual: ${project.stage}`);

  if (company) {
    lines.push('', 'EMPRESA:');
    lines.push(`Nome: ${company.name}`);
    if (company.size) lines.push(`Dimensão: ${company.size}`);
    if (company.location) lines.push(`Localização: ${company.location}`);
    if (company.description) lines.push(`Descrição: ${company.description}`);
  }

  lines.push('', 'INFORMAÇÃO RECOLHIDA:');
  const intake = project.intake || {};
  Object.entries(INTAKE_LABELS).forEach(([key, label]) => {
    if (intake[key]) lines.push(`${label}: ${str(intake[key], 3000)}`);
  });

  const approved = ctx.approvedRuns || {};
  if (approved.diagnostico && agentKey !== 'diagnostico') {
    lines.push('', 'DIAGNÓSTICO APROVADO:', JSON.stringify(approved.diagnostico.output));
    if (approved.diagnostico.review_notes) lines.push(`Notas do cliente: ${approved.diagnostico.review_notes}`);
  }
  if (approved.negocio && agentKey !== 'negocio') {
    lines.push('', 'MODELO DE NEGÓCIO APROVADO:', JSON.stringify(approved.negocio.output));
  }

  const feedback = (ctx.rejectedRuns || []).filter((r) => r.agent === agentKey && r.review_notes).slice(0, 3);
  if (feedback.length) {
    lines.push('', 'VERSÕES ANTERIORES REJEITADAS — ter em conta este feedback:');
    feedback.forEach((r) => lines.push(`- ${r.review_notes}`));
  }

  // Documentos do cliente (texto extraído de ficheiros, fotos e áudio), com limite de tamanho total.
  let budget = 12000;
  const docs = (ctx.documents || []).filter((d) => d.extracted_text);
  if (docs.length) {
    lines.push('', 'DOCUMENTOS DO CLIENTE:');
    for (const d of docs) {
      if (budget <= 0) break;
      const body = str(d.extracted_text, Math.min(4000, budget));
      budget -= body.length;
      lines.push(`--- ${d.filename} (${d.kind}) ---`, body);
    }
  }

  // Pareceres da Rede FINEV: experiência humana validada que os agentes devem respeitar.
  if ((ctx.expertOpinions || []).length) {
    lines.push('', 'PARECERES DE ESPECIALISTAS (prevalecem sobre suposições):');
    ctx.expertOpinions.forEach((o) => {
      lines.push(`- ${o.first_name} ${o.last_name || ''} sobre "${o.topic}": ${str(o.response, 2000)}`);
    });
  }

  if ((ctx.metrics || []).length) {
    lines.push('', 'INDICADORES:');
    ctx.metrics.forEach((m) => {
      lines.push(`- ${m.name} (${m.unit || 's/ unidade'}): base ${m.baseline ?? '?'}, meta ${m.target ?? '?'}, actual ${m.current ?? 'por medir'}`);
    });
  }

  if (instructions) lines.push('', `INSTRUÇÕES ADICIONAIS DO UTILIZADOR: ${str(instructions, 2000)}`);
  return lines.join('\n');
}

// ---------- execução ----------

function parseJson(text) {
  const raw = String(text || '').trim().replace(/^```(?:json)?\s*/i, '').replace(/```$/, '').trim();
  const start = raw.indexOf('{');
  const end = raw.lastIndexOf('}');
  if (start === -1 || end === -1) throw new Error('O agente não devolveu um JSON válido.');
  return JSON.parse(raw.slice(start, end + 1));
}

function isRunnable(agentKey) {
  return Boolean(AGENTS[agentKey] && AGENTS[agentKey].status === 'activo' && AGENT_PROMPTS[agentKey]);
}

// Devolve { output, model }. Lança erro se a IA não estiver configurada ou a resposta for inválida.
async function runAgent(agentKey, ctx, instructions) {
  if (!isRunnable(agentKey)) throw new Error('Este agente ainda não está disponível.');
  if (!ai) throw new Error('IA não configurada: defina GEMINI_API_KEY no servidor.');

  const response = await ai.models.generateContent({
    model: MODEL,
    contents: [{ role: 'user', parts: [{ text: buildContext(agentKey, ctx, instructions) }] }],
    config: {
      systemInstruction: `${BASE_PROMPT}\n\n${AGENT_PROMPTS[agentKey]}`,
      responseMimeType: 'application/json',
      temperature: 0.3
    }
  });

  return { output: NORMALIZERS[agentKey](parseJson(response.text)), model: MODEL };
}

// ---------- agente coordenador ----------
// Decide o próximo passo do projecto a partir do estado actual. É determinístico de propósito:
// a orquestração tem de ser previsível e auditável; só o trabalho de cada agente usa o modelo.
function nextStep(ctx) {
  const { project, approvedRuns = {}, pendingRuns = [], tasks = [], metrics = [] } = ctx;
  const stage = STAGES[stageIndex(project.stage)];

  if (pendingRuns.length) {
    const run = pendingRuns[0];
    return { action: 'review_run', runId: run.id, message: `Reveja o resultado do ${AGENTS[run.agent].name} e aprove ou peça uma nova versão.` };
  }
  if (!approvedRuns.diagnostico) {
    return { action: 'run_agent', agent: 'diagnostico', message: 'Comece pelo diagnóstico: o Agente de Diagnóstico analisa o problema descrito.' };
  }
  if (!approvedRuns.negocio) {
    if (project.stage === 'diagnosticar') return { action: 'advance', message: 'Diagnóstico aprovado. Avance para Estruturar.' };
    return { action: 'run_agent', agent: 'negocio', message: 'Peça ao Agente de Negócio o modelo de negócio e o plano de acção.' };
  }
  if (project.stage === 'estruturar') return { action: 'advance', message: 'Plano aprovado. Avance para Construir e comece a executar as tarefas.' };

  const pendingApproval = tasks.filter((t) => t.approval_status === 'pendente');
  if (pendingApproval.length) {
    return { action: 'approve_tasks', message: `${pendingApproval.length} tarefa(s) com custo aguardam a sua aprovação.` };
  }
  const blocked = tasks.filter((t) => t.status === 'bloqueada');
  if (blocked.length) {
    return { action: 'unblock', message: `${blocked.length} tarefa(s) bloqueada(s). Considere envolver um especialista da Rede FINEV.` };
  }
  if (project.stage === 'construir' && !tasks.some((t) => t.status === 'concluida')) {
    return { action: 'execute', message: 'Execute as tarefas do plano e marque-as como concluídas.' };
  }
  if (['construir', 'testar'].includes(project.stage) && !metrics.some((m) => m.current !== null)) {
    return { action: 'measure', message: 'Teste a solução numa operação limitada e registe os resultados nos indicadores.' };
  }
  if (stage && stage.key !== 'escalar') {
    return { action: 'advance', message: `Quando estiver pronto, avance de "${stage.label}" para a etapa seguinte.` };
  }
  return { action: 'scale', message: 'Projecto em escala: replique o que funcionou e prepare o dossier de crescimento ou financiamento.' };
}

module.exports = { AGENTS, isRunnable, runAgent, nextStep, ai, MODEL, BASE_PROMPT };
