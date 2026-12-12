
class AdminPanel {
    constructor() {
        this.api = finAPI;
        this.auth = authService;
        this.currentUser = null;
        this.currentSection = 'overview';
        this.users = [];
        this.mentors = [];
        this.mentorships = [];
        this.mentees = [];
        this.mentorApplications = [];
        this.filters = {
            users: { search: '', status: '', role: '', page: 1, limit: 10 },
            mentors: { search: '', status: '', area: '', page: 1, limit: 10 },
            mentorships: { search: '', status: '', page: 1, limit: 10 },
            mentorApplications: { status: 'pending', page: 1, limit: 10 }
        };
        this.defaultUsersLimit = this.filters.users.limit;
        this.defaultMentorsLimit = this.filters.mentors.limit;
        this.defaultMentorshipsLimit = this.filters.mentorships.limit;
        this.usersPagination = { total: 0, page: 1, limit: this.defaultUsersLimit, pages: 0 };
        this.mentorsPagination = { total: 0, page: 1, limit: this.defaultMentorsLimit, pages: 0 };
        this.mentorshipsPagination = { total: 0, page: 1, limit: this.defaultMentorshipsLimit, pages: 0 };
        this.mentorApplicationsPagination = { total: 0, page: 1, limit: this.filters.mentorApplications.limit, pages: 0 };
        this.debounceTimer = null;
    }

    async init() {
        try {
            this.showLoading(true);

            // Verificar autenticação
            const token = localStorage.getItem('fin_token');
            if (!token) {
                this.auth.logout();
                return;
            }

            if (!this.auth.isValidToken(token)) {
                this.auth.logout();
                return;
            }

            // Verificar se admin (tentar atualizar do backend primeiro)
            let userData = null;
            try {
                const profile = await this.auth.getProfile();
                if (profile && profile.success && profile.data?.user) {
                    userData = profile.data.user;
                }
            } catch (error) {
                userData = null;
            }

            if (!userData) {
                this.auth.logout();
                return;
            }

            const role = String(userData.role || '').toLowerCase();
            const isAdmin = role === 'admin' || role === 'administrator';
            if (!isAdmin) {
                this.auth.logout();
                return;
            }

            this.currentUser = userData;

            // Configurar interface
            await this.loadAdminData();
            this.setupNavigation();
            this.setupEventListeners();
            await this.loadOverviewData();

            this.showLoading(false);
            this.showContent(true);

        } catch (error) {
            console.error('❌ Erro no painel administrativo:', error);
            this.showError('Erro ao carregar painel administrativo');
            this.showLoading(false);
        }
    }

    async loadAdminData() {
        if (this.currentUser) {
            const userName = `${this.currentUser.firstName || ''} ${this.currentUser.lastName || ''}`.trim() || 'Administrador';
            document.getElementById('user-name').textContent = userName;
            this.updateHeaderAvatar(this.currentUser.avatarUrl, this.currentUser);
        }
    }

    getInitials(user, fallback = 'A') {
        const first = user?.firstName?.[0] || '';
        const last = user?.lastName?.[0] || '';
        const initials = `${first}${last}`.trim().toUpperCase();
        return initials || fallback;
    }

    resolveAvatarUrl(avatarUrl) {
        if (!avatarUrl) return null;
        if (avatarUrl.startsWith('http')) return avatarUrl;
        if (avatarUrl.startsWith('/uploads/')) return `${BACKEND_URL}${avatarUrl}`;
        if (avatarUrl.startsWith('uploads/')) return `${BACKEND_URL}/${avatarUrl}`;
        return `${BACKEND_URL}/uploads/avatars/${avatarUrl}`;
    }

    applyHeaderInitials(avatarElement, initials) {
        avatarElement.innerHTML = `<span class="flex items-center justify-center w-8 h-8 rounded-full bg-primary/20 text-primary font-bold text-sm">${initials}</span>`;
    }

    applyHeaderImage(avatarElement, url) {
        avatarElement.innerHTML = `<img src="${url}" alt="Avatar" class="w-8 h-8 rounded-full object-cover">`;
    }

    updateHeaderAvatar(avatarUrl, user) {
        const avatarElement = document.getElementById('user-avatar');
        if (!avatarElement) return;

        const initials = this.getInitials(user);

        if (avatarUrl) {
            const fullAvatarUrl = this.resolveAvatarUrl(avatarUrl);
            const testImage = new Image();
            testImage.onload = () => {
                this.applyHeaderImage(avatarElement, fullAvatarUrl);
            };
            testImage.onerror = () => {
                this.applyHeaderInitials(avatarElement, initials);
            };
            testImage.src = `${fullAvatarUrl}?t=${Date.now()}`;

            setTimeout(() => {
                if (!testImage.complete) {
                    this.applyHeaderInitials(avatarElement, initials);
                }
            }, 3000);
            return;
        }

        this.applyHeaderInitials(avatarElement, initials);
    }

    async loadOverviewData() {
        try {

            // Buscar dados reais da API
            const stats = await this.api.getAdminStats();
            if (stats.success) {
                this.updateStats(stats.data);
            } else {
                // Fallback para dados mock
                this.updateStats({
                    totalUsers: 0,
                    activeMentors: 0,
                    activeMentorships: 0,
                    completionRate: '0%'
                });
            }

            await this.loadRecentActivity();

        } catch (error) {
            console.error('❌ Erro ao carregar dados:', error);
            this.updateStats({
                totalUsers: 0,
                activeMentors: 0,
                activeMentorships: 0,
                completionRate: '0%'
            });
        }
    }

    updateStats(stats) {
        document.getElementById('total-users').textContent = stats.totalUsers?.toLocaleString() || '0';
        document.getElementById('active-mentors').textContent = stats.activeMentors?.toLocaleString() || '0';
        document.getElementById('active-mentorships').textContent = stats.activeMentorships?.toLocaleString() || '0';
        document.getElementById('completion-rate').textContent = stats.completionRate || '0%';
    }

    async loadRecentActivity() {
        try {

            const activities = await this.api.getRecentActivity();
            const container = document.getElementById('recent-activity');

            if (activities.success && activities.data.length > 0) {
                container.innerHTML = activities.data.map(activity => `
                            <div class="flex items-center justify-between p-3 border border-slate-200 dark:border-slate-600 rounded-lg">
                                <div class="flex items-center">
                                    ${this.renderUserAvatar({
                                        firstName: activity.firstName,
                                        lastName: activity.lastName,
                                        avatarUrl: activity.avatarUrl
                                    })}
                                    <div class="ml-3">
                                        <p class="font-medium text-text-main dark:text-white">${activity.description}</p>
                                        <p class="text-sm text-slate-600 dark:text-slate-300">${this.formatTime(activity.timestamp)}</p>
                                    </div>
                                </div>
                                <span class="px-2 py-1 ${this.getActivityBadgeClass(activity.type)} text-xs rounded-full">
                                    ${this.getActivityTypeText(activity.type)}
                                </span>
                            </div>
                        `).join('');
            } else {
                container.innerHTML = `
                            <div class="text-center py-8 text-slate-500">
                                <span class="material-symbols-outlined text-4xl mb-2">info</span>
                                <p>Nenhuma atividade recente</p>
                            </div>
                        `;
            }

        } catch (error) {
            console.error('❌ Erro ao carregar atividades:', error);
        }
    }

    formatTime(timestamp) {
        const now = new Date();
        const activityTime = new Date(timestamp);
        const diffMs = now - activityTime;
        const diffMins = Math.floor(diffMs / 60000);
        const diffHours = Math.floor(diffMs / 3600000);
        const diffDays = Math.floor(diffMs / 86400000);

        if (diffMins < 1) return 'Agora mesmo';
        if (diffMins < 60) return `Há ${diffMins} min`;
        if (diffHours < 24) return `Há ${diffHours} h`;
        if (diffDays < 7) return `Há ${diffDays} dia${diffDays > 1 ? 's' : ''}`;
        return activityTime.toLocaleDateString('pt-BR');
    }

    getActivityBadgeClass(type) {
        const classes = {
            'user_registered': 'bg-green-100 dark:bg-green-900/30 text-green-800 dark:text-green-300',
            'mentor_promoted': 'bg-blue-100 dark:bg-blue-900/30 text-blue-800 dark:text-blue-300',
            'mentorship_created': 'bg-purple-100 dark:bg-purple-900/30 text-purple-800 dark:text-purple-300',
            'mentorship_completed': 'bg-orange-100 dark:bg-orange-900/30 text-orange-800 dark:text-orange-300'
        };
        return classes[type] || 'bg-gray-100 dark:bg-gray-900/30 text-gray-800 dark:text-gray-300';
    }

    getActivityTypeText(type) {
        const texts = {
            'user_registered': 'Novo',
            'mentor_promoted': 'Promoção',
            'mentorship_created': 'Nova',
            'mentorship_completed': 'Concluída'
        };
        return texts[type] || 'Info';
    }

    async loadUsers() {
        try {

            const usersData = await this.api.getUsers(this.filters.users);
            if (usersData.success) {
                let users = usersData.data.users || usersData.data;
                // Filtro por plano (client-side)
                const planFilterEl = document.getElementById('user-plan-filter');
                const selectedPlan = planFilterEl ? planFilterEl.value : '';
                if (selectedPlan) {
                    users = users.filter(u => this.getEffectivePlanForUser(u).plan === selectedPlan);
                }
                this.users = users;
                this.usersPagination = usersData.data.pagination || {
                    total: users.length,
                    page: this.filters.users.page,
                    limit: this.filters.users.limit,
                    pages: 1
                };
                this.renderUsersTable();
                this.updateUsersPagination(this.usersPagination);
            } else {
                this.showToast('Erro ao carregar usuários', 'error');
            }

        } catch (error) {
            console.error('❌ Erro ao carregar usuários:', error);
            this.showToast('Erro ao carregar usuários', 'error');
        }
    }

    renderUsersTable() {
        const tbody = document.getElementById('users-table-body');

        if (!this.users || this.users.length === 0) {
            tbody.innerHTML = `
                        <tr>
                            <td colspan="7" class="py-8 text-center text-slate-500">
                                <span class="material-symbols-outlined text-4xl mb-2">search_off</span>
                                <p>Nenhum usuário encontrado</p>
                            </td>
                        </tr>
                    `;
            return;
        }

        tbody.innerHTML = this.users.map(user => {
                const planInfo = this.getEffectivePlanForUser(user);
                const planBadge = `<span class="px-2 py-1 ${this.getPlanBadgeClass(planInfo.plan)} text-xs rounded-full">${planInfo.planLabel}${planInfo.nextBilling ? ` • ${planInfo.nextBilling}` : ''}</span>`;
                return `
                    <tr class="border-b border-slate-200 dark:border-slate-600">
                        <td class="py-4 px-4 cell-stack" data-label="Usuário">
                            <div class="flex items-center">
                                ${this.renderUserAvatar(user)}
                                <div class="ml-3">
                                    <p class="font-medium text-text-main dark:text-white">${user.firstName} ${user.lastName}</p>
                                </div>
                            </div>
                        </td>
                        <td class="py-4 px-4 text-text-main dark:text-white" data-label="E-mail">${user.email}</td>
                        <td class="py-4 px-4" data-label="Tipo">
                            <span class="px-2 py-1 ${this.getRoleBadgeClass(user.role)} text-xs rounded-full">
                                ${this.getRoleText(user.role)}
                            </span>
                        </td>
                        <td class="py-4 px-4" data-label="Plano">
                            ${planBadge}
                        </td>
                        <td class="py-4 px-4" data-label="Status">
                            <span class="px-2 py-1 ${this.getStatusBadgeClass(user.status)} text-xs rounded-full">
                                ${this.getStatusText(user.status)}
                            </span>
                        </td>
                        <td class="py-4 px-4 text-text-main dark:text-white" data-label="Data Registo">
                            ${user.createdAt ? new Date(user.createdAt).toLocaleDateString('pt-BR') : 'N/A'}
                        </td>
                        <td class="py-4 px-4 cell-actions" data-label="Ações">
                            <div class="flex space-x-2">
                                <button onclick="adminPanel.openPlanManager('${user.email}', '${planInfo.plan}')" class="p-1 text-orange-600 hover:text-orange-800 transition-colors" title="Gerir Plano">
                                    <span class="material-symbols-outlined text-sm">workspace_premium</span>
                                </button>
                                <button onclick="adminPanel.editUser('${user.id}')" class="p-1 text-blue-600 hover:text-blue-800 transition-colors" title="Editar">
                                    <span class="material-symbols-outlined text-sm">edit</span>
                                </button>
                                ${user.role !== 'mentor' ? `
                                <button onclick="adminPanel.promoteToMentor('${user.id}')" class="p-1 text-green-600 hover:text-green-800 transition-colors" title="Promover a Mentor">
                                    <span class="material-symbols-outlined text-sm">school</span>
                                </button>
                                ` : ''}
                                <button onclick="adminPanel.toggleUserStatus('${user.id}', '${user.status}')" class="p-1 ${user.status === 'active' ? 'text-red-600 hover:text-red-800' : 'text-green-600 hover:text-green-800'} transition-colors" title="${user.status === 'active' ? 'Suspender' : 'Ativar'}">
                                    <span class="material-symbols-outlined text-sm">${user.status === 'active' ? 'block' : 'check'}</span>
                                </button>
                            </div>
                        </td>
                    </tr>
                `;
            }).join('');
    }

