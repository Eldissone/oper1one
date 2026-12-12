class ProfilePage {
  constructor() {
    this.authService = authService;
    this.currentUser = null;
    this.userData = null;
    this.API_BASE = `${BACKEND_URL}/api`;
    this.init();
  }

  async init() {
    try {
      this.showLoading(true);

      // ✅ VERIFICAÇÃO DE AUTENTICAÇÃO
      const isAuthenticated = await this.checkAuthentication();

      if (!isAuthenticated) {
        this.redirectToLogin();
        return;
      }

      // ✅ CARREGAR DADOS DO USUÁRIO
      await this.loadUserData();

      // ✅ ATUALIZAR UI
      this.updateUI();
      this.updateBecomeMentorSection();
      this.setupEventListeners();

      // ✅ ESCONDER LOADING E MOSTRAR CONTEÚDO
      this.showLoading(false);
      this.showContent(true);


    } catch (error) {
      console.error('💥 Erro ao carregar perfil:', error);
      this.showError('Erro ao carregar perfil');
    }
  }

  async checkAuthentication() {
    const token = localStorage.getItem('fin_token');

    if (!token) {
      return false;
    }

    // ✅ USAR O MÉTODO DO AuthService PARA GARANTIR CONSISTÊNCIA
    const profile = await this.authService.getProfile();
    if (!profile.success) {
      return false;
    }

    this.currentUser = profile.data.user;
    return true;
  }

  async loadUserData() {
    try {
      // ✅ USAR A ROTA QUE EXISTE: /api/auth/profile através do authService
      const profile = await this.authService.getProfile();

      if (profile.success) {
        this.userData = {
          user: profile.data.user,
          stats: await this.loadUserStats(),
          activeMentorships: await this.loadActiveMentorships(),
          upcomingSessions: await this.loadUpcomingSessions()
        };
      } else {
        throw new Error('Erro ao carregar dados do perfil');
      }

    } catch (error) {
      console.error('❌ Erro ao carregar dados da API:', error);
      if (typeof window !== 'undefined' && window.USE_MOCKS === true) {
        await this.loadMockData();
        return;
      }

      this.userData = {
        user: this.currentUser,
        stats: {
          mentorships: 0,
          sessions: 0,
          progress: 0,
          rating: 0
        },
        activeMentorships: [],
        upcomingSessions: []
      };
    }
  }

  async loadUserStats() {
    const response = await fetch(`${this.API_BASE}/profile/stats`, {
      headers: this.authService.getAuthHeaders()
    });

    if (!response.ok) {
      throw new Error('Erro ao carregar estatisticas');
    }

    const data = await response.json();
    return data.data || { mentorships: 0, sessions: 0, progress: 0, rating: 0 };
  }


  async loadActiveMentorships() {
    const response = await fetch(`${this.API_BASE}/profile/active-mentorships`, {
      headers: this.authService.getAuthHeaders()
    });

    if (!response.ok) {
      throw new Error('Erro ao carregar mentorias ativas');
    }

    const data = await response.json();
    const mentorships = data.data || [];

    return mentorships.map(mentorship => ({
      title: mentorship.title || 'Mentoria',
      progress: Number(mentorship.progress ?? 0),
      nextSession: mentorship.nextSession || '-',
      mentor: mentorship.partner || 'Mentor',
      mentorAvatar: mentorship.partnerAvatar || null
    }));
  }


  async loadUpcomingSessions() {
    const response = await fetch(`${this.API_BASE}/profile/upcoming-sessions`, {
      headers: this.authService.getAuthHeaders()
    });

    if (!response.ok) {
      throw new Error('Erro ao carregar sessoes');
    }

    const data = await response.json();
    const sessions = data.data || [];

    return sessions.map(session => ({
      title: session.title || 'Sessao',
      date: session.date || '',
      time: session.time || '',
      type: session.type || 'video',
      mentor: session.partner || 'Mentor',
      mentorAvatar: session.partnerAvatar || null
    }));
  }


  async loadMockData() {
    this.userData = {
      user: this.currentUser,
      stats: {
        mentorships: 3,
        sessions: 12,
        progress: 75,
        rating: 4.8
      },
      activeMentorships: [
        {
          id: 1,
          title: 'Análise de Investimentos',
          progress: 60,
          nextSession: '30/10/2024 - 14:00',
          mentor: 'Carlos Mendes',
          mentorAvatar: 'https://images.unsplash.com/photo-1472099645785-5658abf4ff4e?w=150&h=150&fit=crop&crop=face'
        }
      ],
      upcomingSessions: [
        {
          id: 1,
          title: 'Análise de Investimentos',
          date: '30/10/2024',
          time: '14:00',
          type: 'video',
          mentor: 'Carlos Mendes',
          mentorAvatar: 'https://images.unsplash.com/photo-1472099645785-5658abf4ff4e?w=150&h=150&fit=crop&crop=face'
        }
      ]
    };
  }

  // ✅ SISTEMA DE AVATAR COMPLETO (PADRONIZADO)
  updateUI() {
    if (!this.userData) return;

    const user = this.userData.user;
    const stats = this.userData.stats;


    // ✅ ATUALIZAR INFORMAÇÕES BÁSICAS
    const userName = `${user.firstName} ${user.lastName}`;
    const userInitials = (user.firstName?.[0] || 'U') + (user.lastName?.[0] || '');

    document.getElementById('profile-name').textContent = userName;
    document.getElementById('profile-email').textContent = user.email;

    // ✅ ATUALIZAR HEADER COM SISTEMA DE AVATAR PADRONIZADO
    this.updateHeaderInfo(user);

    // ✅ ATUALIZAR AVATAR DO PERFIL (PADRONIZADO)
    this.updateAvatar(user.avatarUrl, user);

    // ✅ FORMATAR DATA DE ENTRADA
    const joinedDate = new Date(user.createdAt || new Date());
    document.getElementById('joined-date').textContent = joinedDate.toLocaleDateString('pt-BR');

    // ✅ ATUALIZAR ESTATÍSTICAS
    document.getElementById('mentorships-count').textContent = stats.mentorships;
    document.getElementById('sessions-count').textContent = stats.sessions;
    document.getElementById('progress-percent').textContent = `${stats.progress}%`;
    document.getElementById('rating').textContent = stats.rating.toFixed(1);

    // ✅ ATUALIZAR MENTORIAS ATIVAS
    this.updateActiveMentorships();

    // ✅ ATUALIZAR PRÓXIMAS SESSÕES
    this.updateUpcomingSessions();

    // ✅ ATUALIZAR INFORMAÇÕES DA CONTA BASEADO NO ROLE
    this.updateAccountInfo();
  }

  // ✅ ATUALIZAR HEADER COM SISTEMA DE AVATAR PADRONIZADO
  updateHeaderInfo(user) {
    const userNameElement = document.getElementById('header-name');
    const userAvatarElement = document.getElementById('header-avatar');

    if (userNameElement) {
      const firstName = user.firstName || user.name || 'Usuário';
      const lastName = user.lastName || '';
      const userName = `${firstName} ${lastName}`.trim();
      userNameElement.textContent = userName;
    }

    // ✅ SISTEMA DE AVATAR NO HEADER PADRONIZADO
    if (userAvatarElement) {
      this.updateHeaderAvatar(user.avatarUrl, user);
    }
  }

  // ✅ SISTEMA DE AVATAR NO HEADER (PADRONIZADO)
  updateHeaderAvatar(avatarUrl, user) {
    const avatarElement = document.getElementById('header-avatar');
    if (!avatarElement) return;

    const userInitials = (user.firstName?.[0] || 'U') + (user.lastName?.[0] || '');


    // 🥇 PRIORIDADE 1: URL do servidor (COM CORREÇÃO DA URL PADRONIZADA)
    if (avatarUrl) {

      // CORREÇÃO PADRONIZADA: Verificar se é uma URL completa ou relativa
      let fullAvatarUrl;

      if (avatarUrl.startsWith('http')) {
        fullAvatarUrl = avatarUrl;
      } else if (avatarUrl.startsWith('/uploads/')) {
        fullAvatarUrl = `${BACKEND_URL}${avatarUrl}`;
      } else if (avatarUrl.startsWith('uploads/')) {
        fullAvatarUrl = `${BACKEND_URL}/${avatarUrl}`;
      } else {
        fullAvatarUrl = `${BACKEND_URL}/uploads/avatars/${avatarUrl}`;
      }


      const testImage = new Image();
      testImage.onload = () => {
        avatarElement.innerHTML = `<img src="${fullAvatarUrl}" alt="Avatar" class="w-8 h-8 rounded-full object-cover">`;
      };

      testImage.onerror = () => {
        avatarElement.innerHTML = `<span class="flex items-center justify-center w-8 h-8 rounded-full bg-primary/20 text-primary font-bold text-sm">${userInitials}</span>`;
      };

      testImage.src = `${fullAvatarUrl}?t=${Date.now()}`;

      // ⏰ TIMEOUT DE SEGURANÇA PADRONIZADO (3s)
      setTimeout(() => {
        if (!testImage.complete) {
          avatarElement.innerHTML = `<span class="flex items-center justify-center w-8 h-8 rounded-full bg-primary/20 text-primary font-bold text-sm">${userInitials}</span>`;
        }
      }, 3000);
      return;
    }

    // 🛡️ FALLBACK FINAL: Iniciais (PADRONIZADO)
    avatarElement.innerHTML = `<span class="flex items-center justify-center w-8 h-8 rounded-full bg-primary/20 text-primary font-bold text-sm">${userInitials}</span>`;
  }

  // ✅ SISTEMA DE AVATAR NO PERFIL (PADRONIZADO)
  updateAvatar(avatarUrl, user) {
    const avatarElement = document.getElementById('profile-avatar');
    if (!avatarElement) return;

    const userInitials = (user.firstName?.[0] || 'U') + (user.lastName?.[0] || '');


    // 🥇 PRIORIDADE 1: URL do servidor (PADRONIZADO)
    if (avatarUrl) {

      // CORREÇÃO PADRONIZADA DA URL
      let fullAvatarUrl;

      if (avatarUrl.startsWith('http')) {
        fullAvatarUrl = avatarUrl;
      } else if (avatarUrl.startsWith('/uploads/')) {
        fullAvatarUrl = `${BACKEND_URL}${avatarUrl}`;
      } else if (avatarUrl.startsWith('uploads/')) {
        fullAvatarUrl = `${BACKEND_URL}/${avatarUrl}`;
      } else {
        fullAvatarUrl = `${BACKEND_URL}/uploads/avatars/${avatarUrl}`;
      }


      const testImage = new Image();
      testImage.onload = () => {
        this.applyAvatarWithEditButton(avatarElement, fullAvatarUrl);
      };

      testImage.onerror = () => {
        this.applyInitialsWithAddButton(avatarElement, userInitials);
      };

      testImage.src = `${fullAvatarUrl}?t=${Date.now()}`;

      setTimeout(() => {
        if (!testImage.complete) {
          this.applyInitialsWithAddButton(avatarElement, userInitials);
        }
      }, 3000);
      return;
    }

    // 🛡️ FALLBACK FINAL: Iniciais (PADRONIZADO)
    this.applyInitialsWithAddButton(avatarElement, userInitials);
  }

  // ✅ APLICAR AVATAR COM BOTÃO DE EDITAR (PADRONIZADO - ícones FontAwesome)
  applyAvatarWithEditButton(avatarElement, avatarUrl) {
    avatarElement.innerHTML = `
      <div class="relative">
        <img src="${avatarUrl}" alt="Avatar" class="w-24 h-24 rounded-full object-cover shadow-lg" 
             onerror="window.profilePage.fallbackToInitials()">
        <div class="absolute bottom-0 right-0 w-8 h-8 bg-primary rounded-full flex items-center justify-center cursor-pointer hover:bg-orange-600 transition-colors" id="edit-avatar-btn">
          <i class="fas fa-edit text-white text-xs"></i>
        </div>
      </div>
    `;
  }

  // ✅ APLICAR INICIAIS COM BOTÃO DE ADICIONAR (PADRONIZADO - ícones FontAwesome)
  applyInitialsWithAddButton(avatarElement, initials) {
    avatarElement.innerHTML = `
      <div class="relative">
        <div class="w-24 h-24 rounded-full bg-gradient-to-br from-primary to-orange-400 flex items-center justify-center text-white text-2xl font-bold shadow-lg">
          ${initials}
        </div>
        <div class="absolute bottom-0 right-0 w-8 h-8 bg-primary rounded-full flex items-center justify-center cursor-pointer hover:bg-orange-600 transition-colors" id="add-avatar-btn">
          <i class="fas fa-plus text-white text-xs"></i>
        </div>
      </div>
    `;
  }

  // ✅ FALLBACK PARA INICIAIS (PADRONIZADO)
  fallbackToInitials() {
    const user = this.userData.user;
    const userInitials = (user.firstName?.[0] || 'U') + (user.lastName?.[0] || '');
    const avatarElement = document.getElementById('profile-avatar');
    if (avatarElement) {
      this.applyInitialsWithAddButton(avatarElement, userInitials);
    }
  }

  // ✅ SISTEMA DE UPLOAD DE AVATAR (BASE64 + SERVIDOR) - MANTIDO
  openAvatarOptions() {
    const modal = document.getElementById('avatar-modal');
    if (modal) {
      modal.classList.remove('hidden');
    }
  }

  closeAvatarModal() {
    const modal = document.getElementById('avatar-modal');
    if (modal) {
      modal.classList.add('hidden');
    }
  }

  // ✅ INICIAR UPLOAD DE ARQUIVO - VERSÃO BASE64 (PADRONIZADO)
  startUpload() {
    const fileInput = document.createElement('input');
    fileInput.type = 'file';
    fileInput.accept = 'image/*';
    fileInput.style.display = 'none';

    fileInput.onchange = async (e) => {
      const file = e.target.files[0];
      if (!file) return;

      try {
        const result = await this.uploadAvatar(file);
        this.applyServerAvatar(result);
        this.showSuccess('Foto de perfil atualizada com sucesso!');
      } catch (error) {
        this.showError(error.message || 'Erro ao atualizar a foto de perfil');
      }
    };

    document.body.appendChild(fileInput);
    fileInput.click();
    document.body.removeChild(fileInput);
    this.closeAvatarModal();
  }

  // ✅ CONVERTER ARQUIVO PARA BASE64 (PADRONIZADO)
  fileToBase64(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = (e) => resolve(e.target.result);
      reader.onerror = (e) => reject(new Error('Erro ao ler arquivo'));
      reader.readAsDataURL(file);
    });
  }

  // ✅ SALVAR AVATAR COMO BASE64 (PADRONIZADO)
  saveAvatarAsBase64(base64Image) {
    console.warn('Salvamento local de avatar desativado. Use upload para o servidor.');
  }

  // ✅ UPLOAD PARA SERVIDOR (OPCIONAL) - MANTIDO
  async uploadAvatar(file) {
    try {
      if (file.size > 5 * 1024 * 1024) {
        throw new Error('A imagem deve ter menos de 5MB');
      }

      if (!file.type.startsWith('image/')) {
        throw new Error('Por favor, selecione apenas arquivos de imagem');
      }


      const formData = new FormData();
      formData.append('avatar', file);

      const token = localStorage.getItem('fin_token');

      const response = await fetch(`${this.API_BASE}/upload/avatar`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${token}`
        },
        body: formData
      });

      if (!response.ok) {
        throw new Error(`Erro ${response.status} no servidor`);
      }

      const result = await response.json();

      if (result.success) {
        return result;
      } else {
        throw new Error(result.error || 'Erro ao processar upload');
      }

    } catch (error) {
      throw error;
    }
  }

  // ✅ APLICAR AVATAR RETORNADO PELO SERVIDOR (FONTE: BANCO DE DADOS)
  applyServerAvatar(result) {
    const avatarUrl = result?.data?.avatarUrl || result?.data?.user?.avatarUrl;
    if (!avatarUrl) {
      throw new Error('Avatar do servidor nao retornado');
    }

    if (this.userData?.user) {
      this.userData.user.avatarUrl = avatarUrl;
    }
    if (this.currentUser) {
      this.currentUser.avatarUrl = avatarUrl;
    }

    const user = this.userData?.user || this.currentUser;
    if (user) {
      localStorage.setItem('fin_user', JSON.stringify(user));
      localStorage.removeItem('user_avatar_base64');
      localStorage.removeItem('user_avatar');
      window.dispatchEvent(new Event('authChange'));
    }

    this.updateAvatar(avatarUrl, user || {});
    this.updateHeaderAvatar(avatarUrl, user || {});
  }

  // ✅ USAR AVATAR DE EXEMPLO (PADRONIZADO)
  async useSampleAvatar() {
    const sampleAvatars = [
      'https://images.unsplash.com/photo-1472099645785-5658abf4ff4e?w=150&h=150&fit=crop&crop=face',
      'https://images.unsplash.com/photo-1494790108755-2616b612b786?w=150&h=150&fit=crop&crop=face',
      'https://images.unsplash.com/photo-1507003211169-0a1dd7228f2d?w=150&h=150&fit=crop&crop=face',
      'https://images.unsplash.com/photo-1500648767791-00dcc994a43e?w=150&h=150&fit=crop&crop=face',
      'https://images.unsplash.com/photo-1534751516642-a1af1ef26a56?w=150&h=150&fit=crop&crop=face'
    ];

    const randomAvatar = sampleAvatars[Math.floor(Math.random() * sampleAvatars.length)];

    try {
      const response = await fetch(randomAvatar);
      const blob = await response.blob();
      const file = new File([blob], `avatar-${Date.now()}.jpg`, { type: blob.type || 'image/jpeg' });
      const result = await this.uploadAvatar(file);
      this.applyServerAvatar(result);
      this.showSuccess('Foto de perfil atualizada com sucesso!');
      this.closeAvatarModal();
    } catch (error) {
      this.showError('Erro ao atualizar a foto de perfil');
    }
  }

  // ✅ CONVERTER BLOB PARA BASE64 (PADRONIZADO)
  blobToBase64(blob) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = (e) => resolve(e.target.result);
      reader.onerror = (e) => reject(new Error('Erro ao converter imagem'));
      reader.readAsDataURL(blob);
    });
  }

  // ✅ USAR AVATAR POR URL (PADRONIZADO)
  async useUrlAvatar() {
    const urlInput = document.getElementById('avatar-url');
    const url = urlInput?.value.trim();

    if (!url) {
      this.showError('Por favor, insira uma URL valida');
      return;
    }

    try {
      new URL(url);

      const response = await fetch(url);
      const blob = await response.blob();
      const file = new File([blob], `avatar-${Date.now()}.jpg`, { type: blob.type || 'image/jpeg' });
      const result = await this.uploadAvatar(file);
      this.applyServerAvatar(result);
      this.showSuccess('Foto de perfil atualizada com sucesso!');
      this.closeAvatarModal();
    } catch (error) {
      this.showError('URL invalida ou nao foi possivel carregar a imagem');
    }
  }

  // ✅ SALVAR AVATAR LOCALMENTE (FALLBACK PADRONIZADO)
  saveAvatarLocally(avatarUrl) {
    console.warn('Salvamento local de avatar desativado. Use upload para o servidor.');
  }

  updateActiveMentorships() {
    const container = document.getElementById('active-mentorships');

    if (!this.userData.activeMentorships || this.userData.activeMentorships.length === 0) {
      return;
    }

    container.innerHTML = this.userData.activeMentorships.map(mentorship => `
          <div class="bg-slate-50 dark:bg-slate-800 rounded-lg p-4 border border-slate-200 dark:border-slate-700">
            <div class="flex justify-between items-start mb-3">
              <div class="flex-1">
                <div class="flex items-center mb-2">
                  ${mentorship.mentorAvatar ? `
                    <img src="${mentorship.mentorAvatar}" alt="${mentorship.mentor}" class="w-6 h-6 rounded-full mr-2">
                  ` : ''}
                  <h3 class="font-bold text-text-main dark:text-white">${mentorship.title}</h3>
                </div>
                <p class="text-sm text-slate-600 dark:text-slate-400 mb-2">Com ${mentorship.mentor}</p>
                <div class="flex items-center text-sm text-slate-500 dark:text-slate-400">
                  <span class="material-symbols-outlined text-sm mr-1">schedule</span>
                  Próxima: ${mentorship.nextSession}
                </div>
              </div>
              <span class="text-lg font-bold text-primary bg-primary/10 px-3 py-1 rounded-full">${mentorship.progress}%</span>
            </div>
            <div class="w-full bg-slate-200 dark:bg-slate-700 rounded-full h-2">
              <div class="bg-primary h-2 rounded-full transition-all duration-500" style="width: ${mentorship.progress}%"></div>
            </div>
          </div>
        `).join('');
  }

  updateUpcomingSessions() {
    const container = document.getElementById('upcoming-sessions');

    if (!this.userData.upcomingSessions || this.userData.upcomingSessions.length === 0) {
      return;
    }

    container.innerHTML = this.userData.upcomingSessions.map(session => `
          <div class="bg-slate-50 dark:bg-slate-800 rounded-lg p-4 border border-slate-200 dark:border-slate-700">
            <div class="flex justify-between items-start">
              <div class="flex-1">
                <div class="flex items-center mb-2">
                  ${session.mentorAvatar ? `
                    <img src="${session.mentorAvatar}" alt="${session.mentor}" class="w-6 h-6 rounded-full mr-2">
                  ` : ''}
                  <h3 class="font-bold text-text-main dark:text-white">${session.title}</h3>
                </div>
                <p class="text-sm text-slate-600 dark:text-slate-400 mb-2">${session.mentor}</p>
                <div class="flex items-center text-sm text-slate-500 dark:text-slate-400 mb-1">
                  <span class="material-symbols-outlined text-sm mr-1">calendar_today</span>
                  ${session.date} às ${session.time}
                </div>
                <div class="flex items-center text-sm text-slate-500 dark:text-slate-400">
                  <span class="material-symbols-outlined text-sm mr-1">${session.type === 'video' ? 'videocam' : 'location_on'}</span>
                  ${session.type === 'video' ? 'Videochamada' : 'Presencial'}
                </div>
              </div>
              <button class="bg-primary text-white px-4 py-2 rounded-lg text-sm font-medium hover:bg-opacity-90 transition-colors whitespace-nowrap">
                Entrar
              </button>
            </div>
          </div>
        `).join('');
  }

  updateAccountInfo() {
    const user = this.userData.user;
    const planElement = document.getElementById('account-plan');
    const statusElement = document.getElementById('account-status');

    if (planElement) {
      planElement.textContent = user.role === 'mentor' ? 'Mentor' :
        user.role === 'premium' ? 'Premium' : 'Básico';
    }

    if (statusElement) {
      statusElement.textContent = user.status === 'active' ? 'Ativo' : 'Inativo';
    }
  }

  setupEventListeners() {
    // Logout
    const logoutBtn = document.getElementById('logout-btn');
    if (logoutBtn) {
      logoutBtn.addEventListener('click', () => {
        if (confirm('Tem certeza que deseja sair?')) {
          this.authService.logout();
        }
      });
    }

    const logoutBtnMobile = document.getElementById('logout-btn-mobile');
    if (logoutBtnMobile) {
      logoutBtnMobile.addEventListener('click', () => {
        if (confirm('Tem certeza que deseja sair?')) {
          this.authService.logout();
        }
      });
    }

    // Tema
    const themeToggle = document.getElementById('theme-toggle');
    const themeToggleBtn = document.getElementById('theme-toggle-btn');

    if (themeToggle) {
      themeToggle.addEventListener('click', () => this.toggleTheme());
    }
    if (themeToggleBtn) {
      themeToggleBtn.addEventListener('click', () => this.toggleTheme());
    }

    // Compartilhar
    const shareBtn = document.getElementById('share-profile-btn');
    const closeShareModalBtn = document.getElementById('close-share-modal');

    if (shareBtn) {
      shareBtn.addEventListener('click', () => {
        this.openShareModal();
      });
    }
    if (closeShareModalBtn) {
      closeShareModalBtn.addEventListener('click', () => {
        this.closeShareModal();
      });
    }

    // Avatar
    document.addEventListener('click', (e) => {
      if (e.target.closest('#edit-avatar-btn') || e.target.closest('#add-avatar-btn')) {
        this.openAvatarOptions();
      }
    });

    const closeAvatarModalBtn = document.getElementById('close-avatar-modal');
    const startUploadBtn = document.getElementById('start-upload');
    const useSampleBtn = document.getElementById('use-sample-avatar');
    const useUrlBtn = document.getElementById('use-url-avatar');
    const becomeMentorBtn = document.getElementById('become-mentor-btn');
    const copyLinkBtn = document.getElementById('copy-profile-link');

    if (closeAvatarModalBtn) {
      closeAvatarModalBtn.addEventListener('click', () => {
        this.closeAvatarModal();
      });
    }

    if (startUploadBtn) {
      startUploadBtn.addEventListener('click', () => {
        this.startUpload();
      });
    }

    if (useSampleBtn) {
      useSampleBtn.addEventListener('click', () => {
        this.useSampleAvatar();
      });
    }

    if (useUrlBtn) {
      useUrlBtn.addEventListener('click', () => {
        this.useUrlAvatar();
      });
    }

    if (becomeMentorBtn) {
      becomeMentorBtn.addEventListener('click', () => {
        if (this.userData.user.role === 'mentor') return;
        this.openMentorApplicationModal();
      });
    }

    // Compartilhamento por plataforma
    document.querySelectorAll('[data-platform]').forEach(button => {
      button.addEventListener('click', (e) => {
        const platform = e.target.closest('button').dataset.platform;
        this.shareOnPlatform(platform);
      });
    });

    // Copiar link
    if (copyLinkBtn) {
      copyLinkBtn.addEventListener('click', () => {
        this.copyProfileLink();
      });
    }
  }

  updateBecomeMentorSection() {
    const section = document.getElementById('become-mentor-section');
    if (!section) return;
    const isMentor = this.userData?.user?.role === 'mentor';
    section.classList.toggle('hidden', Boolean(isMentor));
  }

  async fetchMentorApplication() {
    try {
      const response = await fetch(`${this.API_BASE}/mentor-applications/me`, {
        headers: this.authService.getAuthHeaders()
      });
      if (!response.ok) return null;
      const result = await response.json();
      return result?.success ? result.data : null;
    } catch (error) {
      return null;
    }
  }

  closeMentorApplicationModal() {
    const existing = document.getElementById('mentor-application-modal');
    if (existing) existing.remove();
  }

  openMentorApplicationModal() {
    this.closeMentorApplicationModal();

    const modal = document.createElement('div');
    modal.id = 'mentor-application-modal';
    modal.className = 'fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4';
    modal.innerHTML = `
      <div class="bg-white dark:bg-[#333333] rounded-xl p-6 w-full max-w-2xl shadow-lg">
        <div class="flex items-center justify-between mb-4">
          <h3 class="text-xl font-bold text-text-main dark:text-white">Candidatura a Mentor</h3>
          <button type="button" id="close-mentor-application" class="text-slate-500 hover:text-slate-700 dark:text-slate-300 dark:hover:text-white">
            <span class="material-symbols-outlined">close</span>
          </button>
        </div>

        <div id="mentor-application-status" class="hidden mb-4 rounded-lg border border-slate-200 dark:border-slate-600 p-3 text-sm"></div>

        <form id="mentor-application-form" class="space-y-4">
          <div>
            <label class="block text-sm font-medium text-text-main dark:text-white mb-2">Especialização</label>
            <input id="mentor-application-specialization" type="text" required minlength="2" maxlength="200"
              class="w-full px-3 py-2 border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-800 text-text-main dark:text-white focus:outline-none focus:ring-2 focus:ring-primary">
          </div>

          <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label class="block text-sm font-medium text-text-main dark:text-white mb-2">Anos de experiência</label>
              <input id="mentor-application-experience" type="number" min="0" max="60"
                class="w-full px-3 py-2 border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-800 text-text-main dark:text-white focus:outline-none focus:ring-2 focus:ring-primary">
            </div>
            <div>
              <label class="block text-sm font-medium text-text-main dark:text-white mb-2">LinkedIn (opcional)</label>
              <input id="mentor-application-linkedin" type="url" maxlength="500" placeholder="https://linkedin.com/in/..."
                class="w-full px-3 py-2 border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-800 text-text-main dark:text-white focus:outline-none focus:ring-2 focus:ring-primary">
            </div>
          </div>

          <div>
            <label class="block text-sm font-medium text-text-main dark:text-white mb-2">Motivação</label>
            <textarea id="mentor-application-motivation" required minlength="20" maxlength="2000" rows="5"
              class="w-full px-3 py-2 border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-800 text-text-main dark:text-white focus:outline-none focus:ring-2 focus:ring-primary"
              placeholder="Conte por que você quer ser mentor e como pode ajudar..."></textarea>
          </div>

          <div>
            <label class="block text-sm font-medium text-text-main dark:text-white mb-2">Portfólio/Site (opcional)</label>
            <input id="mentor-application-portfolio" type="url" maxlength="500" placeholder="https://..."
              class="w-full px-3 py-2 border border-slate-300 dark:border-slate-600 rounded-lg bg-white dark:bg-slate-800 text-text-main dark:text-white focus:outline-none focus:ring-2 focus:ring-primary">
          </div>

          <div class="flex items-center justify-end gap-3 pt-2">
            <button type="button" id="cancel-mentor-application"
              class="px-4 py-2 border border-slate-300 dark:border-slate-600 rounded-lg text-text-main dark:text-white hover:bg-slate-50 dark:hover:bg-slate-700 transition-colors">
              Cancelar
            </button>
            <button type="submit" id="submit-mentor-application"
              class="px-4 py-2 bg-primary text-white rounded-lg font-medium hover:bg-orange-600 transition-colors">
              Enviar
            </button>
          </div>
        </form>
      </div>
    `;

    document.body.appendChild(modal);

    const closeBtn = document.getElementById('close-mentor-application');
    const cancelBtn = document.getElementById('cancel-mentor-application');
    const form = document.getElementById('mentor-application-form');
    const statusBox = document.getElementById('mentor-application-status');

    const close = () => this.closeMentorApplicationModal();
    if (closeBtn) closeBtn.addEventListener('click', close);
    if (cancelBtn) cancelBtn.addEventListener('click', close);

    modal.addEventListener('click', (e) => {
      if (e.target === modal) close();
    });

    this.fetchMentorApplication().then((application) => {
      if (!application) return;
      if (application.status === 'pending') {
        statusBox.className = 'mb-4 rounded-lg border border-amber-200 dark:border-amber-500/40 bg-amber-50 dark:bg-amber-500/10 p-3 text-sm text-amber-800 dark:text-amber-200';
        statusBox.textContent = 'Você já tem uma candidatura pendente. Aguarde a avaliação do administrador.';
        statusBox.classList.remove('hidden');
        const submitBtn = document.getElementById('submit-mentor-application');
        if (submitBtn) submitBtn.disabled = true;
        return;
      }
      if (application.status === 'approved') {
        statusBox.className = 'mb-4 rounded-lg border border-emerald-200 dark:border-emerald-500/40 bg-emerald-50 dark:bg-emerald-500/10 p-3 text-sm text-emerald-800 dark:text-emerald-200';
        statusBox.textContent = 'Sua candidatura foi aprovada. Recarregue a página para ver o acesso de mentor.';
        statusBox.classList.remove('hidden');
        const submitBtn = document.getElementById('submit-mentor-application');
        if (submitBtn) submitBtn.disabled = true;
      }
      if (application.status === 'rejected') {
        statusBox.className = 'mb-4 rounded-lg border border-red-200 dark:border-red-500/40 bg-red-50 dark:bg-red-500/10 p-3 text-sm text-red-800 dark:text-red-200';
        statusBox.textContent = 'Sua candidatura foi rejeitada. Você pode enviar uma nova candidatura.';
        statusBox.classList.remove('hidden');
      }
    });

    if (form) {
      form.addEventListener('submit', async (e) => {
        e.preventDefault();
        const submitBtn = document.getElementById('submit-mentor-application');
        if (submitBtn) submitBtn.disabled = true;

        const specialization = document.getElementById('mentor-application-specialization')?.value?.trim();
        const experienceYears = document.getElementById('mentor-application-experience')?.value;
        const linkedinUrl = document.getElementById('mentor-application-linkedin')?.value?.trim();
        const portfolioUrl = document.getElementById('mentor-application-portfolio')?.value?.trim();
        const motivation = document.getElementById('mentor-application-motivation')?.value?.trim();

        try {
          const response = await fetch(`${this.API_BASE}/mentor-applications`, {
            method: 'POST',
            headers: {
              ...this.authService.getAuthHeaders(),
              'Content-Type': 'application/json'
            },
            body: JSON.stringify({
              specialization,
              experienceYears: experienceYears === '' ? null : Number(experienceYears),
              linkedinUrl: linkedinUrl || null,
              portfolioUrl: portfolioUrl || null,
              motivation
            })
          });

          const result = await response.json().catch(() => ({}));
          if (!response.ok) {
            const message = result?.message || 'Erro ao enviar candidatura';
            this.showError(message);
            if (submitBtn) submitBtn.disabled = false;
            return;
          }

          this.showSuccess(result?.message || 'Candidatura enviada');
          this.closeMentorApplicationModal();
        } catch (error) {
          this.showError('Erro ao enviar candidatura');
          if (submitBtn) submitBtn.disabled = false;
        }
      });
    }
  }

  getPublicProfileState() {
    const user = this.userData?.user || this.currentUser || {};
    const defaultShort = user.id ? user.id.toString(36) : '';
    return {
      username: user.username || '',
      shortCode: user.publicShortCode || defaultShort || '',
      isPublic: Boolean(user.isPublic)
    };
  }

  buildPublicUrl(username) {
    if (!username) return `${window.location.origin}/perfil`;
    return `${window.location.origin}/@${username}`;
  }

  buildShortUrl(code) {
    if (!code) return '';
    return `${window.location.origin}/p/${code}`;
  }

  async fetchShareToken() {
    try {
      const response = await fetch(`${this.API_BASE}/public/share-token`, {
        method: 'POST',
        headers: this.authService.getAuthHeaders()
      });
      if (!response.ok) return null;
      const result = await response.json();
      return result.data?.token || null;
    } catch (error) {
      console.warn('Erro ao gerar token seguro:', error);
      return null;
    }
  }

  async fetchPreviewToken() {
    try {
      const response = await fetch(`${this.API_BASE}/public/preview-token`, {
        method: 'POST',
        headers: this.authService.getAuthHeaders()
      });
      if (!response.ok) return null;
      const result = await response.json();
      return result.data?.token || null;
    } catch (error) {
      console.warn('Erro ao gerar preview token:', error);
      return null;
    }
  }

  async getShareLinks() {
    const { username, shortCode, isPublic } = this.getPublicProfileState();
    const profileUrl = this.buildPublicUrl(username);
    const shortUrl = shortCode ? this.buildShortUrl(shortCode) : '';

    const shareToken = await this.fetchShareToken();
    if (shareToken) {
      const secureUrl = `${window.location.origin}/s/${shareToken}`;
      return {
        profileUrl,
        shortUrl: isPublic ? shortUrl : '',
        shareUrl: secureUrl,
        isPublic: Boolean(isPublic),
        hasUsername: true,
        previewToken: null,
        shareToken,
        secure: true
      };
    }

    if (!username) {
      return {
        profileUrl,
        shortUrl: '',
        shareUrl: profileUrl,
        isPublic: false,
        hasUsername: false,
        previewToken: null,
        shareToken: null,
        secure: false
      };
    }

    if (isPublic) {
      return {
        profileUrl,
        shortUrl,
        shareUrl: shortUrl || profileUrl,
        isPublic: true,
        hasUsername: true,
        previewToken: null,
        shareToken: null,
        secure: false
      };
    }

    const previewToken = await this.fetchPreviewToken();
    const previewUrl = previewToken ? `${profileUrl}?preview_token=${previewToken}` : profileUrl;
    return {
      profileUrl,
      shortUrl: '',
      shareUrl: previewUrl,
      isPublic: false,
      hasUsername: true,
      previewToken,
      shareToken: null,
      secure: false
    };
  }

  async openShareModal() {
    const modal = document.getElementById('share-modal');
    const profileLink = document.getElementById('profile-link');
    const shortLink = document.getElementById('profile-short-link');
    const status = document.getElementById('share-profile-status');
    const profileLabel = document.getElementById('profile-link-label');
    const shortLabel = document.getElementById('profile-short-link-label');

    if (modal) {
      modal.classList.remove('hidden');
    }

    const links = await this.getShareLinks();
    if (profileLink) {
      profileLink.textContent = links.profileUrl;
    }
    if (shortLink) {
      shortLink.textContent = links.shortUrl || '-';
    }

    if (profileLabel) {
      if (links.secure) {
        profileLabel.textContent = 'Link seguro';
      } else {
        profileLabel.textContent = links.isPublic ? 'Link Público' : 'Link de preview';
      }
    }
    if (shortLabel) {
      shortLabel.textContent = 'Link curto';
    }

    if ((links.secure || links.previewToken) && profileLink) {
      profileLink.textContent = links.shareUrl;
    }

    if (status) {
      if (!links.hasUsername) {
        status.textContent = 'Defina um username em Configura??es para ativar o link Público.';
      } else if (links.secure) {
        status.textContent = 'Link seguro pronto para partilha.';
      } else if (links.isPublic) {
        status.textContent = 'Seu perfil est? Público.';
      } else if (links.previewToken) {
        status.textContent = 'Perfil privado: link de preview gerado.';
      } else {
        status.textContent = 'Perfil privado: Não foi poss?vel gerar preview.';
      }
    }
  }

  closeShareModal() {
    const modal = document.getElementById('share-modal');
    if (modal) {
      modal.classList.add('hidden');
    }
  }

  async shareOnPlatform(platform) {
    const links = await this.getShareLinks();
    const shareUrl = encodeURIComponent(links.shareUrl);
    const user = this.userData?.user || this.currentUser || {};
    const fullName = `${user.firstName || ''} ${user.lastName || ''}`.trim();
    const message = fullName ? `Conhe?a ${fullName} na Oper1One Mentoria!` : 'Confira meu perfil na Oper1One Mentoria!';
    const text = encodeURIComponent(message);

    const urls = {
      whatsapp: `https://wa.me/?text=${text} ${shareUrl}`,
      linkedin: `https://www.linkedin.com/sharing/share-offsite/?url=${shareUrl}`,
      facebook: `https://www.facebook.com/sharer/sharer.php?u=${shareUrl}`,
      twitter: `https://twitter.com/intent/tweet?text=${text}&url=${shareUrl}`
    };

    if (urls[platform]) {
      window.open(urls[platform], '_blank', 'width=600,height=400');
    }
  }

  async copyProfileLink() {
    const links = await this.getShareLinks();
    try {
      await navigator.clipboard.writeText(links.shareUrl);
      this.showSuccess('Link copiado para a ?rea de transfer?ncia!');
    } catch (error) {
      this.showError('Erro ao copiar link');
    }
  }

  showLoading(show) {
    const loadingElement = document.getElementById('loading-state');
    if (loadingElement) {
      loadingElement.style.display = show ? 'flex' : 'none';
    }
  }

  showContent(show) {
    const contentElement = document.getElementById('profile-content');
    if (contentElement) {
      contentElement.style.display = show ? 'block' : 'none';
    }
  }

  showSuccess(message) {
    this.showNotification(message, 'success');
  }

  showError(message) {
    this.showNotification(message, 'error');
  }

  showInfo(message) {
    this.showNotification(message, 'info');
  }

  showNotification(message, type = 'info') {
    const colors = {
      success: 'bg-green-500 text-white',
      error: 'bg-red-500 text-white',
      info: 'bg-primary text-white'
    };

    const icons = {
      success: 'fas fa-check-circle',
      error: 'fas fa-exclamation-circle',
      info: 'fas fa-info-circle'
    };

    const notification = document.createElement('div');
    notification.className = `fixed top-4 right-4 ${colors[type]} p-4 rounded-lg shadow-lg z-50 animate-fade-in`;
    notification.innerHTML = `
      <div class="flex items-center">
        <i class="${icons[type]} mr-2"></i>
        <span>${message}</span>
      </div>
    `;

    document.body.appendChild(notification);

    setTimeout(() => {
      if (notification.parentNode) {
        notification.parentNode.removeChild(notification);
      }
    }, 5000);
  }

  redirectToLogin() {
    window.location.href = '/login';
  }

  toggleTheme() {
    const html = document.documentElement;
    if (html.classList.contains('dark')) {
      html.classList.remove('dark');
      localStorage.setItem('theme', 'light');
    } else {
      html.classList.add('dark');
      localStorage.setItem('theme', 'dark');
    }
  }
}

// ✅ INICIALIZAÇÃO
document.addEventListener('DOMContentLoaded', () => {
  window.profilePage = new ProfilePage();
});

// ✅ TEMA INICIAL
if (localStorage.getItem('theme') === 'dark') {
  document.documentElement.classList.add('dark');
} else {
  document.documentElement.classList.remove('dark');
  localStorage.setItem('theme', 'light');
}

// ✅ ANIMAÇÃO CSS
const style = document.createElement('style');
style.textContent = `
  @keyframes fade-in {
    from { opacity: 0; transform: translateY(-10px); }
    to { opacity: 1; transform: translateY(0); }
  }
  .animate-fade-in {
    animation: fade-in 0.3s ease-out;
  }
`;
document.head.appendChild(style);
