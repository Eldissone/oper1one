(() => {
  if (typeof window === 'undefined') return;

  const planRoot = document.getElementById('assistant-plan');
  if (!planRoot) return;

  const API_BASE = window.API_BASE || (window.BACKEND_URL ? `${window.BACKEND_URL}/api` : '/api');

  const elements = {
    profileName: document.getElementById('assistant-profile-name'),
    profileFocus: document.getElementById('assistant-profile-focus'),
    profileHint: document.getElementById('assistant-profile-hint'),
    profileTags: document.getElementById('assistant-profile-tags'),
    goals: document.getElementById('assistant-goals'),
    goalsAverage: document.getElementById('assistant-goals-average'),
    goalsAverageBar: document.getElementById('assistant-goals-average-bar'),
    followup: document.getElementById('assistant-followup'),
    lastUpdate: document.getElementById('assistant-last-update')
  };

  const INTEREST_LABELS = {
    fin: 'Financas e Investimentos',
    tech: 'Tecnologia',
    biz: 'Negocios',
    agro: 'Agronegocio',
    life: 'Desenvolvimento Pessoal',
    health: 'Saude e Bem-estar'
  };

  const INTEREST_AREAS = {
    fin: 'FIN',
    tech: 'TECH',
    biz: 'BIZ',
    agro: 'AGRO',
    life: 'LIFE',
    health: 'HEALTH'
  };

  const AREA_LABELS = {
    FIN: 'Financas',
    TECH: 'Tecnologia',
    BIZ: 'Negocios',
    AGRO: 'Agronegocio',
    LIFE: 'Desenvolvimento',
    HEALTH: 'Saude'
  };

  const GOALS_BY_INTEREST = {
    fin: [
      'Definir reserva de emergencia com metas mensais',
      'Criar carteira inicial com diversificacao basica',
      'Revisar fluxo de caixa e ajustar prioridades'
    ],
    tech: [
      'Montar plano de estudo em 12 semanas',
      'Construir um projeto de portfolio aplicavel',
      'Atualizar LinkedIn e CV para a vaga alvo'
    ],
    biz: [
      'Validar modelo de negocio com entrevistas',
      'Definir metas de receita para os proximos 90 dias',
      'Estruturar funil de vendas com indicadores claros'
    ],
    agro: [
      'Mapear custos e margem por safra',
      'Planejar melhorias sustentaveis para a producao',
      'Definir metas de produtividade e qualidade'
    ],
    life: [
      'Criar rotina de habitos com foco em consistencia',
      'Definir objetivos pessoais mensuraveis',
      'Acompanhar progresso semanal com feedback'
    ],
    health: [
      'Estabelecer rotina de bem-estar monitoravel',
      'Definir metas de energia, sono e alimentacao',
      'Revisar indicadores de saude mensalmente'
    ],
    default: [
      'Definir objetivo principal para os proximos 90 dias',
      'Organizar rotina semanal de aprendizado',
      'Registrar progresso e desafios para mentoria'
    ],
    mentor: [
      'Estruturar plano de sessoes com marcos claros',
      'Definir entregaveis para mentorados nas proximas 4 semanas',
      'Criar checklist de acompanhamento e feedback'
    ]
  };

  const FOLLOWUP_BY_ROLE = {
    mentor: [
      'Check-ins semanais com ajuste de plano',
      'Resumo de progresso por mentorado',
      'Alertas de risco de desistencias'
    ],
    default: [
      'Check-ins semanais e ajustes de metas',
      'Resumo de progresso a cada sessao',
      'Alertas quando houver queda de consistencia'
    ]
  };

  const ROLE_LABELS = {
    mentor: 'Mentor',
    admin: 'Admin',
    administrator: 'Admin',
    premium: 'Premium',
    pro: 'Pro',
    basic: 'Basico',
    user: 'Usuario'
  };

  const STATUS_LABELS = {
    active: 'Ativa',
    archived: 'Arquivada',
    completed: 'Concluida',
    paused: 'Pausada'
  };

  const clampProgress = (value) => {
    const parsed = Number.parseInt(value, 10);
    if (Number.isNaN(parsed)) return 0;
    return Math.max(0, Math.min(100, parsed));
  };

  function safeJsonParse(value) {
    if (!value) return null;
    try {
      return JSON.parse(value);
    } catch (error) {
      return null;
    }
  }

  function getUser() {
    return safeJsonParse(localStorage.getItem('fin_user')) || {};
  }

  function getPreferences() {
    return safeJsonParse(localStorage.getItem('user_preferences')) || {};
  }

  function getToken() {
    return localStorage.getItem('fin_token');
  }

  function getDisplayName(user) {
    const firstName = user.firstName || user.name || '';
    const lastName = user.lastName || '';
    const fullName = `${firstName} ${lastName}`.trim();
    return fullName || 'Seu perfil';
  }

  function normalizeInterestKey(value) {
    if (!value) return '';
    const raw = String(value).toLowerCase().trim();
    const mapped = {
      fin: 'fin',
      finance: 'fin',
      financas: 'fin',
      financeiro: 'fin',
      tech: 'tech',
      tecnologia: 'tech',
      dev: 'tech',
      biz: 'biz',
      business: 'biz',
      negocio: 'biz',
      negocios: 'biz',
      agro: 'agro',
      agronegocio: 'agro',
      life: 'life',
      desenvolvimento: 'life',
      health: 'health',
      saude: 'health',
      'financas e investimentos': 'fin',
      'tecnologia e inovacao': 'tech'
    };

    return mapped[raw] || mapped[raw.replace(/\s+/g, ' ')] || raw;
  }

  function resolveInterest(user, preferences) {
    const candidates = [
      preferences.mainInterest,
      user.mainInterest,
      user.interest,
      user.area,
      user.segment,
      user.category
    ];
    for (const value of candidates) {
      const key = normalizeInterestKey(value);
      if (key) return key;
    }
    return '';
  }

  function resolveRole(user) {
    const role = String(user.role || '').toLowerCase().trim();
    if (role.includes('mentor')) return 'mentor';
    if (role.includes('admin')) return 'admin';
    if (role.includes('premium')) return 'premium';
    if (role.includes('pro')) return 'pro';
    if (role.includes('basic')) return 'basic';
    return role || 'user';
  }

  function getGoals(interestKey, roleKey) {
    if (roleKey === 'mentor') return GOALS_BY_INTEREST.mentor;
    if (GOALS_BY_INTEREST[interestKey]) return GOALS_BY_INTEREST[interestKey];
    return GOALS_BY_INTEREST.default;
  }

  function getFollowup(roleKey) {
    if (FOLLOWUP_BY_ROLE[roleKey]) return FOLLOWUP_BY_ROLE[roleKey];
    return FOLLOWUP_BY_ROLE.default;
  }

  function clearContainer(container) {
    if (!container) return;
    while (container.firstChild) {
      container.removeChild(container.firstChild);
    }
  }

  function renderTags(container, tags) {
    if (!container) return;
    clearContainer(container);
    tags.forEach((tag) => {
      const span = document.createElement('span');
      span.className = `text-xs px-2 py-1 rounded-full ${tag.className}`;
      span.textContent = tag.label;
      container.appendChild(span);
    });
  }

  function renderGoals(goals) {
    if (!elements.goals) return;
    clearContainer(elements.goals);

    if (!goals.length) {
      const empty = document.createElement('li');
      empty.className = 'text-xs text-slate-400';
      empty.textContent = 'Sem metas definidas ainda.';
      elements.goals.appendChild(empty);
      return;
    }

    goals.forEach((goal) => {
      const li = document.createElement('li');
      li.className = 'rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#141414] p-3';

      const title = document.createElement('div');
      title.className = 'flex items-center justify-between gap-3';

      const titleText = document.createElement('span');
      titleText.className = 'text-sm font-semibold text-text-main dark:text-white';
      titleText.textContent = goal.title || goal.description || 'Meta';

      const progressText = document.createElement('span');
      progressText.className = 'text-xs text-slate-400';
      progressText.textContent = `${goal.progress}%`;

      title.appendChild(titleText);
      title.appendChild(progressText);

      const bar = document.createElement('div');
      bar.className = 'mt-2 h-1.5 rounded-full bg-slate-200 dark:bg-slate-700';

      const barFill = document.createElement('div');
      barFill.className = 'h-1.5 rounded-full bg-primary';
      barFill.style.width = `${goal.progress}%`;
      bar.appendChild(barFill);

      const meta = document.createElement('div');
      meta.className = 'mt-2 flex flex-wrap gap-2';

      if (goal.areaLabel) {
        const areaBadge = document.createElement('span');
        areaBadge.className = 'text-[10px] px-2 py-1 rounded-full bg-primary/10 text-primary';
        areaBadge.textContent = goal.areaLabel;
        meta.appendChild(areaBadge);
      }

      if (goal.mentoriaLabel) {
        const mentoriaBadge = document.createElement('span');
        mentoriaBadge.className = 'text-[10px] px-2 py-1 rounded-full bg-slate-100 text-slate-600 dark:bg-[#2a2a2a] dark:text-slate-300';
        mentoriaBadge.textContent = goal.mentoriaLabel;
        meta.appendChild(mentoriaBadge);
      }

      if (goal.statusLabel) {
        const statusBadge = document.createElement('span');
        statusBadge.className = 'text-[10px] px-2 py-1 rounded-full bg-slate-100 text-slate-500 dark:bg-[#2a2a2a] dark:text-slate-300';
        statusBadge.textContent = goal.statusLabel;
        meta.appendChild(statusBadge);
      }

      li.appendChild(title);
      li.appendChild(bar);
      if (meta.childNodes.length) {
        li.appendChild(meta);
      }
      elements.goals.appendChild(li);
    });
  }

  function renderFollowup(list, fallbackTexts) {
    if (!elements.followup) return;
    clearContainer(elements.followup);

    if (!list.length) {
      fallbackTexts.forEach((text) => {
        const li = document.createElement('li');
        li.className = 'flex items-start gap-2';
        const icon = document.createElement('span');
        icon.className = 'material-symbols-outlined text-primary text-base leading-none';
        icon.textContent = 'autorenew';
        const span = document.createElement('span');
        span.textContent = text;
        li.appendChild(icon);
        li.appendChild(span);
        elements.followup.appendChild(li);
      });
      return;
    }

    list.forEach((item) => {
      const li = document.createElement('li');
      li.className = 'flex items-start gap-2';

      const icon = document.createElement('span');
      icon.className = 'material-symbols-outlined text-primary text-base leading-none';
      icon.textContent = 'insights';

      const wrapper = document.createElement('div');
      wrapper.className = 'flex flex-col';

      const text = document.createElement('span');
      text.textContent = item.note || 'Atualizacao registrada';

      const meta = document.createElement('span');
      meta.className = 'text-xs text-slate-400';
      meta.textContent = `${item.goalTitle || 'Meta'} • ${item.progress}%`;

      wrapper.appendChild(text);
      wrapper.appendChild(meta);

      li.appendChild(icon);
      li.appendChild(wrapper);
      elements.followup.appendChild(li);
    });
  }

  function updateGoalsAverage(goals) {
    if (!elements.goalsAverage || !elements.goalsAverageBar) return;
    if (!goals.length) {
      elements.goalsAverage.textContent = '0%';
      elements.goalsAverageBar.style.width = '0%';
      return;
    }
    const total = goals.reduce((sum, goal) => sum + goal.progress, 0);
    const avg = Math.round(total / goals.length);
    elements.goalsAverage.textContent = `${avg}%`;
    elements.goalsAverageBar.style.width = `${avg}%`;
  }

  function normalizeGoal(goal, fallbackSector) {
    if (typeof goal === 'string') {
      return {
        title: goal,
        description: goal,
        sector: fallbackSector || '',
        progress: 0,
        status: 'active',
        mentoria_id: null
      };
    }
    return {
      title: goal.title || goal.description || '',
      description: goal.description || goal.title || '',
      sector: goal.sector || fallbackSector || '',
      progress: clampProgress(goal.progress),
      status: goal.status || 'active',
      mentoria_id: goal.mentoria_id || null,
      mentoria_titulo: goal.mentoria_titulo,
      mentoria_area: goal.mentoria_area
    };
  }

  function formatAreaLabel(goal) {
    if (goal.mentoria_area) {
      return AREA_LABELS[goal.mentoria_area] || goal.mentoria_area;
    }
    if (!goal.sector) return '';
    const upper = String(goal.sector).toUpperCase();
    return AREA_LABELS[upper] || INTEREST_LABELS[goal.sector] || goal.sector;
  }

  function buildSuggestedGoals(interestKey, roleKey, mentorships = []) {
    const baseGoals = getGoals(interestKey, roleKey);
    const sector = INTEREST_AREAS[interestKey] || interestKey || '';
    const mentoriaId = mentorships.length ? mentorships[0].id : null;
    const mentoriaTitle = mentorships.length ? mentorships[0].title : '';

    return baseGoals.map((goalText, index) => ({
      title: goalText,
      description: goalText,
      sector,
      progress: 0,
      status: 'active',
      mentoria_id: mentoriaId,
      mentoria_titulo: mentoriaTitle,
      mentoria_area: mentorships.length ? mentorships[0].area : null,
      order: index + 1
    }));
  }

  function buildGoalView(goal) {
    return {
      title: goal.title,
      description: goal.description,
      sector: goal.sector,
      progress: goal.progress,
      status: goal.status,
      areaLabel: formatAreaLabel(goal),
      statusLabel: STATUS_LABELS[goal.status] || 'Ativa',
      mentoriaLabel: goal.mentoria_titulo ? `Mentoria: ${goal.mentoria_titulo}` : ''
    };
  }

  async function fetchJson(url, options = {}) {
    const response = await fetch(url, options);
    const text = await response.text();
    let data = null;
    if (text) {
      try {
        data = JSON.parse(text);
      } catch (error) {
        data = null;
      }
    }
    if (!response.ok) {
      const message = data?.message || response.statusText || 'Erro na requisicao';
      throw new Error(message);
    }
    return data;
  }

  async function fetchGoalsFromApi() {
    const token = getToken();
    if (!token) return null;
    try {
      const result = await fetchJson(`${API_BASE}/goals?status=active`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      return Array.isArray(result?.data) ? result.data : [];
    } catch (error) {
      return null;
    }
  }

  async function fetchUpdatesFromApi() {
    const token = getToken();
    if (!token) return null;
    try {
      const result = await fetchJson(`${API_BASE}/goals/updates?limit=3`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      return Array.isArray(result?.data) ? result.data : [];
    } catch (error) {
      return null;
    }
  }

  async function fetchActiveMentorships() {
    const token = getToken();
    if (!token) return [];
    try {
      const result = await fetchJson(`${API_BASE}/profile/active-mentorships`, {
        headers: { Authorization: `Bearer ${token}` }
      });
      return Array.isArray(result?.data) ? result.data : [];
    } catch (error) {
      return [];
    }
  }

  async function persistGoals(goals, options = {}) {
    const token = getToken();
    if (!token) return null;
    try {
      const payload = {
        goals: goals.map((goal) => ({
          title: goal.title,
          description: goal.description,
          sector: goal.sector,
          progress: goal.progress,
          status: goal.status || 'active',
          mentoria_id: goal.mentoria_id || null
        })),
        replace: options.replace !== false,
        updateNote: options.updateNote || 'Plano atualizado pelo assistente IA'
      };

      try {
        const result = await fetchJson(`${API_BASE}/goals/bulk?replace=${payload.replace ? 'true' : 'false'}`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${token}`
          },
          body: JSON.stringify(payload)
        });
        return Array.isArray(result?.data) ? result.data : null;
      } catch (e) {
      }

      const user = getUser();
      const userId = user.id;
      const sectorTypeMap = {
        FIN: 'financeiro',
        TECH: 'carreira',
        BIZ: 'operacional',
        AGRO: 'operacional',
        LIFE: 'estrategico',
        HEALTH: 'estrategico'
      };
      const created = [];
      for (const goal of payload.goals) {
        const body = {
          user_id: userId,
          title: goal.title,
          description: goal.description,
          type: sectorTypeMap[goal.sector?.toUpperCase?.()] || 'estrategico',
          deadline: null,
          mentor_id: null,
          metrics: []
        };
        try {
          const res = await fetchJson(`${API_BASE}/goals`, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${token}`
            },
            body: JSON.stringify(body)
          });
          if (res?.success && res?.data) {
            const item = res.data;
            created.push({
              title: item.title,
              description: item.description,
              sector: goal.sector,
              progress: goal.progress,
              status: goal.status,
              mentoria_id: goal.mentoria_id,
              mentoria_titulo: goal.mentoria_titulo,
              mentoria_area: goal.mentoria_area,
              created_at: item.created_at,
              updated_at: item.updated_at
            });
          }
        } catch (err) {
        }
      }
      return created.length ? created : null;
    } catch (error) {
      return null;
    }
  }

  function updateProfileHeader(displayName, roleKey, interestLabel, hasApiData) {
    if (elements.profileName) {
      elements.profileName.textContent = displayName;
    }

    if (elements.profileFocus) {
      elements.profileFocus.textContent = interestLabel
        ? `Foco principal: ${interestLabel}`
        : 'Foco principal: definir preferencias';
    }

    if (elements.profileHint) {
      elements.profileHint.textContent = hasApiData
        ? 'Metas sincronizadas com seu progresso recente.'
        : 'Complete preferencias para recomendacoes mais precisas.';
    }

    const tags = [];
    const roleLabel = ROLE_LABELS[roleKey] || 'Usuario';
    tags.push({
      label: roleLabel,
      className: 'bg-primary/10 text-primary'
    });
    if (interestLabel) {
      tags.push({
        label: interestLabel,
        className: 'bg-slate-100 text-slate-600 dark:bg-[#2a2a2a] dark:text-slate-300'
      });
    }
    tags.push({
      label: hasApiData ? 'Sincronizado' : 'Suporte continuo',
      className: 'bg-slate-100 text-slate-600 dark:bg-[#2a2a2a] dark:text-slate-300'
    });

    renderTags(elements.profileTags, tags);
  }

  function updateLastUpdate(timestamp) {
    if (!elements.lastUpdate) return;
    const date = timestamp ? new Date(timestamp) : new Date();
    if (Number.isNaN(date.getTime())) {
      elements.lastUpdate.textContent = 'agora';
      return;
    }
    elements.lastUpdate.textContent = date.toLocaleString('pt-BR', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  }

  async function updatePlan({ forceRebuild = false } = {}) {
    const user = getUser();
    const preferences = getPreferences();
    const roleKey = resolveRole(user);
    const interestKey = resolveInterest(user, preferences);
    const interestLabel = INTEREST_LABELS[interestKey] || '';

    const displayName = getDisplayName(user);
    const mentorships = await fetchActiveMentorships();

    let goals = [];
    let updates = [];
    let lastUpdateAt = null;
    let usedApi = false;

    if (!forceRebuild) {
      const apiGoals = await fetchGoalsFromApi();
      if (Array.isArray(apiGoals) && apiGoals.length) {
        goals = apiGoals.map((goal) => normalizeGoal(goal, interestKey));
        usedApi = true;
        lastUpdateAt = apiGoals[0]?.updated_at || apiGoals[0]?.created_at || null;
      }

      const apiUpdates = await fetchUpdatesFromApi();
      if (Array.isArray(apiUpdates) && apiUpdates.length) {
        updates = apiUpdates.map((update) => ({
          note: update.note,
          progress: clampProgress(update.progress),
          goalTitle: update.title || update.description || 'Meta',
          created_at: update.created_at
        }));
        if (!lastUpdateAt) {
          lastUpdateAt = apiUpdates[0]?.created_at || null;
        }
      }
    }

    if (!goals.length) {
      const suggestedGoals = buildSuggestedGoals(interestKey, roleKey, mentorships);
      const savedGoals = await persistGoals(suggestedGoals, {
        replace: true,
        updateNote: forceRebuild ? 'Metas recalculadas pelo assistente IA' : 'Plano inicial gerado pelo assistente IA'
      });

      if (savedGoals && savedGoals.length) {
        goals = savedGoals.map((goal) => normalizeGoal(goal, interestKey));
        usedApi = true;
        lastUpdateAt = savedGoals[0]?.updated_at || savedGoals[0]?.created_at || null;
      } else {
        goals = suggestedGoals.map((goal) => normalizeGoal(goal, interestKey));
      }
    }

    if (!updates.length) {
      updates = [];
    }

    const goalViews = goals.map((goal) => buildGoalView(goal));
    renderGoals(goalViews);
    updateGoalsAverage(goalViews);
    renderFollowup(updates, getFollowup(roleKey));
    updateProfileHeader(displayName, roleKey, interestLabel, usedApi);

    const fallbackTimestamp = lastUpdateAt || (updates.length ? updates[0].created_at : null);
    updateLastUpdate(fallbackTimestamp);
  }

  document.addEventListener('DOMContentLoaded', () => {
    updatePlan();
    const refreshBtn = document.getElementById('assistant-refresh');
    if (refreshBtn) {
      refreshBtn.addEventListener('click', () => updatePlan({ forceRebuild: true }));
    }
    window.addEventListener('authChange', () => updatePlan());
    window.addEventListener('storage', (event) => {
      if (event.key === 'fin_user' || event.key === 'user_preferences') {
        updatePlan();
      }
    });
  });
})();