    renderUserAvatar(user) {
        const initials = this.getInitials(user, 'U');
        const avatarUrl = this.resolveAvatarUrl(user.avatarUrl || user.avatar_url);
        if (!avatarUrl) {
            return `<div class="w-8 h-8 rounded-full bg-primary/20 flex items-center justify-center text-primary font-bold text-sm">${initials}</div>`;
        }

        return `
            <div class="w-8 h-8 rounded-full bg-primary/20 flex items-center justify-center text-primary font-bold text-sm overflow-hidden">
                <img src="${avatarUrl}" alt="Avatar" class="w-8 h-8 object-cover rounded-full" loading="lazy"
                     onerror="this.style.display='none'; this.nextElementSibling.style.display='flex';">
                <span class="hidden w-8 h-8 items-center justify-center">${initials}</span>
            </div>
        `;
    }

    getRoleBadgeClass(role) {
        const classes = {
            'mentee': 'bg-blue-100 dark:bg-blue-900/30 text-blue-800 dark:text-blue-300',
            'mentor': 'bg-green-100 dark:bg-green-900/30 text-green-800 dark:text-green-300',
            'admin': 'bg-purple-100 dark:bg-purple-900/30 text-purple-800 dark:text-purple-300'
        };
        return classes[role] || 'bg-gray-100 dark:bg-gray-900/30 text-gray-800 dark:text-gray-300';
    }

    getRoleText(role) {
        const texts = {
            'mentee': 'Mentorado',
            'mentor': 'Mentor',
            'admin': 'Admin'
        };
        return texts[role] || role;
    }

    getStatusBadgeClass(status) {
        const classes = {
            'active': 'bg-green-100 dark:bg-green-900/30 text-green-800 dark:text-green-300',
            'inactive': 'bg-yellow-100 dark:bg-yellow-900/30 text-yellow-800 dark:text-yellow-300',
            'suspended': 'bg-red-100 dark:bg-red-900/30 text-red-800 dark:text-red-300'
        };
        return classes[status] || 'bg-gray-100 dark:bg-gray-900/30 text-gray-800 dark:text-gray-300';
    }

    getStatusText(status) {
        const texts = {
            'active': 'Ativo',
            'inactive': 'Inativo',
            'suspended': 'Suspenso'
        };
        return texts[status] || status;
    }

    // ===== Planos: helpers =====
    getPlanBadgeClass(plan) {
        const classes = {
            'basic': 'bg-slate-100 dark:bg-slate-800 text-slate-800 dark:text-slate-200',
            'pro': 'bg-purple-100 dark:bg-purple-900/30 text-purple-800 dark:text-purple-300',
            'premium': 'bg-yellow-100 dark:bg-yellow-900/30 text-yellow-800 dark:text-yellow-300'
        };
        return classes[plan] || 'bg-gray-100 dark:bg-gray-900/30 text-gray-800 dark:text-gray-300';
    }

    getEffectivePlanForUser(user) {
        const email = user?.email || '';
        let plan = 'basic';
        try {
            const overrides = JSON.parse(localStorage.getItem('fin_plan_overrides') || '{}');
            const purchases = JSON.parse(localStorage.getItem('fin_plan_purchases') || '{}');
            plan = overrides[email] || purchases[email] || user.plan || 'basic';
        } catch (e) {}
        let nextBilling = '';
        try {
            const meta = JSON.parse(localStorage.getItem('fin_plan_purchase_meta') || '{}')[email];
            if (meta?.nextBilling && plan !== 'basic') {
                nextBilling = new Date(meta.nextBilling).toLocaleDateString('pt-BR');
            }
        } catch (e) {}
        const labelMap = { basic: 'BÁSICO', pro: 'PRO', premium: 'PREMIUM' };
        return { plan, planLabel: labelMap[plan] || plan.toUpperCase(), nextBilling };
    }

    openPlanManager(email, currentPlan = 'basic') {
        const html = `
          <div id="plan-manager" class="fixed inset-0 bg-black/50 flex items-center justify-center z-[9999]">
            <div class="bg-white dark:bg-[#333333] rounded-xl p-6 w-full max-w-md mx-4 max-h-[80vh] overflow-y-auto">
              <div class="flex items-center justify-between mb-3">
                <h3 class="text-lg font-bold text-text-main dark:text-white">Gerir Plano do Usuário</h3>
                <button class="text-slate-500 hover:text-slate-700" aria-label="Fechar">
                  <span class="material-symbols-outlined">close</span>
                </button>
              </div>
              <div class="space-y-3">
                <label class="text-sm">E-mail do usuário</label>
                <input id="mgr-email" type="email" class="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-[#444444]" value="${email}" placeholder="usuario@dominio.com">
                <label class="text-sm mt-2">Plano</label>
                <select id="mgr-plan" class="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-[#444444]">
                  <option value="basic">BÁSICO (grátis)</option>
                  <option value="pro">PRO</option>
                  <option value="premium">PREMIUM</option>
                </select>
                <p class="text-xs text-slate-500 dark:text-slate-400">Ao definir PRO/PREMIUM, o acesso é liberado imediatamente (override local). Escolha BÁSICO para remover a liberação.</p>
              </div>
              <div class="flex gap-3 mt-5">
                <button id="mgr-cancel" class="flex-1 px-4 py-2 border border-slate-300 dark:border-slate-600 rounded-lg">Cancelar</button>
                <button id="mgr-confirm" class="flex-1 px-4 py-2 bg-primary text-white rounded-lg hover:bg-orange-600">Aplicar</button>
              </div>
            </div>
          </div>
        `;
        document.body.insertAdjacentHTML('beforeend', html);
        const prevOverflow = document.body.style.overflow;
        document.body.style.overflow = 'hidden';
        const modal = document.getElementById('plan-manager');
        const close = ()=> { if(modal) modal.remove(); document.body.style.overflow = prevOverflow || ''; };
        const planSel = modal.querySelector('#mgr-plan');
        planSel.value = currentPlan || 'basic';
        modal.querySelector('button[aria-label="Fechar"]').addEventListener('click', close);
        modal.addEventListener('click', (e)=>{ if(e.target===modal) close(); });
        modal.querySelector('#mgr-cancel').addEventListener('click', close);
        modal.querySelector('#mgr-confirm').addEventListener('click', ()=>{
            const em = String(modal.querySelector('#mgr-email').value || '').trim().toLowerCase();
            const pl = planSel.value;
            if(!em){ this.showToast('Informe o e-mail', 'error'); return; }
            try{
                const overrides = JSON.parse(localStorage.getItem('fin_plan_overrides') || '{}');
                const purchases = JSON.parse(localStorage.getItem('fin_plan_purchases') || '{}');
                const meta = JSON.parse(localStorage.getItem('fin_plan_purchase_meta') || '{}');
                if(pl === 'basic'){
                    delete overrides[em];
                    delete purchases[em];
                    delete meta[em];
                } else {
                    overrides[em] = pl;
                }
                localStorage.setItem('fin_plan_overrides', JSON.stringify(overrides));
                localStorage.setItem('fin_plan_purchases', JSON.stringify(purchases));
                localStorage.setItem('fin_plan_purchase_meta', JSON.stringify(meta));
                this.addAuditRecord('plan_change', { targetEmail: em, newPlan: pl });
                this.showToast(`Plano ${pl.toUpperCase()} aplicado para ${em}`, 'success');
                this.loadUsers();
            }catch(e){
                this.showToast('Erro ao aplicar plano', 'error');
            }
            close();
        });
    }

    addAuditRecord(action, detail) {
        try {
            const who = (this.currentUser && this.currentUser.email) || 'admin@local';
            const record = { ts: new Date().toISOString(), action, who, ...detail };
            const key = 'fin_admin_audit';
            const arr = JSON.parse(localStorage.getItem(key) || '[]');
            arr.unshift(record);
            localStorage.setItem(key, JSON.stringify(arr.slice(0, 200)));
            // Atualizar Atividade Recente, se carregada
            const container = document.getElementById('recent-activity');
            if (container) {
                const div = document.createElement('div');
                div.className = 'flex items-center justify-between p-3 border border-slate-200 dark:border-slate-600 rounded-lg';
                div.innerHTML = `
                    <div class="flex items-center">
                        ${this.renderUserAvatar({ firstName: 'Admin', lastName: '', avatarUrl: this.currentUser?.avatarUrl })}
                        <div class="ml-3">
                            <p class="text-sm text-text-main dark:text-white">
                              Plano atualizado para <strong>${detail.newPlan?.toUpperCase()}</strong> de <strong>${detail.targetEmail}</strong>
                            </p>
                            <p class="text-xs text-slate-500">${new Date(record.ts).toLocaleString('pt-BR')}</p>
                        </div>
                    </div>
                    <span class="material-symbols-outlined text-sm text-primary">workspace_premium</span>
                `;
                container.prepend(div);
            }
        } catch (e) {}
    }

    async promoteToMentor(userId) {
        if (!confirm('Tem certeza que deseja promover este usuário a mentor?')) return;

        try {
            const result = await this.api.promoteToMentor(userId);
            if (result.success) {
                this.showToast('Usuário promovido a mentor com sucesso!', 'success');
                await this.loadUsers();
                await this.loadOverviewData();
            } else {
                this.showToast(result.message || 'Erro ao promover usuário', 'error');
            }
        } catch (error) {
            this.showToast('Erro ao promover usuário', 'error');
        }
    }

    async toggleUserStatus(userId, currentStatus) {
        const newStatus = currentStatus === 'active' ? 'suspended' : 'active';
        const action = newStatus === 'active' ? 'ativar' : 'suspender';

        if (!confirm(`Tem certeza que deseja ${action} este usuário?`)) return;

        try {
            const result = await this.api.toggleUserStatus(userId, newStatus);
            if (result.success) {
                this.showToast(`Usuário ${action === 'ativar' ? 'ativado' : 'suspenso'} com sucesso!`, 'success');
                await this.loadUsers();
            } else {
                this.showToast(result.message || `Erro ao ${action} usuário`, 'error');
            }
        } catch (error) {
            this.showToast(`Erro ao ${action} usuário`, 'error');
        }
    }

    async editUser(userId) {
        try {
            const result = await this.api.getUser(userId);
            if (result.success) {
                const user = result.data.user || result.data;
                this.openUserModal(user);
            } else {
                this.showToast('Erro ao carregar usuário', 'error');
            }
        } catch (error) {
            this.showToast('Erro ao carregar usuário', 'error');
        }
    }

