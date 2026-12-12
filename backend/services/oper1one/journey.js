// backend/services/oper1one/journey.js
// Jornada FINEV Oper1one: Diagnosticar → Estruturar → Construir → Testar → Medir → Escalar.
// Cada etapa define o que a plataforma espera antes de deixar o projecto avançar.

const STAGES = [
  {
    key: 'diagnosticar',
    label: 'Diagnosticar',
    goal: 'Compreender o problema, as causas prováveis, os riscos e a informação em falta.',
    agents: ['diagnostico'],
    gate: 'Diagnóstico aprovado'
  },
  {
    key: 'estruturar',
    label: 'Estruturar',
    goal: 'Definir proposta de valor, clientes, receitas, custos, hipóteses e plano de acção.',
    agents: ['negocio'],
    gate: 'Modelo de negócio e plano aprovados'
  },
  {
    key: 'construir',
    label: 'Construir',
    goal: 'Executar o plano aprovado: tarefas, responsáveis, aprovações e custos.',
    agents: ['solucoes', 'execucao'],
    gate: 'Pelo menos uma tarefa concluída'
  },
  {
    key: 'testar',
    label: 'Testar',
    goal: 'Testar a solução numa operação limitada e registar resultados reais.',
    agents: ['execucao'],
    gate: 'Pelo menos um resultado observado registado num indicador'
  },
  {
    key: 'medir',
    label: 'Medir',
    goal: 'Comparar resultados com as metas, analisar desvios e decidir ajustes.',
    agents: ['resultados'],
    gate: 'Todos os indicadores com resultado observado'
  },
  {
    key: 'escalar',
    label: 'Escalar',
    goal: 'Replicar o que funcionou e preparar crescimento ou financiamento.',
    agents: ['resultados'],
    gate: null
  }
];

const STAGE_KEYS = STAGES.map((s) => s.key);

const stageIndex = (key) => STAGE_KEYS.indexOf(key);

// state: { approvedAgents: Set<string>, tasks: [{status}], metrics: [{current}] }
// Devolve null se o projecto pode sair da etapa actual, ou a razão do bloqueio.
function exitBlocker(stageKey, state) {
  switch (stageKey) {
    case 'diagnosticar':
      return state.approvedAgents.has('diagnostico') ? null : 'Aprove um diagnóstico antes de avançar.';
    case 'estruturar':
      return state.approvedAgents.has('negocio') ? null : 'Aprove o modelo de negócio e o plano de acção antes de avançar.';
    case 'construir':
      return state.tasks.some((t) => t.status === 'concluida') ? null : 'Conclua pelo menos uma tarefa do plano antes de testar.';
    case 'testar':
      return state.metrics.some((m) => m.current !== null && m.current !== undefined)
        ? null
        : 'Registe pelo menos um resultado observado num indicador.';
    case 'medir':
      if (state.metrics.length === 0) return 'Defina indicadores antes de escalar.';
      return state.metrics.every((m) => m.current !== null && m.current !== undefined)
        ? null
        : 'Registe o resultado observado de todos os indicadores antes de escalar.';
    default:
      return 'O projecto já está na última etapa.';
  }
}

// Recuar é sempre permitido; avançar só uma etapa de cada vez e se a etapa actual estiver cumprida.
function checkTransition(fromKey, toKey, state) {
  const from = stageIndex(fromKey);
  const to = stageIndex(toKey);
  if (to === -1) return 'Etapa inválida.';
  if (to === from) return 'O projecto já está nesta etapa.';
  if (to < from) return null;
  if (to > from + 1) return 'Avance uma etapa de cada vez.';
  return exitBlocker(fromKey, state);
}

module.exports = { STAGES, STAGE_KEYS, stageIndex, exitBlocker, checkTransition };