    openUserModal(user = null) {
        const modal = document.getElementById('user-modal');
        const title = document.getElementById('user-modal-title');
        const form = document.getElementById('user-form');
        const passwordFields = document.getElementById('password-fields');
        this.clearUserFormErrors();

        if (user) {
            title.textContent = 'Editar Usuário';
            document.getElementById('user-id').value = user.id;
            document.getElementById('user-firstName').value = user.firstName || '';
            document.getElementById('user-lastName').value = user.lastName || '';
            document.getElementById('user-email').value = user.email || '';
            document.getElementById('user-role').value = user.role || 'mentee';
            document.getElementById('user-status').value = user.status || 'active';
            document.getElementById('user-password').value = '';
            passwordFields.style.display = 'none';
            document.getElementById('user-password').required = false;
        } else {
            title.textContent = 'Novo Usuário';
            form.reset();
            document.getElementById('user-id').value = '';
            document.getElementById('user-status').value = 'active';
            passwordFields.style.display = 'block';
            document.getElementById('user-password').required = true;
        }

        this.updateUserSaveState();
        modal.classList.remove('hidden');
    }

    setMentorshipModalMode(mode = 'edit') {
        const form = document.getElementById('mentorship-form');
        const saveBtn = document.getElementById('mentorship-save-btn');
        if (!form) return;

        const isViewMode = mode === 'view';
        form.dataset.mode = mode;
        if (saveBtn) saveBtn.classList.toggle('hidden', isViewMode);

        const fields = form.querySelectorAll('input, select, textarea');
        fields.forEach(field => {
            if (field.id === 'mentorship-createdAt') {
                field.readOnly = true;
                field.disabled = false;
                return;
            }

            if (field.type === 'checkbox' || field.tagName === 'SELECT') {
                field.disabled = isViewMode;
                return;
            }

            field.readOnly = isViewMode;
        });
    }

    closeUserModal() {
        document.getElementById('user-modal').classList.add('hidden');
        this.clearUserFormErrors();
        this.updateUserSaveState();
    }

    async handleUserSubmit(event) {
        event.preventDefault();

        if (!this.validateUserForm()) {
            this.showUserFormError('Corrija os campos destacados para continuar.');
            this.showToast('Corrija os campos destacados para continuar.', 'error');
            return;
        }

        const formData = {
            firstName: document.getElementById('user-firstName').value,
            lastName: document.getElementById('user-lastName').value,
            email: document.getElementById('user-email').value,
            role: document.getElementById('user-role').value,
            status: document.getElementById('user-status').value
        };

        const userId = document.getElementById('user-id').value;
        const password = document.getElementById('user-password').value;

        if (password) {
            formData.password = password;
        }

        try {
            let result;
            if (userId) {
                result = await this.api.updateUser(userId, formData);
            } else {
                result = await this.api.register(formData);
            }

            if (result.success) {
                this.showToast(`Usuário ${userId ? 'atualizado' : 'criado'} com sucesso!`, 'success');
                this.closeUserModal();
                await this.loadUsers();
                await this.loadOverviewData();
            } else {
                this.showUserFormError(result.message || `Erro ao ${userId ? 'atualizar' : 'criar'} usuario`);
                this.showToast(result.message || `Erro ao ${userId ? 'atualizar' : 'criar'} usuário`, 'error');
            }
        } catch (error) {
            this.showUserFormError(`Erro ao ${userId ? 'atualizar' : 'criar'} usuario`);
            this.showToast(`Erro ao ${userId ? 'atualizar' : 'criar'} usuário`, 'error');
        }
    }
    updateUsersPagination(pagination) {
        const countElement = document.getElementById('users-count');
        const totalElement = document.getElementById('users-total');
        const paginationElement = document.getElementById('users-pagination');
        const total = Number.parseInt(pagination?.total, 10) || this.users.length;
        const showing = Math.min(this.users.length, total);
        const remaining = Math.max(total - showing, 0);
        const hasMore = remaining > 0;
        const isExpanded = Number(this.filters.users.limit) > this.defaultUsersLimit;
        const nextBatch = Math.min(this.defaultUsersLimit, remaining);

        if (countElement && totalElement) {
            countElement.textContent = showing;
            totalElement.textContent = total;
        }

        if (!paginationElement) return;

        const buttons = [];

        if (hasMore) {
            buttons.push(`
                <button type="button" onclick="adminPanel.loadMoreUsers()"
                    class="px-3 py-1.5 text-sm border border-slate-300 dark:border-slate-600 rounded-lg text-text-main dark:text-white hover:bg-slate-100 dark:hover:bg-[#444444] transition-colors">
                    Ver mais ${nextBatch > 0 ? `(${nextBatch})` : ''}
                </button>
            `);
            buttons.push(`
                <button type="button" onclick="adminPanel.showAllUsers()"
                    class="px-3 py-1.5 text-sm border border-primary text-primary rounded-lg hover:bg-primary/10 transition-colors">
                    Ver todos
                </button>
            `);
        }

        if (isExpanded && total > this.defaultUsersLimit) {
            buttons.push(`
                <button type="button" onclick="adminPanel.showLessUsers()"
                    class="px-3 py-1.5 text-sm border border-slate-300 dark:border-slate-600 rounded-lg text-text-main dark:text-white hover:bg-slate-100 dark:hover:bg-[#444444] transition-colors">
                    Mostrar 10
                </button>
            `);
        }

        paginationElement.innerHTML = buttons.join('');
    }

    async loadMoreUsers() {
        const total = Number.parseInt(this.usersPagination?.total, 10) || this.users.length;
        const currentLimit = Number.parseInt(this.filters.users.limit, 10) || this.defaultUsersLimit;
        const nextLimit = Math.min(currentLimit + this.defaultUsersLimit, total);

        if (nextLimit <= currentLimit) return;

        this.filters.users.page = 1;
        this.filters.users.limit = nextLimit;
        await this.loadUsers();
    }

    async showAllUsers() {
        const total = Number.parseInt(this.usersPagination?.total, 10) || this.users.length;
        const currentLimit = Number.parseInt(this.filters.users.limit, 10) || this.defaultUsersLimit;

        if (total <= currentLimit) return;

        this.filters.users.page = 1;
        this.filters.users.limit = total;
        await this.loadUsers();
    }

    async showLessUsers() {
        const currentLimit = Number.parseInt(this.filters.users.limit, 10) || this.defaultUsersLimit;

        if (currentLimit <= this.defaultUsersLimit) return;

        this.filters.users.page = 1;
        this.filters.users.limit = this.defaultUsersLimit;
        await this.loadUsers();
    }

    async loadMentores() {
        try {

            const mentorsData = await this.api.getMentors(this.filters.mentors);
            if (mentorsData.success) {
                const mentors = mentorsData.data.mentors || mentorsData.data;
                this.mentors = this.applyMentorFilters(mentors);
                this.mentorsPagination = mentorsData.data.pagination || {
                    total: this.mentors.length,
                    page: this.filters.mentors.page,
                    limit: this.filters.mentors.limit,
                    pages: 1
                };
                this.renderMentoresTable();
                this.updateMentorsPagination(this.mentorsPagination);
            } else {
                this.showToast('Erro ao carregar mentores', 'error');
            }

        } catch (error) {
            console.error('❌ Erro ao carregar mentores:', error);
            this.showToast('Erro ao carregar mentores', 'error');
        }
    }

    renderMentoresTable() {
        const tbody = document.getElementById('mentores-table-body');

        if (!this.mentors || this.mentors.length === 0) {
            tbody.innerHTML = `
                        <tr>
                            <td colspan="8" class="py-8 text-center text-slate-500">
                                <span class="material-symbols-outlined text-4xl mb-2">search_off</span>
                                <p>Nenhum mentor encontrado</p>
                            </td>
                        </tr>
                    `;
            return;
        }

        tbody.innerHTML = this.mentors.map(mentor => `
                    <tr class="border-b border-slate-200 dark:border-slate-600">
                        <td class="py-4 px-4 cell-stack" data-label="Mentor">
                            <div class="flex items-center">
                                ${this.renderUserAvatar(mentor)}
                                <div class="ml-3">
                                    <p class="font-medium text-text-main dark:text-white">${mentor.firstName} ${mentor.lastName}</p>
                                    <p class="text-sm text-slate-600 dark:text-slate-300">${mentor.email}</p>
                                </div>
                            </div>
                        </td>
                        <td class="py-4 px-4 text-text-main dark:text-white" data-label="Especialização">${mentor.specialization || 'Não definida'}</td>
                        <td class="py-4 px-4" data-label="Área">
                            <span class="px-2 py-1 ${this.getAreaBadgeClass(mentor.area)} text-xs rounded-full">
                                ${this.getAreaText(mentor.area)}
                            </span>
                        </td>
                        <td class="py-4 px-4 text-text-main dark:text-white" data-label="Experiência">${mentor.experienceYears || 0} anos</td>
                        <td class="py-4 px-4 text-text-main dark:text-white" data-label="Avaliação">
                            <div class="flex items-center">
                                <span class="material-symbols-outlined text-yellow-500 text-sm mr-1">star</span>
                                ${mentor.rating || '0.0'}
                            </div>
                        </td>
                        <td class="py-4 px-4 text-text-main dark:text-white" data-label="Mentorias">
                            ${mentor.mentorshipCount ?? 0}
                        </td>
                        <td class="py-4 px-4" data-label="Status">
                            <span class="px-2 py-1 ${mentor.isVerified ? 'bg-green-100 dark:bg-green-900/30 text-green-800 dark:text-green-300' : 'bg-yellow-100 dark:bg-yellow-900/30 text-yellow-800 dark:text-yellow-300'} text-xs rounded-full">
                                ${mentor.isVerified ? 'Verificado' : 'Pendente'}
                            </span>
                        </td>
                        <td class="py-4 px-4 cell-actions" data-label="Ações">
                            <div class="flex space-x-2">
                                <button onclick="adminPanel.editMentor('${mentor.id}')" class="p-1 text-blue-600 hover:text-blue-800 transition-colors" title="Editar">
                                    <span class="material-symbols-outlined text-sm">edit</span>
                                </button>
                                <button onclick="adminPanel.toggleMentorVerification('${mentor.id}', ${mentor.isVerified})" class="p-1 ${mentor.isVerified ? 'text-yellow-600 hover:text-yellow-800' : 'text-green-600 hover:text-green-800'} transition-colors" title="${mentor.isVerified ? 'Desverificar' : 'Verificar'}">
                                    <span class="material-symbols-outlined text-sm">${mentor.isVerified ? 'verified' : 'check'}</span>
                                </button>
                                <button onclick="adminPanel.viewMentorProfile('${mentor.id}')" class="p-1 text-purple-600 hover:text-purple-800 transition-colors" title="Ver Perfil">
                                    <span class="material-symbols-outlined text-sm">visibility</span>
                                </button>
                                <button onclick="adminPanel.deleteMentor('${mentor.id}')" class="p-1 text-red-600 hover:text-red-800 transition-colors" title="Excluir">
                                    <span class="material-symbols-outlined text-sm">delete</span>
                                </button>
                            </div>
                        </td>
                    </tr>
                `).join('');
    }

    updateMentorsPagination(pagination) {
        const countElement = document.getElementById('mentors-count');
        const totalElement = document.getElementById('mentors-total');
        const paginationElement = document.getElementById('mentors-pagination');
        const total = Number.parseInt(pagination?.total, 10) || this.mentors.length;
        const showing = Math.min(this.mentors.length, total);
        const remaining = Math.max(total - showing, 0);
        const hasMore = remaining > 0;
        const isExpanded = Number(this.filters.mentors.limit) > this.defaultMentorsLimit;
        const nextBatch = Math.min(this.defaultMentorsLimit, remaining);

        if (countElement && totalElement) {
            countElement.textContent = showing;
            totalElement.textContent = total;
        }

        if (!paginationElement) return;

        const buttons = [];

        if (hasMore) {
            buttons.push(`
                <button type="button" onclick="adminPanel.loadMoreMentors()"
                    class="px-3 py-1.5 text-sm border border-slate-300 dark:border-slate-600 rounded-lg text-text-main dark:text-white hover:bg-slate-100 dark:hover:bg-[#444444] transition-colors">
                    Ver mais ${nextBatch > 0 ? `(${nextBatch})` : ''}
                </button>
            `);
            buttons.push(`
                <button type="button" onclick="adminPanel.showAllMentors()"
                    class="px-3 py-1.5 text-sm border border-primary text-primary rounded-lg hover:bg-primary/10 transition-colors">
                    Ver todos
                </button>
            `);
        }

        if (isExpanded && total > this.defaultMentorsLimit) {
            buttons.push(`
                <button type="button" onclick="adminPanel.showLessMentors()"
                    class="px-3 py-1.5 text-sm border border-slate-300 dark:border-slate-600 rounded-lg text-text-main dark:text-white hover:bg-slate-100 dark:hover:bg-[#444444] transition-colors">
                    Mostrar 10
                </button>
            `);
        }

        paginationElement.innerHTML = buttons.join('');
    }

    async loadMoreMentors() {
        const total = Number.parseInt(this.mentorsPagination?.total, 10) || this.mentors.length;
        const currentLimit = Number.parseInt(this.filters.mentors.limit, 10) || this.defaultMentorsLimit;
        const nextLimit = Math.min(currentLimit + this.defaultMentorsLimit, total);

        if (nextLimit <= currentLimit) return;

        this.filters.mentors.page = 1;
        this.filters.mentors.limit = nextLimit;
        await this.loadMentores();
    }

    async showAllMentors() {
        const total = Number.parseInt(this.mentorsPagination?.total, 10) || this.mentors.length;
        const currentLimit = Number.parseInt(this.filters.mentors.limit, 10) || this.defaultMentorsLimit;

        if (total <= currentLimit) return;

        this.filters.mentors.page = 1;
        this.filters.mentors.limit = total;
        await this.loadMentores();
    }

    async showLessMentors() {
        const currentLimit = Number.parseInt(this.filters.mentors.limit, 10) || this.defaultMentorsLimit;

        if (currentLimit <= this.defaultMentorsLimit) return;

        this.filters.mentors.page = 1;
        this.filters.mentors.limit = this.defaultMentorsLimit;
        await this.loadMentores();
    }

    applyMentorFilters(mentors = []) {
        let filtered = [...mentors];
        const search = (this.filters.mentors.search || '').toLowerCase().trim();
        const status = this.filters.mentors.status || '';
        const area = this.filters.mentors.area || '';

        if (search) {
            filtered = filtered.filter(mentor => {
                const firstName = (mentor.firstName || '').toLowerCase();
                const lastName = (mentor.lastName || '').toLowerCase();
                const email = (mentor.email || '').toLowerCase();
                const specialization = (mentor.specialization || '').toLowerCase();
                const mentorArea = (mentor.area || '').toLowerCase();
                return (
                    firstName.includes(search) ||
                    lastName.includes(search) ||
                    email.includes(search) ||
                    specialization.includes(search) ||
                    mentorArea.includes(search)
                );
            });
        }

        if (status) {
            filtered = filtered.filter(mentor => mentor.status === status);
        }

        if (area) {
            filtered = filtered.filter(mentor => mentor.area === area);
        }

        return filtered;
    }

    getAreaBadgeClass(area) {
        const classes = {
            'FIN': 'bg-orange-100 dark:bg-orange-900/30 text-orange-800 dark:text-orange-300',
            'TECH': 'bg-blue-100 dark:bg-blue-900/30 text-blue-800 dark:text-blue-300',
            'BIZ': 'bg-green-100 dark:bg-green-900/30 text-green-800 dark:text-green-300',
            'AGRO': 'bg-yellow-100 dark:bg-yellow-900/30 text-yellow-800 dark:text-yellow-300',
            'LIFE': 'bg-purple-100 dark:bg-purple-900/30 text-purple-800 dark:text-purple-300',
            'HEALTH': 'bg-red-100 dark:bg-red-900/30 text-red-800 dark:text-red-300'
        };
        return classes[area] || 'bg-gray-100 dark:bg-gray-900/30 text-gray-800 dark:text-gray-300';
    }

    getAreaText(area) {
        const texts = {
            'FIN': 'Finanças',
            'TECH': 'Tecnologia',
            'BIZ': 'Negócios',
            'AGRO': 'Agronegócio',
            'LIFE': 'Desenvolvimento Pessoal',
            'HEALTH': 'Saúde & Bem-estar'
        };
        return texts[area] || area;
    }

    setMentorFieldError(fieldId, message) {
        const field = document.getElementById(fieldId);
        if (!field) return;

        field.classList.add('border-red-500', 'focus:ring-red-200', 'dark:border-red-500');

        const errorId = `${fieldId}-error`;
        let error = document.getElementById(errorId);
        if (!error) {
            error = document.createElement('p');
            error.id = errorId;
            error.className = 'text-xs text-red-500 mt-1';
            field.insertAdjacentElement('afterend', error);
        }
        error.textContent = message;
    }

    clearMentorFieldError(fieldId) {
        const field = document.getElementById(fieldId);
        if (field) {
            field.classList.remove('border-red-500', 'focus:ring-red-200', 'dark:border-red-500');
        }
        const error = document.getElementById(`${fieldId}-error`);
        if (error) error.remove();
    }

    clearMentorFormErrors() {
        const formError = document.getElementById('mentor-form-error');
        if (formError) {
            formError.textContent = '';
            formError.classList.add('hidden');
        }

        const fields = [
            'mentor-firstName',
            'mentor-lastName',
            'mentor-email',
            'mentor-specialization',
            'mentor-area',
            'mentor-experienceYears',
            'mentor-hourlyRate',
            'mentor-rating'
        ];
        fields.forEach((fieldId) => this.clearMentorFieldError(fieldId));
    }

    showMentorFormError(message) {
        const formError = document.getElementById('mentor-form-error');
        if (!formError) return;
        formError.textContent = message;
        formError.classList.remove('hidden');
    }

    setFormButtonDisabled(button, disabled) {
        if (!button) return;
        button.disabled = disabled;
        button.classList.toggle('opacity-50', disabled);
        button.classList.toggle('cursor-not-allowed', disabled);
    }

    isMentorFormValid() {
        const firstName = document.getElementById('mentor-firstName')?.value.trim() || '';
        const lastName = document.getElementById('mentor-lastName')?.value.trim() || '';
        const email = document.getElementById('mentor-email')?.value.trim() || '';
        const specialization = document.getElementById('mentor-specialization')?.value.trim() || '';
        const area = document.getElementById('mentor-area')?.value || '';
        const experienceYearsValue = document.getElementById('mentor-experienceYears')?.value || '';
        const hourlyRateValue = document.getElementById('mentor-hourlyRate')?.value || '';
        const ratingValue = document.getElementById('mentor-rating')?.value || '';

        if (!firstName || !lastName || !email || !specialization || !area) return false;
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return false;

        const experienceYears = parseInt(experienceYearsValue, 10);
        if (experienceYearsValue === '' || Number.isNaN(experienceYears) || experienceYears < 0 || experienceYears > 50) return false;

        const hourlyRate = parseFloat(hourlyRateValue);
        if (hourlyRateValue === '' || Number.isNaN(hourlyRate) || hourlyRate < 0) return false;

        const rating = parseFloat(ratingValue);
        if (ratingValue === '' || Number.isNaN(rating) || rating < 0 || rating > 5) return false;

        return true;
    }

    updateMentorSaveState() {
        const saveBtn = document.getElementById('mentor-save-btn');
        if (!saveBtn) return;
        const isValid = this.isMentorFormValid();
        this.setFormButtonDisabled(saveBtn, !isValid);
    }

    setMentorshipFieldError(fieldId, message) {
        const field = document.getElementById(fieldId);
        if (!field) return;

        field.classList.add('border-red-500', 'focus:ring-red-200', 'dark:border-red-500');

        const errorId = `${fieldId}-error`;
        let error = document.getElementById(errorId);
        if (!error) {
            error = document.createElement('p');
            error.id = errorId;
            error.className = 'text-xs text-red-500 mt-1';
            field.insertAdjacentElement('afterend', error);
        }
        error.textContent = message;
    }

    clearMentorshipFieldError(fieldId) {
        const field = document.getElementById(fieldId);
        if (field) {
            field.classList.remove('border-red-500', 'focus:ring-red-200', 'dark:border-red-500');
        }
        const error = document.getElementById(`${fieldId}-error`);
        if (error) error.remove();
    }

    clearMentorshipFormErrors() {
        const formError = document.getElementById('mentorship-form-error');
        if (formError) {
            formError.textContent = '';
            formError.classList.add('hidden');
        }

        const fields = [
            'mentorship-title',
            'mentorship-mentorId',
            'mentorship-description',
            'mentorship-area',
            'mentorship-duration',
            'mentorship-price',
            'mentorship-status'
        ];
        fields.forEach((fieldId) => this.clearMentorshipFieldError(fieldId));
    }

    showMentorshipFormError(message) {
        const formError = document.getElementById('mentorship-form-error');
        if (!formError) return;
        formError.textContent = message;
        formError.classList.remove('hidden');
    }

    setUserFieldError(fieldId, message) {
        const field = document.getElementById(fieldId);
        if (!field) return;

        field.classList.add('border-red-500', 'focus:ring-red-200', 'dark:border-red-500');

        const errorId = `${fieldId}-error`;
        let error = document.getElementById(errorId);
        if (!error) {
            error = document.createElement('p');
            error.id = errorId;
            error.className = 'text-xs text-red-500 mt-1';
            field.insertAdjacentElement('afterend', error);
        }
        error.textContent = message;
    }

    clearUserFieldError(fieldId) {
        const field = document.getElementById(fieldId);
        if (field) {
            field.classList.remove('border-red-500', 'focus:ring-red-200', 'dark:border-red-500');
        }
        const error = document.getElementById(`${fieldId}-error`);
        if (error) error.remove();
    }

    clearUserFormErrors() {
        const formError = document.getElementById('user-form-error');
        if (formError) {
            formError.textContent = '';
            formError.classList.add('hidden');
        }

        const fields = [
            'user-firstName',
            'user-lastName',
            'user-email',
            'user-role',
            'user-status',
            'user-password'
        ];
        fields.forEach((fieldId) => this.clearUserFieldError(fieldId));
    }

    showUserFormError(message) {
        const formError = document.getElementById('user-form-error');
        if (!formError) return;
        formError.textContent = message;
        formError.classList.remove('hidden');
    }

    validateUserForm() {
        this.clearUserFormErrors();

        const firstName = document.getElementById('user-firstName')?.value.trim() || '';
        const lastName = document.getElementById('user-lastName')?.value.trim() || '';
        const email = document.getElementById('user-email')?.value.trim() || '';
        const role = document.getElementById('user-role')?.value || '';
        const status = document.getElementById('user-status')?.value || '';
        const password = document.getElementById('user-password')?.value || '';
        const isNewUser = !document.getElementById('user-id')?.value;

        let isValid = true;

        if (!firstName) {
            this.setUserFieldError('user-firstName', 'Informe o nome');
            isValid = false;
        }

        if (!lastName) {
            this.setUserFieldError('user-lastName', 'Informe o sobrenome');
            isValid = false;
        }

        if (!email) {
            this.setUserFieldError('user-email', 'Informe o e-mail');
            isValid = false;
        } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
            this.setUserFieldError('user-email', 'E-mail inválido');
            isValid = false;
        }

        if (!role) {
            this.setUserFieldError('user-role', 'Selecione o tipo');
            isValid = false;
        }

        if (!status) {
            this.setUserFieldError('user-status', 'Selecione o status');
            isValid = false;
        }

        if (isNewUser && !password) {
            this.setUserFieldError('user-password', 'Informe a senha');
            isValid = false;
        } else if (password && password.length < 6) {
            this.setUserFieldError('user-password', 'Mínimo de 6 caracteres');
            isValid = false;
        }

        return isValid;
    }

    isUserFormValid() {
        const firstName = document.getElementById('user-firstName')?.value.trim() || '';
        const lastName = document.getElementById('user-lastName')?.value.trim() || '';
        const email = document.getElementById('user-email')?.value.trim() || '';
        const role = document.getElementById('user-role')?.value || '';
        const status = document.getElementById('user-status')?.value || '';
        const password = document.getElementById('user-password')?.value || '';
        const isNewUser = !document.getElementById('user-id')?.value;

        if (!firstName || !lastName || !email || !role || !status) return false;
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return false;
        if (isNewUser && !password) return false;
        if (password && password.length < 6) return false;

        return true;
    }

    updateUserSaveState() {
        const saveBtn = document.getElementById('user-save-btn');
        if (!saveBtn) return;
        const isValid = this.isUserFormValid();
        this.setFormButtonDisabled(saveBtn, !isValid);
    }

    validateMentorshipForm() {
        this.clearMentorshipFormErrors();

        const title = document.getElementById('mentorship-title')?.value.trim() || '';
        const mentorId = document.getElementById('mentorship-mentorId')?.value || '';
        const description = document.getElementById('mentorship-description')?.value.trim() || '';
        const area = document.getElementById('mentorship-area')?.value || '';
        const durationValue = document.getElementById('mentorship-duration')?.value || '';
        const priceValue = document.getElementById('mentorship-price')?.value || '';
        const status = document.getElementById('mentorship-status')?.value || '';

        let isValid = true;

        if (!title) {
            this.setMentorshipFieldError('mentorship-title', 'Informe o título');
            isValid = false;
        }

        if (!mentorId) {
            this.setMentorshipFieldError('mentorship-mentorId', 'Selecione um mentor');
            isValid = false;
        }

        if (!description) {
            this.setMentorshipFieldError('mentorship-description', 'Informe a descrição');
            isValid = false;
        }

        if (!area) {
            this.setMentorshipFieldError('mentorship-area', 'Selecione a área');
            isValid = false;
        }

        const duration = parseInt(durationValue, 10);
        if (durationValue === '' || Number.isNaN(duration) || duration < 1) {
            this.setMentorshipFieldError('mentorship-duration', 'Informe a duração');
            isValid = false;
        }

        const price = parseFloat(priceValue);
        if (priceValue === '' || Number.isNaN(price) || price < 0) {
            this.setMentorshipFieldError('mentorship-price', 'Informe o preço');
            isValid = false;
        }

        if (!status) {
            this.setMentorshipFieldError('mentorship-status', 'Selecione o status');
            isValid = false;
        }

        return isValid;
    }

    isMentorshipFormValid() {
        const title = document.getElementById('mentorship-title')?.value.trim() || '';
        const mentorId = document.getElementById('mentorship-mentorId')?.value || '';
        const description = document.getElementById('mentorship-description')?.value.trim() || '';
        const area = document.getElementById('mentorship-area')?.value || '';
        const durationValue = document.getElementById('mentorship-duration')?.value || '';
        const priceValue = document.getElementById('mentorship-price')?.value || '';
        const status = document.getElementById('mentorship-status')?.value || '';

        if (!title || !mentorId || !description || !area || !status) return false;

        const duration = parseInt(durationValue, 10);
        if (durationValue === '' || Number.isNaN(duration) || duration < 1) return false;

        const price = parseFloat(priceValue);
        if (priceValue === '' || Number.isNaN(price) || price < 0) return false;

        return true;
    }

    updateMentorshipSaveState() {
        const saveBtn = document.getElementById('mentorship-save-btn');
        if (!saveBtn) return;
        const form = document.getElementById('mentorship-form');
        if (form?.dataset.mode === 'view') {
            this.setFormButtonDisabled(saveBtn, true);
            return;
        }

        const isValid = this.isMentorshipFormValid();
        this.setFormButtonDisabled(saveBtn, !isValid);
    }

    validateMentorForm() {
        this.clearMentorFormErrors();

        const firstName = document.getElementById('mentor-firstName')?.value.trim() || '';
        const lastName = document.getElementById('mentor-lastName')?.value.trim() || '';
        const email = document.getElementById('mentor-email')?.value.trim() || '';
        const specialization = document.getElementById('mentor-specialization')?.value.trim() || '';
        const area = document.getElementById('mentor-area')?.value || '';
        const experienceYearsValue = document.getElementById('mentor-experienceYears')?.value || '';
        const hourlyRateValue = document.getElementById('mentor-hourlyRate')?.value || '';
        const ratingValue = document.getElementById('mentor-rating')?.value || '';

        let isValid = true;

        if (!firstName) {
            this.setMentorFieldError('mentor-firstName', 'Informe o nome');
            isValid = false;
        }

        if (!lastName) {
            this.setMentorFieldError('mentor-lastName', 'Informe o sobrenome');
            isValid = false;
        }

        if (!email) {
            this.setMentorFieldError('mentor-email', 'Informe o e-mail');
            isValid = false;
        } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
            this.setMentorFieldError('mentor-email', 'E-mail inválido');
            isValid = false;
        }

        if (!specialization) {
            this.setMentorFieldError('mentor-specialization', 'Informe a especialização');
            isValid = false;
        }

        if (!area) {
            this.setMentorFieldError('mentor-area', 'Selecione a área');
            isValid = false;
        }

        const experienceYears = parseInt(experienceYearsValue, 10);
        if (experienceYearsValue === '' || Number.isNaN(experienceYears)) {
            this.setMentorFieldError('mentor-experienceYears', 'Informe a experiência');
            isValid = false;
        } else if (experienceYears < 0 || experienceYears > 50) {
            this.setMentorFieldError('mentor-experienceYears', 'Informe entre 0 e 50');
            isValid = false;
        }

        const hourlyRate = parseFloat(hourlyRateValue);
        if (hourlyRateValue === '' || Number.isNaN(hourlyRate)) {
            this.setMentorFieldError('mentor-hourlyRate', 'Informe o preço/hora');
            isValid = false;
        } else if (hourlyRate < 0) {
            this.setMentorFieldError('mentor-hourlyRate', 'Valor inválido');
            isValid = false;
        }

        const rating = parseFloat(ratingValue);
        if (ratingValue === '' || Number.isNaN(rating)) {
            this.setMentorFieldError('mentor-rating', 'Informe a avaliação');
            isValid = false;
        } else if (rating < 0 || rating > 5) {
            this.setMentorFieldError('mentor-rating', 'Informe entre 0 e 5');
            isValid = false;
        }

        return isValid;
    }

    async toggleMentorVerification(mentorId, isCurrentlyVerified) {
        const action = isCurrentlyVerified ? 'desverificar' : 'verificar';

        if (!confirm(`Tem certeza que deseja ${action} este mentor?`)) return;

        try {
            const result = await this.api.toggleMentorVerification(mentorId, !isCurrentlyVerified);
            if (result.success) {
                this.showToast(`Mentor ${action === 'verificar' ? 'verificado' : 'desverificado'} com sucesso!`, 'success');
                await this.loadMentores();
            } else {
                this.showToast('Erro ao atualizar status do mentor', 'error');
            }
        } catch (error) {
            this.showToast('Erro ao atualizar status do mentor', 'error');
        }
    }

    async editMentor(mentorId) {
        try {
            const result = await this.api.getMentor(mentorId);
            if (result.success) {
                const mentor = result.data.mentor || result.data;
                this.openMentorModal(mentor);
            } else {
                this.showToast('Erro ao carregar mentor', 'error');
            }
        } catch (error) {
            this.showToast('Erro ao carregar mentor', 'error');
        }
    }

    async deleteMentor(mentorId) {
        if (!confirm('Tem certeza que deseja excluir este mentor? Esta ação não pode ser desfeita.')) return;

        try {
            const result = await this.api.deleteMentor(mentorId);
            if (result.success) {
                this.showToast('Mentor excluído com sucesso!', 'success');
                await this.loadMentores();
                await this.loadOverviewData();
            } else {
                this.showToast('Erro ao excluir mentor', 'error');
            }
        } catch (error) {
            this.showToast('Erro ao excluir mentor', 'error');
        }
    }

    openMentorModal(mentor = null) {
        const modal = document.getElementById('mentor-modal');
        const title = document.getElementById('mentor-modal-title');
        const form = document.getElementById('mentor-form');
        this.clearMentorFormErrors();

        if (mentor) {
            title.textContent = 'Editar Mentor';
            document.getElementById('mentor-id').value = mentor.id;
            document.getElementById('mentor-firstName').value = mentor.firstName || '';
            document.getElementById('mentor-lastName').value = mentor.lastName || '';
            document.getElementById('mentor-email').value = mentor.email || '';
            document.getElementById('mentor-specialization').value = mentor.specialization || '';
            document.getElementById('mentor-area').value = mentor.area || 'FIN';
            document.getElementById('mentor-experienceYears').value = mentor.experienceYears || 0;
            document.getElementById('mentor-hourlyRate').value = mentor.hourlyRate || 0;
            document.getElementById('mentor-rating').value = mentor.rating || 0;
            document.getElementById('mentor-bio').value = mentor.bio || '';
            document.getElementById('mentor-expertise').value = Array.isArray(mentor.expertise) ? mentor.expertise.join(', ') : (mentor.expertise || '');
            document.getElementById('mentor-verified').checked = mentor.isVerified || false;
        } else {
            title.textContent = 'Novo Mentor';
            form.reset();
            document.getElementById('mentor-id').value = '';
            document.getElementById('mentor-area').value = 'FIN';
            document.getElementById('mentor-experienceYears').value = 0;
            document.getElementById('mentor-hourlyRate').value = 0;
            document.getElementById('mentor-rating').value = 0;
            document.getElementById('mentor-verified').checked = false;
        }

        this.updateMentorSaveState();
        modal.classList.remove('hidden');
    }

    closeMentorModal() {
        document.getElementById('mentor-modal').classList.add('hidden');
        this.clearMentorFormErrors();
        this.updateMentorSaveState();
    }

    async handleMentorSubmit(event) {
        event.preventDefault();

        if (!this.validateMentorForm()) {
            this.showMentorFormError('Corrija os campos destacados para continuar.');
            this.showToast('Corrija os campos destacados para continuar.', 'error');
            return;
        }

        const formData = {
            firstName: document.getElementById('mentor-firstName').value,
            lastName: document.getElementById('mentor-lastName').value,
            email: document.getElementById('mentor-email').value,
            specialization: document.getElementById('mentor-specialization').value,
            area: document.getElementById('mentor-area').value,
            experienceYears: parseInt(document.getElementById('mentor-experienceYears').value),
            hourlyRate: parseFloat(document.getElementById('mentor-hourlyRate').value),
            rating: parseFloat(document.getElementById('mentor-rating').value),
            bio: document.getElementById('mentor-bio').value,
            expertise: document.getElementById('mentor-expertise').value.split(',').map(item => item.trim()).filter(item => item),
            isVerified: document.getElementById('mentor-verified').checked
        };

        const mentorId = document.getElementById('mentor-id').value;

        try {
            let result;
            if (mentorId) {
                result = await this.api.updateMentor(mentorId, formData);
            } else {
                result = await this.api.createMentor(formData);
            }

            if (result.success) {
                this.showToast(`Mentor ${mentorId ? 'atualizado' : 'criado'} com sucesso!`, 'success');
                this.closeMentorModal();
                await this.loadMentores();
                await this.loadOverviewData();
            } else {
                this.showMentorFormError(result.message || `Erro ao ${mentorId ? 'atualizar' : 'criar'} mentor`);
                this.showToast(result.message || `Erro ao ${mentorId ? 'atualizar' : 'criar'} mentor`, 'error');
            }
        } catch (error) {
            this.showMentorFormError(`Erro ao ${mentorId ? 'atualizar' : 'criar'} mentor`);
            this.showToast(`Erro ao ${mentorId ? 'atualizar' : 'criar'} mentor`, 'error');
        }
    }

    async loadMentorias() {
        try {

            const mentorshipsData = await this.api.getMentorships(this.filters.mentorships);
            if (mentorshipsData.success) {
                this.mentorships = mentorshipsData.data.mentorships || mentorshipsData.data;
                this.mentorshipsPagination = mentorshipsData.data.pagination || {
                    total: this.mentorships.length,
                    page: this.filters.mentorships.page,
                    limit: this.filters.mentorships.limit,
                    pages: 1
                };
                this.renderMentoriasTable();
                this.updateMentorshipsPagination(this.mentorshipsPagination);
            } else {
                this.showToast('Erro ao carregar mentorias', 'error');
            }

        } catch (error) {
            console.error('❌ Erro ao carregar mentorias:', error);
            this.showToast('Erro ao carregar mentorias', 'error');
        }
    }

    renderMentoriasTable() {
        const tbody = document.getElementById('mentorias-table-body');

        if (!this.mentorships || this.mentorships.length === 0) {
            tbody.innerHTML = `
                        <tr>
                            <td colspan="7" class="py-8 text-center text-slate-500">
                                <span class="material-symbols-outlined text-4xl mb-2">search_off</span>
                                <p>Nenhuma mentoria encontrada</p>
                            </td>
                        </tr>
                    `;
            return;
        }

        tbody.innerHTML = this.mentorships.map(mentorship => {
            const progress = this.getMentorshipProgress(mentorship);
            const createdAt = mentorship.createdAt || mentorship.data_criacao;

            return `
                    <tr class="border-b border-slate-200 dark:border-slate-600">
                        <td class="py-4 px-4 text-text-main dark:text-white" data-label="Título">
                            ${mentorship.titulo || 'N/A'}
                        </td>
                        <td class="py-4 px-4 cell-stack" data-label="Mentor">
                            <div class="flex items-center">
                                ${this.renderUserAvatar({
                                    firstName: mentorship.mentorFirstName,
                                    lastName: mentorship.mentorLastName,
                                    avatarUrl: mentorship.mentorAvatarUrl || mentorship.mentorAvatar_url
                                })}
                                <div class="ml-3">
                                    <p class="font-medium text-text-main dark:text-white">${mentorship.mentorFirstName} ${mentorship.mentorLastName}</p>
                                </div>
                            </div>
                        </td>
                        <td class="py-4 px-4 text-text-main dark:text-white" data-label="Criada em">
                            ${createdAt ? new Date(createdAt).toLocaleDateString('pt-BR') : 'N/A'}
                        </td>
                        <td class="py-4 px-4" data-label="Status">
                            <span class="px-2 py-1 ${this.getMentorshipStatusClass(mentorship.status)} text-xs rounded-full">
                                ${this.getMentorshipStatusText(mentorship.status)}
                            </span>
                        </td>
                        <td class="py-4 px-4 text-text-main dark:text-white" data-label="Sessões">
                            ${mentorship.totalSessions ?? 0}
                        </td>
                        <td class="py-4 px-4 text-text-main dark:text-white" data-label="Progresso">
                            <div class="flex items-center">
                                <div class="w-16 bg-slate-200 dark:bg-slate-600 rounded-full h-2 mr-2">
                                    <div class="bg-primary h-2 rounded-full" style="width: ${progress}%"></div>
                                </div>
                                <span>${progress}%</span>
                            </div>
                        </td>
                        <td class="py-4 px-4 cell-actions" data-label="Ações">
                            <div class="flex space-x-2">
                                <button onclick="adminPanel.editMentorship('${mentorship.id}')" class="p-1 text-blue-600 hover:text-blue-800 transition-colors" title="Editar">
                                    <span class="material-symbols-outlined text-sm">edit</span>
                                </button>
                                <button onclick="adminPanel.viewMentorshipDetails('${mentorship.id}')" class="p-1 text-purple-600 hover:text-purple-800 transition-colors" title="Ver Detalhes">
                                    <span class="material-symbols-outlined text-sm">visibility</span>
                                </button>
                                <button onclick="adminPanel.deleteMentorship('${mentorship.id}')" class="p-1 text-red-600 hover:text-red-800 transition-colors" title="Excluir">
                                    <span class="material-symbols-outlined text-sm">delete</span>
                                </button>
                            </div>
                        </td>
                    </tr>
                `;
        }).join('');
    }

    updateMentorshipsPagination(pagination) {
        const countElement = document.getElementById('mentorships-count');
        const totalElement = document.getElementById('mentorships-total');
        const paginationElement = document.getElementById('mentorships-pagination');
        const total = Number.parseInt(pagination?.total, 10) || this.mentorships.length;
        const showing = Math.min(this.mentorships.length, total);
        const remaining = Math.max(total - showing, 0);
        const hasMore = remaining > 0;
        const isExpanded = Number(this.filters.mentorships.limit) > this.defaultMentorshipsLimit;
        const nextBatch = Math.min(this.defaultMentorshipsLimit, remaining);

        if (countElement && totalElement) {
            countElement.textContent = showing;
            totalElement.textContent = total;
        }

        if (!paginationElement) return;

        const buttons = [];

        if (hasMore) {
            buttons.push(`
                <button type="button" onclick="adminPanel.loadMoreMentorships()"
                    class="px-3 py-1.5 text-sm border border-slate-300 dark:border-slate-600 rounded-lg text-text-main dark:text-white hover:bg-slate-100 dark:hover:bg-[#444444] transition-colors">
                    Ver mais ${nextBatch > 0 ? `(${nextBatch})` : ''}
                </button>
            `);
            buttons.push(`
                <button type="button" onclick="adminPanel.showAllMentorships()"
                    class="px-3 py-1.5 text-sm border border-primary text-primary rounded-lg hover:bg-primary/10 transition-colors">
                    Ver todos
                </button>
            `);
        }

        if (isExpanded && total > this.defaultMentorshipsLimit) {
            buttons.push(`
                <button type="button" onclick="adminPanel.showLessMentorships()"
                    class="px-3 py-1.5 text-sm border border-slate-300 dark:border-slate-600 rounded-lg text-text-main dark:text-white hover:bg-slate-100 dark:hover:bg-[#444444] transition-colors">
                    Mostrar 10
                </button>
            `);
        }

        paginationElement.innerHTML = buttons.join('');
    }

    async loadMoreMentorships() {
        const total = Number.parseInt(this.mentorshipsPagination?.total, 10) || this.mentorships.length;
        const currentLimit = Number.parseInt(this.filters.mentorships.limit, 10) || this.defaultMentorshipsLimit;
        const nextLimit = Math.min(currentLimit + this.defaultMentorshipsLimit, total);

        if (nextLimit <= currentLimit) return;

        this.filters.mentorships.page = 1;
        this.filters.mentorships.limit = nextLimit;
        await this.loadMentorias();
    }

    async showAllMentorships() {
        const total = Number.parseInt(this.mentorshipsPagination?.total, 10) || this.mentorships.length;
        const currentLimit = Number.parseInt(this.filters.mentorships.limit, 10) || this.defaultMentorshipsLimit;

        if (total <= currentLimit) return;

        this.filters.mentorships.page = 1;
        this.filters.mentorships.limit = total;
        await this.loadMentorias();
    }

    async showLessMentorships() {
        const currentLimit = Number.parseInt(this.filters.mentorships.limit, 10) || this.defaultMentorshipsLimit;

        if (currentLimit <= this.defaultMentorshipsLimit) return;

        this.filters.mentorships.page = 1;
        this.filters.mentorships.limit = this.defaultMentorshipsLimit;
        await this.loadMentorias();
    }

    async loadMentorApplications() {
        try {
            const statusSelect = document.getElementById('mentor-application-status-filter');
            if (statusSelect) {
                statusSelect.onchange = () => {
                    this.filters.mentorApplications.status = statusSelect.value || 'pending';
                    this.filters.mentorApplications.page = 1;
                    this.loadMentorApplications();
                };
                this.filters.mentorApplications.status = statusSelect.value || this.filters.mentorApplications.status || 'pending';
            }

            const params = new URLSearchParams();
            params.set('status', this.filters.mentorApplications.status || 'pending');
            params.set('page', String(this.filters.mentorApplications.page || 1));
            params.set('limit', String(this.filters.mentorApplications.limit || 10));

            const response = await fetch(`${BACKEND_URL}/api/admin/mentor-applications?${params.toString()}`, {
                headers: this.auth.getAuthHeaders()
            });

            const result = await response.json().catch(() => ({}));
            if (!response.ok || !result.success) {
                this.showToast(result.message || 'Erro ao carregar candidaturas', 'error');
                return;
            }

            this.mentorApplications = Array.isArray(result.data) ? result.data : [];
            this.mentorApplicationsPagination = result.pagination || {
                total: this.mentorApplications.length,
                page: this.filters.mentorApplications.page,
                limit: this.filters.mentorApplications.limit,
                pages: 1
            };

            this.renderMentorApplicationsTable();
            this.updateMentorApplicationsPagination(this.mentorApplicationsPagination);
            this.setupMentorApplicationsActions();
        } catch (error) {
            this.showToast('Erro ao carregar candidaturas', 'error');
        }
    }

    renderMentorApplicationsTable() {
        const tbody = document.getElementById('mentor-applications-table-body');
        if (!tbody) return;

        if (!this.mentorApplications || this.mentorApplications.length === 0) {
            tbody.innerHTML = `
                <tr>
                    <td colspan="7" class="py-8 text-center text-slate-500">
                        <span class="material-symbols-outlined text-4xl mb-2">search_off</span>
                        <p>Nenhuma candidatura encontrada</p>
                    </td>
                </tr>
            `;
            return;
        }

        const statusLabels = {
            pending: 'Pendente',
            approved: 'Aprovada',
            rejected: 'Rejeitada'
        };
        const statusClasses = {
            pending: 'bg-yellow-100 dark:bg-yellow-900/30 text-yellow-800 dark:text-yellow-300',
            approved: 'bg-green-100 dark:bg-green-900/30 text-green-800 dark:text-green-300',
            rejected: 'bg-red-100 dark:bg-red-900/30 text-red-800 dark:text-red-300'
        };

        tbody.innerHTML = this.mentorApplications.map((app) => {
            const name = `${app.first_name || ''} ${app.last_name || ''}`.trim() || 'Usuário';
            const createdAt = app.created_at ? new Date(app.created_at).toLocaleDateString('pt-BR') : 'N/A';
            const statusKey = String(app.status || 'pending').toLowerCase();
            const statusText = statusLabels[statusKey] || app.status;
            const statusClass = statusClasses[statusKey] || 'bg-gray-100 dark:bg-gray-900/30 text-gray-800 dark:text-gray-300';
            const exp = Number.isFinite(Number(app.experience_years)) ? `${app.experience_years} anos` : '—';
            const actions = statusKey === 'pending'
                ? `
                    <div class="flex space-x-2">
                        <button data-action="approve" data-id="${app.id}" class="px-2 py-1 text-xs bg-green-600 text-white rounded hover:bg-green-700 transition-colors">Aprovar</button>
                        <button data-action="reject" data-id="${app.id}" class="px-2 py-1 text-xs bg-red-600 text-white rounded hover:bg-red-700 transition-colors">Rejeitar</button>
                    </div>
                `
                : `<span class="text-xs text-slate-500 dark:text-slate-300">—</span>`;

            return `
                <tr class="border-b border-slate-200 dark:border-slate-600">
                    <td class="py-4 px-4 cell-stack" data-label="Candidato">
                        <div class="flex items-center">
                            ${this.renderUserAvatar({ firstName: app.first_name, lastName: app.last_name })}
                            <div class="ml-3">
                                <p class="font-medium text-text-main dark:text-white">${name}</p>
                            </div>
                        </div>
                    </td>
                    <td class="py-4 px-4 text-text-main dark:text-white" data-label="E-mail">${app.email || '—'}</td>
                    <td class="py-4 px-4 text-text-main dark:text-white" data-label="Especialização">${app.specialization || '—'}</td>
                    <td class="py-4 px-4 text-text-main dark:text-white" data-label="Experiência">${exp}</td>
                    <td class="py-4 px-4 text-text-main dark:text-white" data-label="Enviado">${createdAt}</td>
                    <td class="py-4 px-4" data-label="Status">
                        <span class="px-2 py-1 ${statusClass} text-xs rounded-full">${statusText}</span>
                    </td>
                    <td class="py-4 px-4 cell-actions" data-label="Ações">${actions}</td>
                </tr>
            `;
        }).join('');
    }

    updateMentorApplicationsPagination(pagination) {
        const countElement = document.getElementById('mentor-applications-count');
        const totalElement = document.getElementById('mentor-applications-total');
        const paginationElement = document.getElementById('mentor-applications-pagination');

        const total = Number.parseInt(pagination?.total, 10) || this.mentorApplications.length;
        const showing = Math.min(this.mentorApplications.length, total);

        if (countElement && totalElement) {
            countElement.textContent = showing;
            totalElement.textContent = total;
        }

        if (!paginationElement) return;
        paginationElement.innerHTML = '';
    }

    setupMentorApplicationsActions() {
        const tbody = document.getElementById('mentor-applications-table-body');
        if (!tbody) return;

        tbody.onclick = async (event) => {
            const button = event.target.closest('button[data-action]');
            if (!button) return;

            const action = button.getAttribute('data-action');
            const id = button.getAttribute('data-id');
            if (!id) return;

            if (action === 'approve') {
                await this.decideMentorApplication(id, 'approved');
            } else if (action === 'reject') {
                await this.decideMentorApplication(id, 'rejected');
            }
        };
    }

    async decideMentorApplication(applicationId, status) {
        try {
            const response = await fetch(`${BACKEND_URL}/api/admin/mentor-applications/${applicationId}`, {
                method: 'PATCH',
                headers: {
                    ...this.auth.getAuthHeaders(),
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify({ status })
            });
            const result = await response.json().catch(() => ({}));
            if (!response.ok || !result.success) {
                this.showToast(result.message || 'Erro ao atualizar candidatura', 'error');
                return;
            }
            this.showToast(result.message || 'Candidatura atualizada', 'success');
            await this.loadMentorApplications();
            await this.loadOverviewData();
        } catch (error) {
            this.showToast('Erro ao atualizar candidatura', 'error');
        }
    }

    getMentorshipProgress(mentorship) {
        const directProgress = Number.isFinite(mentorship.progress) ? mentorship.progress : null;
        if (directProgress !== null) {
            return Math.max(0, Math.min(100, Math.round(directProgress)));
        }

        const duration = parseInt(mentorship.duration || mentorship.duracao || 0, 10);
        const completedSessions = parseInt(mentorship.completedSessions || mentorship.completed_sessions || 0, 10);
        const totalSessions = parseInt(mentorship.totalSessions || mentorship.total_sessoes || 0, 10);

        if (duration > 0) {
            return Math.max(0, Math.min(100, Math.round((completedSessions / duration) * 100)));
        }

        if (totalSessions > 0) {
            return Math.max(0, Math.min(100, Math.round((completedSessions / totalSessions) * 100)));
        }

        return 0;
    }

    normalizeMentorshipStatusForUI(status) {
        const value = String(status || '').toLowerCase();
        const map = {
            'ativa': 'active',
            'concluida': 'completed',
            'cancelada': 'cancelled',
            'pendente': 'pending'
        };
        return map[value] || value || 'pending';
    }

    normalizeMentorshipStatusForBackend(status) {
        const value = String(status || '').toLowerCase();
        const map = {
            'active': 'ativa',
            'completed': 'concluida',
            'cancelled': 'cancelada',
            'pending': 'pendente'
        };
        return map[value] || value || 'pendente';
    }

    getMentorshipStatusClass(status) {
        const normalized = this.normalizeMentorshipStatusForUI(status);
        const classes = {
            'active': 'bg-green-100 dark:bg-green-900/30 text-green-800 dark:text-green-300',
            'completed': 'bg-blue-100 dark:bg-blue-900/30 text-blue-800 dark:text-blue-300',
            'cancelled': 'bg-red-100 dark:bg-red-900/30 text-red-800 dark:text-red-300',
            'pending': 'bg-yellow-100 dark:bg-yellow-900/30 text-yellow-800 dark:text-yellow-300'
        };
        return classes[normalized] || 'bg-gray-100 dark:bg-gray-900/30 text-gray-800 dark:text-gray-300';
    }

    getMentorshipStatusText(status) {
        const normalized = this.normalizeMentorshipStatusForUI(status);
        const texts = {
            'active': 'Ativa',
            'completed': 'Concluída',
            'cancelled': 'Cancelada',
            'pending': 'Pendente'
        };
        return texts[normalized] || status;
    }

    async editMentorship(mentorshipId) {
        try {
            const result = await this.api.getMentorship(mentorshipId);
            if (result.success) {
                const mentorship = result.data.mentorship || result.data;
                await this.loadUsersForMentorship();
                this.openMentorshipModal(mentorship, 'edit');
            } else {
                this.showToast('Erro ao carregar mentoria', 'error');
            }
        } catch (error) {
            this.showToast('Erro ao carregar mentoria', 'error');
        }
    }

    async deleteMentorship(mentorshipId) {
        if (!confirm('Tem certeza que deseja excluir esta mentoria? Esta ação não pode ser desfeita.')) return;

        try {
            const result = await this.api.deleteMentorship(mentorshipId);
            if (result.success) {
                this.showToast('Mentoria excluída com sucesso!', 'success');
                await this.loadMentorias();
                await this.loadOverviewData();
            } else {
                this.showToast('Erro ao excluir mentoria', 'error');
            }
        } catch (error) {
            this.showToast('Erro ao excluir mentoria', 'error');
        }
    }

    async loadUsersForMentorship() {
        try {
            // Carregar mentores
            const mentorsResult = await this.api.getMentors({});
            if (mentorsResult.success) {
                this.mentors = mentorsResult.data.mentors || mentorsResult.data;
            }

            this.populateMentorshipSelects();
        } catch (error) {
            console.error('Erro ao carregar usuários para mentoria:', error);
        }
    }

    populateMentorshipSelects() {
        const mentorSelect = document.getElementById('mentorship-mentorId');

        if (!mentorSelect) return;

        // Limpar select
        mentorSelect.innerHTML = '<option value="">Selecione um mentor</option>';

        // Popular mentores
        this.mentors.forEach(mentor => {
            const option = document.createElement('option');
            option.value = mentor.id;
            option.textContent = `${mentor.firstName} ${mentor.lastName} (${mentor.specialization})`;
            mentorSelect.appendChild(option);
        });
    }

    openMentorshipModal(mentorship = null, mode = 'edit') {
        const modal = document.getElementById('mentorship-modal');
        const title = document.getElementById('mentorship-modal-title');
        const form = document.getElementById('mentorship-form');
        const createdAtField = document.getElementById('mentorship-createdAt-field');
        this.clearMentorshipFormErrors();

        if (mentorship) {
            title.textContent = mode === 'view' ? 'Detalhes da Mentoria' : 'Editar Mentoria';
            document.getElementById('mentorship-id').value = mentorship.id;
            document.getElementById('mentorship-mentorId').value = mentorship.mentorId || mentorship.mentor_id || '';
            document.getElementById('mentorship-title').value = mentorship.titulo || '';
            document.getElementById('mentorship-description').value = mentorship.descricao || '';
            document.getElementById('mentorship-area').value = mentorship.area || '';
            document.getElementById('mentorship-duration').value = mentorship.duration || mentorship.duracao || '';
            document.getElementById('mentorship-price').value = mentorship.preco ?? '';
            document.getElementById('mentorship-available').checked = mentorship.disponivel === undefined ? true : Boolean(mentorship.disponivel);
            const createdAt = mentorship.createdAt || mentorship.data_criacao || mentorship.startDate;
            document.getElementById('mentorship-createdAt').value = createdAt ? new Date(createdAt).toISOString().split('T')[0] : '';
            if (createdAtField) createdAtField.classList.remove('hidden');
            document.getElementById('mentorship-status').value = this.normalizeMentorshipStatusForUI(mentorship.status);
        } else {
            title.textContent = 'Nova Mentoria';
            form.reset();
            document.getElementById('mentorship-id').value = '';
            document.getElementById('mentorship-available').checked = true;
            document.getElementById('mentorship-status').value = 'pending';
            document.getElementById('mentorship-createdAt').value = '';
            if (createdAtField) createdAtField.classList.add('hidden');

            // Carregar usuários para os selects
            this.loadUsersForMentorship();
        }

        modal.classList.remove('hidden');
    }

    closeMentorshipModal() {
        document.getElementById('mentorship-modal').classList.add('hidden');
        this.setMentorshipModalMode('edit');
        this.clearMentorshipFormErrors();
        this.updateMentorshipSaveState();
    }

    async handleMentorshipSubmit(event) {
        event.preventDefault();

        const form = document.getElementById('mentorship-form');
        if (form?.dataset.mode === 'view') {
            this.showToast('Visualização apenas. Use o botão Editar para alterar.', 'info');
            return;
        }

        if (!this.validateMentorshipForm()) {
            this.showMentorshipFormError('Corrija os campos destacados para continuar.');
            this.showToast('Corrija os campos destacados para continuar.', 'error');
            return;
        }

        const mentorIdValue = document.getElementById('mentorship-mentorId').value;
        const durationValue = document.getElementById('mentorship-duration').value;
        const priceValue = document.getElementById('mentorship-price').value;
        const statusValue = document.getElementById('mentorship-status').value;

        const formData = {
            mentor_id: mentorIdValue ? parseInt(mentorIdValue, 10) : null,
            titulo: document.getElementById('mentorship-title').value.trim(),
            descricao: document.getElementById('mentorship-description').value.trim(),
            area: document.getElementById('mentorship-area').value,
            duracao: durationValue ? parseInt(durationValue, 10) : null,
            preco: priceValue ? parseFloat(priceValue) : null,
            disponivel: document.getElementById('mentorship-available').checked,
            status: this.normalizeMentorshipStatusForBackend(statusValue)
        };

        const mentorshipId = document.getElementById('mentorship-id').value;

        try {
            let result;
            if (mentorshipId) {
                result = await this.api.updateMentorship(mentorshipId, formData);
            } else {
                result = await this.api.createMentorship(formData);
            }

            if (result.success) {
                this.showToast(`Mentoria ${mentorshipId ? 'atualizada' : 'criada'} com sucesso!`, 'success');
                this.closeMentorshipModal();
                await this.loadMentorias();
                await this.loadOverviewData();
            } else {
                this.showMentorshipFormError(result.message || `Erro ao ${mentorshipId ? 'atualizar' : 'criar'} mentoria`);
                this.showToast(result.message || `Erro ao ${mentorshipId ? 'atualizar' : 'criar'} mentoria`, 'error');
            }
        } catch (error) {
            this.showMentorshipFormError(`Erro ao ${mentorshipId ? 'atualizar' : 'criar'} mentoria`);
            this.showToast(`Erro ao ${mentorshipId ? 'atualizar' : 'criar'} mentoria`, 'error');
        }
    }

    setupNavigation() {
        const navItems = document.querySelectorAll('.admin-nav-item');

        navItems.forEach(item => {
            item.addEventListener('click', (e) => {
                e.preventDefault();
                const section = item.getAttribute('data-section');
                this.switchSection(section);
            });
        });

        // Carregar dados quando acessar cada seção
        document.querySelector('[data-section="usuarios"]').addEventListener('click', () => {
            this.loadUsers();
        });

        document.querySelector('[data-section="mentores"]').addEventListener('click', () => {
            this.loadMentores();
        });

        document.querySelector('[data-section="mentorias"]').addEventListener('click', () => {
            this.loadMentorias();
        });

        const applicationsNav = document.querySelector('[data-section="candidaturas"]');
        if (applicationsNav) {
            applicationsNav.addEventListener('click', () => {
                this.loadMentorApplications();
            });
        }
    }

    setupEventListeners() {
        // Tema
        const themeToggle = document.getElementById('theme-toggle');
        if (themeToggle) {
            themeToggle.addEventListener('click', () => this.toggleTheme());
        }
        const themeToggleMobile = document.getElementById('theme-toggle-mobile');
        if (themeToggleMobile) {
            themeToggleMobile.addEventListener('click', () => this.toggleTheme());
        }

        // Logout
        const logoutBtn = document.getElementById('logout-btn');
        if (logoutBtn) {
            logoutBtn.addEventListener('click', () => this.auth.logout());
        }
        const logoutBtnMobile = document.getElementById('logout-btn-mobile');
        if (logoutBtnMobile) {
            logoutBtnMobile.addEventListener('click', () => this.auth.logout());
        }

        // Menu mobile
        const mobileMenuButton = document.getElementById('mobile-menu-button');
        const mobileMenu = document.getElementById('mobile-menu');
        if (mobileMenuButton && mobileMenu) {
            mobileMenuButton.addEventListener('click', () => {
                mobileMenu.classList.toggle('hidden');

                const icon = mobileMenuButton.querySelector('svg');
                if (icon) {
                    if (mobileMenu.classList.contains('hidden')) {
                        icon.innerHTML = '<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 6h16M4 12h16M4 18h16" />';
                    } else {
                        icon.innerHTML = '<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />';
                    }
                }
            });
        }

        if (mobileMenu && mobileMenuButton) {
            const mobileLinks = mobileMenu.querySelectorAll('a');
            mobileLinks.forEach(link => {
                link.addEventListener('click', () => {
                    mobileMenu.classList.add('hidden');
                    const icon = mobileMenuButton.querySelector('svg');
                    if (icon) {
                        icon.innerHTML = '<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 6h16M4 12h16M4 18h16" />';
                    }
                });
            });
        }

        // Filtros de usuários
        document.getElementById('user-search').addEventListener('input', (e) => {
            this.filters.users.search = e.target.value;
            this.filters.users.page = 1;
            this.filters.users.limit = this.defaultUsersLimit;
            this.debounce(() => this.loadUsers(), 500);
        });

        document.getElementById('user-status-filter').addEventListener('change', (e) => {
            this.filters.users.status = e.target.value;
            this.filters.users.page = 1;
            this.filters.users.limit = this.defaultUsersLimit;
            this.loadUsers();
        });

        document.getElementById('user-role-filter').addEventListener('change', (e) => {
            this.filters.users.role = e.target.value;
            this.filters.users.page = 1;
            this.filters.users.limit = this.defaultUsersLimit;
            this.loadUsers();
        });
        const planFilter = document.getElementById('user-plan-filter');
        if (planFilter) {
            planFilter.addEventListener('change', () => {
                this.loadUsers();
            });
        }

        // Filtros de mentores
        document.getElementById('mentor-search').addEventListener('input', (e) => {
            this.filters.mentors.search = e.target.value;
            this.filters.mentors.page = 1;
            this.filters.mentors.limit = this.defaultMentorsLimit;
            this.debounce(() => this.loadMentores(), 500);
        });

        document.getElementById('mentor-status-filter').addEventListener('change', (e) => {
            this.filters.mentors.status = e.target.value;
            this.filters.mentors.page = 1;
            this.filters.mentors.limit = this.defaultMentorsLimit;
            this.loadMentores();
        });

        document.getElementById('mentor-area-filter').addEventListener('change', (e) => {
            this.filters.mentors.area = e.target.value;
            this.filters.mentors.page = 1;
            this.filters.mentors.limit = this.defaultMentorsLimit;
            this.loadMentores();
        });

        // Filtros de mentorias
        document.getElementById('mentorship-search').addEventListener('input', (e) => {
            this.filters.mentorships.search = e.target.value;
            this.filters.mentorships.page = 1;
            this.filters.mentorships.limit = this.defaultMentorshipsLimit;
            this.debounce(() => this.loadMentorias(), 500);
        });

        document.getElementById('mentorship-status-filter').addEventListener('change', (e) => {
            this.filters.mentorships.status = e.target.value;
            this.filters.mentorships.page = 1;
            this.filters.mentorships.limit = this.defaultMentorshipsLimit;
            this.loadMentorias();
        });

        // Formulários
        document.getElementById('user-form').addEventListener('submit', (e) => this.handleUserSubmit(e));
        document.getElementById('mentor-form').addEventListener('submit', (e) => this.handleMentorSubmit(e));
        document.getElementById('mentorship-form').addEventListener('submit', (e) => this.handleMentorshipSubmit(e));

        const userForm = document.getElementById('user-form');
        if (userForm) {
            userForm.querySelectorAll('input, select, textarea').forEach((field) => {
                const handler = () => {
                    this.clearUserFieldError(field.id);
                    this.updateUserSaveState();
                };
                field.addEventListener('input', handler);
                field.addEventListener('change', handler);
            });
        }

        const mentorForm = document.getElementById('mentor-form');
        if (mentorForm) {
            mentorForm.querySelectorAll('input, select, textarea').forEach((field) => {
                const handler = () => {
                    this.clearMentorFieldError(field.id);
                    this.updateMentorSaveState();
                };
                field.addEventListener('input', handler);
                field.addEventListener('change', handler);
            });
        }

        const mentorshipForm = document.getElementById('mentorship-form');
        if (mentorshipForm) {
            mentorshipForm.querySelectorAll('input, select, textarea').forEach((field) => {
                const handler = () => {
                    this.clearMentorshipFieldError(field.id);
                    this.updateMentorshipSaveState();
                };
                field.addEventListener('input', handler);
                field.addEventListener('change', handler);
            });
        }

        // Fechar modais ao clicar fora
        document.getElementById('user-modal').addEventListener('click', (e) => {
            if (e.target.id === 'user-modal') {
                this.closeUserModal();
            }
        });

        document.getElementById('mentor-modal').addEventListener('click', (e) => {
            if (e.target.id === 'mentor-modal') {
                this.closeMentorModal();
            }
        });

        document.getElementById('mentorship-modal').addEventListener('click', (e) => {
            if (e.target.id === 'mentorship-modal') {
                this.closeMentorshipModal();
            }
        });
    }

    // ADICIONAR ESTE MÉTODO NA CLASSE AdminPanel
    switchSection(sectionId) {
        // Remover classe ativa de todos os itens de navegação
        document.querySelectorAll('.admin-nav-item').forEach(item => {
            item.classList.remove('active', 'text-primary');
            item.classList.add('text-text-main', 'dark:text-white', 'hover:bg-slate-100', 'dark:hover:bg-[#444444]');
        });

        // Adicionar classe ativa ao item clicado
        const activeNav = document.querySelector(`[data-section="${sectionId}"]`);
        if (activeNav) {
            activeNav.classList.add('active', 'text-primary');
            activeNav.classList.remove('text-text-main', 'dark:text-white', 'hover:bg-slate-100', 'dark:hover:bg-[#444444]');
        }

        // Esconder todas as seções
        document.querySelectorAll('.admin-section').forEach(section => {
            section.classList.add('hidden');
        });

        // Mostrar a seção selecionada
        const targetSection = document.getElementById(`${sectionId}-section`);
        if (targetSection) {
            targetSection.classList.remove('hidden');
        }

        this.currentSection = sectionId;

        // Atualizar URL
        window.history.pushState({}, '', `#${sectionId}`);
    }

    // CORREÇÃO: Definir toggleTheme como arrow function para manter o contexto
    toggleTheme = () => {
        const html = document.documentElement;
        if (html.classList.contains('dark')) {
            html.classList.remove('dark');
            localStorage.setItem('theme', 'light');
        } else {
            html.classList.add('dark');
            localStorage.setItem('theme', 'dark');
        }
    }

    debounce(func, wait) {
        clearTimeout(this.debounceTimer);
        this.debounceTimer = setTimeout(func, wait);
    }

    showToast(message, type = 'info') {
        // Remover toasts existentes
        const existingToasts = document.querySelectorAll('.toast-message');
        existingToasts.forEach(toast => toast.remove());

        const toast = document.createElement('div');
        toast.className = `toast-message fixed top-4 right-4 px-4 py-3 rounded-lg shadow-lg z-50 fade-in ${type === 'success' ? 'bg-success text-white' :
            type === 'error' ? 'bg-danger text-white' :
                'bg-primary text-white'
            }`;
        toast.textContent = message;

        document.body.appendChild(toast);

        setTimeout(() => {
            toast.remove();
        }, 4000);
    }

    showLoading(show) {
        const loadingElement = document.getElementById('loading-state');
        const contentElement = document.getElementById('admin-content');
        const accessDeniedElement = document.getElementById('access-denied');

        if (loadingElement) loadingElement.style.display = show ? 'flex' : 'none';
        if (contentElement) contentElement.style.display = show ? 'none' : 'block';
        if (accessDeniedElement) accessDeniedElement.style.display = 'none';
    }

    showContent(show) {
        const contentElement = document.getElementById('admin-content');
        if (contentElement) contentElement.style.display = show ? 'block' : 'none';
    }

    showAccessDenied() {
        this.showLoading(false);
        document.getElementById('access-denied').classList.remove('hidden');
    }

    showError(message) {
        this.showToast(message, 'error');
    }

    // Métodos para funcionalidades
    viewMentorProfile(mentorId) {
        window.open(`../pages/perfilMentor.html?id=${mentorId}`, '_blank');
    }

    viewMentorshipDetails(mentorshipId) {
        this.showToast('Carregando detalhes da mentoria...', 'info');
        this.api.getMentorship(mentorshipId).then(async (result) => {
            if (result.success) {
                const mentorship = result.data.mentorship || result.data;
                await this.loadUsersForMentorship();
                this.openMentorshipModal(mentorship, 'view');
            } else {
                this.showToast('Erro ao carregar detalhes da mentoria', 'error');
            }
        }).catch(() => {
            this.showToast('Erro ao carregar detalhes da mentoria', 'error');
        });
    }
}

// Inicialização
const adminPanel = new AdminPanel();

document.addEventListener('DOMContentLoaded', () => {
    adminPanel.init();
});

// Tema inicial
if (localStorage.getItem('theme') === 'dark' || (!('theme' in localStorage) && window.matchMedia('(prefers-color-scheme: dark)').matches)) {
    document.documentElement.classList.add('dark');
    localStorage.setItem('theme', 'dark');
} else {
    document.documentElement.classList.remove('dark');
    localStorage.setItem('theme', 'light');
}

// Navegação por hash
window.addEventListener('hashchange', () => {
    const hash = window.location.hash.substring(1);
    if (hash && document.querySelector(`[data-section="${hash}"]`)) {
        document.querySelector(`[data-section="${hash}"]`).click();
    }
});

// Carregar seção do hash na URL ao carregar a página
window.addEventListener('load', () => {
    const hash = window.location.hash.substring(1);
    if (hash && document.querySelector(`[data-section="${hash}"]`)) {
        document.querySelector(`[data-section="${hash}"]`).click();
    }
});
