class ConfigPage {
    constructor() {
        this.authService = authService;
        this.currentUser = null;
        this.currentTab = 'personal';
        this.currentAvatar = null;
        this.API_BASE = `${BACKEND_URL}/api`;
        this.init();
    }

    async init() {
        try {
            this.showLoading(true);

            // ✅ VERIFICAÇÃO DE AUTENTICAÇÃO
            const isAuthenticated = await this.checkAuth();

            if (!isAuthenticated) {
                this.redirectToLogin();
                return;
            }

            // ✅ CARREGAR DADOS DO USUÁRIO
            await this.loadUserData();
            await this.loadPublicAnalytics();
            this.setupTabNavigation();
            this.setupEventListeners();
            this.setupFormHandlers();
            this.setupPasswordValidation();
            await this.loadPreferences();
            
            // ✅ CONFIGURAR EVENTOS DE AVATAR PADRONIZADOS
            this.setupAvatarListeners();

            this.showLoading(false);
            this.showContent(true);

        } catch (error) {
            console.error('💥 Erro na página de configurações:', error);
            this.showError('Erro ao carregar configurações');
        }
    }

    // ✅ CONFIGURAR EVENTOS DE AVATAR (PADRONIZADO)
    setupAvatarListeners() {
        // Botão para abrir modal de avatar
        const avatarPreview = document.getElementById('avatar-preview');
        if (avatarPreview) {
            avatarPreview.addEventListener('click', (e) => {
                if (e.target.closest('#edit-avatar-btn') || e.target.closest('#add-avatar-btn')) {
                    this.openAvatarOptions();
                }
            });
        }

        // Botões do modal de avatar
        const closeModalBtn = document.getElementById('close-avatar-modal');
        const startUploadBtn = document.getElementById('start-upload');
        const useSampleBtn = document.getElementById('use-sample-avatar');
        const useUrlBtn = document.getElementById('use-url-avatar');
        const removeAvatarBtn = document.getElementById('remove-avatar-btn');
        const saveAvatarBtn = document.getElementById('save-avatar-btn');

        if (closeModalBtn) {
            closeModalBtn.addEventListener('click', () => {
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

        if (removeAvatarBtn) {
            removeAvatarBtn.addEventListener('click', () => {
                this.removeAvatar();
            });
        }

        if (saveAvatarBtn) {
            saveAvatarBtn.addEventListener('click', () => {
                this.saveAvatar();
            });
        }

        // Fechar modal ao clicar fora
        const avatarModal = document.getElementById('avatar-modal');
        if (avatarModal) {
            avatarModal.addEventListener('click', (e) => {
                if (e.target.id === 'avatar-modal') {
                    this.closeAvatarModal();
                }
            });
        }
    }

    // ✅ ABRIR MODAL DE OPÇÕES DE AVATAR (PADRONIZADO)
    openAvatarOptions() {
        const avatarModal = document.getElementById('avatar-modal');
        if (avatarModal) {
            avatarModal.classList.remove('hidden');
        }
    }

    // ✅ FECHAR MODAL DE AVATAR (PADRONIZADO)
    closeAvatarModal() {
        const avatarModal = document.getElementById('avatar-modal');
        if (avatarModal) {
            avatarModal.classList.add('hidden');
        }
    }

    // ✅ INICIAR UPLOAD DE ARQUIVO - VERSÃO BASE64 (PADRONIZADO)
    async startUpload() {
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
                this.showNotification('Foto de perfil atualizada com sucesso!', 'success');
                this.closeAvatarModal();
            } catch (error) {
                this.showNotification(error.message || 'Erro ao atualizar a foto de perfil', 'error');
            }
        };

        document.body.appendChild(fileInput);
        fileInput.click();
        document.body.removeChild(fileInput);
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

    // ✅ CONVERTER BLOB PARA BASE64 (PADRONIZADO)
    blobToBase64(blob) {
        return new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onload = (e) => resolve(e.target.result);
            reader.onerror = (e) => reject(new Error('Erro ao converter imagem'));
            reader.readAsDataURL(blob);
        });
    }

    // ✅ UPLOAD PARA SERVIDOR (OPCIONAL - PADRONIZADO)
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
                
                // Atualizar URL do avatar no usuário
                if (result.data && result.data.avatarUrl) {
                    this.currentUser.avatarUrl = result.data.avatarUrl;
                    
                    // Atualizar localmente também
                    localStorage.setItem('fin_user', JSON.stringify(this.currentUser));
                }
                
                return result;
            } else {
                throw new Error(result.error || 'Erro ao processar upload');
            }

        } catch (error) {
            throw error;
        }
    }

    // ? APLICAR AVATAR RETORNADO PELO SERVIDOR (FONTE: BANCO DE DADOS)
    applyServerAvatar(result) {
        const avatarUrl = result?.data?.avatarUrl || result?.data?.user?.avatarUrl;
        if (!avatarUrl) {
            throw new Error('Avatar do servidor nao retornado');
        }

        if (this.currentUser) {
            this.currentUser.avatarUrl = avatarUrl;
            localStorage.setItem('fin_user', JSON.stringify(this.currentUser));
            localStorage.removeItem('user_avatar_base64');
            localStorage.removeItem('user_avatar');
            window.dispatchEvent(new Event('authChange'));
        }

        this.currentAvatar = null;
        this.updateAvatar(avatarUrl, this.currentUser || {});
        this.updateAvatarPreview(avatarUrl, this.currentUser || {});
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
            this.showNotification('Foto de perfil atualizada com sucesso!', 'success');
            this.closeAvatarModal();
        } catch (error) {
            this.showNotification('Erro ao atualizar a foto de perfil', 'error');
        }
    }

    // ✅ USAR AVATAR POR URL (PADRONIZADO)
    async useUrlAvatar() {
        const urlInput = document.getElementById('avatar-url-input');
        const url = urlInput?.value.trim();

        if (!url) {
            this.showNotification('Por favor, insira uma URL valida', 'error');
            return;
        }

        try {
            new URL(url);

            const response = await fetch(url);
            const blob = await response.blob();
            const file = new File([blob], `avatar-${Date.now()}.jpg`, { type: blob.type || 'image/jpeg' });
            const result = await this.uploadAvatar(file);
            this.applyServerAvatar(result);

            this.showNotification('Foto de perfil atualizada com sucesso!', 'success');
            if (urlInput) urlInput.value = '';
            this.closeAvatarModal();
        } catch (e) {
            this.showNotification('URL invalida ou nao foi possivel carregar a imagem', 'error');
        }
    }

    // ✅ REMOVER AVATAR (PADRONIZADO)
    async removeAvatar() {
        try {
            const payload = {
                firstName: this.currentUser?.firstName || '',
                lastName: this.currentUser?.lastName || '',
                avatarUrl: null
            };

            const result = await this.authService.updateProfile(payload);
            if (!result.success) {
                throw new Error(result.message || 'Erro ao remover avatar');
            }

            if (result.data?.user) {
                this.currentUser = result.data.user;
            } else if (this.currentUser) {
                this.currentUser.avatarUrl = null;
            }

            localStorage.setItem('fin_user', JSON.stringify(this.currentUser));
            this.currentAvatar = null;

            this.updateAvatarPreview(null, this.currentUser);
            this.updateAvatar(null, this.currentUser);

            this.showNotification('Foto de perfil removida', 'success');
            this.closeAvatarModal();
        } catch (error) {
            console.error('Erro ao remover avatar:', error);
            this.showNotification('Erro ao remover foto de perfil', 'error');
        }
    }

    // ✅ SALVAR AVATAR (PADRONIZADO)
    async saveAvatar() {
        if (!this.currentAvatar) {
            this.showNotification('Nenhuma imagem selecionada', 'error');
            return;
        }

        try {
            let blob;
            if (this.currentAvatar.startsWith('data:')) {
                const response = await fetch(this.currentAvatar);
                blob = await response.blob();
            } else if (this.currentAvatar.startsWith('http')) {
                const response = await fetch(this.currentAvatar);
                blob = await response.blob();
            } else {
                throw new Error('Avatar invalido');
            }

            const file = new File([blob], `avatar-${Date.now()}.jpg`, { type: blob.type || 'image/jpeg' });
            const result = await this.uploadAvatar(file);
            this.applyServerAvatar(result);

            this.showNotification('Foto de perfil atualizada com sucesso!', 'success');
            this.currentAvatar = null;
            this.closeAvatarModal();
        } catch (error) {
            console.error('Erro ao salvar avatar:', error);
            this.showNotification('Erro ao salvar foto de perfil', 'error');
        }
    }

    // ✅ MÉTODOS DE UI PADRONIZADOS
    showLoading(show) {
        const loadingElement = document.getElementById('loading-state');
        const contentElement = document.getElementById('config-content');

        if (loadingElement) {
            loadingElement.style.display = show ? 'flex' : 'none';
        }
        if (contentElement) {
            contentElement.style.display = show ? 'none' : 'block';
        }
    }

    showContent(show) {
        const contentElement = document.getElementById('config-content');
        if (contentElement) {
            contentElement.style.display = show ? 'block' : 'none';
        }
    }

    showError(message) {
        console.error('💥 Erro:', message);
        this.showNotification(message, 'error');

        // Mostrar conteúdo mesmo com erro
        this.showLoading(false);
        this.showContent(true);
    }

    // ✅ MÉTODO DE REDIRECIONAMENTO (PADRONIZADO)
    redirectToLogin() {
        setTimeout(() => {
            window.location.href = '/login';
        }, 1000);
    }

    async checkAuth() {

        const token = localStorage.getItem('fin_token');
        if (!token) {
            return false;
        }

        try {
            const profile = await this.authService.getProfile();

            if (profile.success) {
                this.currentUser = profile.data.user || profile.data;
                return true;
            } else {
                return false;
            }
        } catch (error) {
            console.error('💥 Erro ao verificar auth:', error);
            return false;
        }
    }

    async loadUserData() {
        if (this.currentUser) {
            // ✅ ATUALIZAR INFORMAÇÕES DO USUÁRIO
            this.updateUserInfo();

            // ✅ PREENCHER FORMULÁRIOS
            this.fillForms();
            this.fillPublicProfileForm();
            this.updatePublicProfileLinks();

        }
    }

    // ✅ SISTEMA DE AVATAR COMPLETO (PADRONIZADO)
    updateUserInfo() {
        const user = this.currentUser;

        if (!user) {
            return;
        }

        // Nome do usuário no header
        const userNameElement = document.getElementById('user-name');
        if (userNameElement) {
            const firstName = user.firstName || user.name || 'Usuário';
            const lastName = user.lastName || '';
            const userName = `${firstName} ${lastName}`.trim();
            userNameElement.textContent = userName;
        }

        // Avatar do usuário - SISTEMA PADRONIZADO
        const userAvatarElement = document.getElementById('user-avatar');
        if (userAvatarElement) {
            this.updateAvatar(user.avatarUrl, user);
        }

        // Preview do avatar
        this.updateAvatarPreview(user.avatarUrl, user);
    }

    // ✅ SISTEMA DE AVATAR NO HEADER (PADRONIZADO)
    updateAvatar(avatarUrl, user) {
        const avatarElement = document.getElementById('user-avatar');
        if (!avatarElement) return;

        const userInitials = (user.firstName?.[0] || 'U') + (user.lastName?.[0] || '');

        // ?? PRIORIDADE: URL do servidor (CORRE??O PADRONIZADA)
        if (avatarUrl) {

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
            return;
        }

        avatarElement.innerHTML = `<span class="flex items-center justify-center w-8 h-8 rounded-full bg-primary/20 text-primary font-bold text-sm">${userInitials}</span>`;
    }

    // ✅ ATUALIZAR PREVIEW DO AVATAR (PADRONIZADO)
    updateAvatarPreview(avatarUrl, user) {
        const avatarPreview = document.getElementById('avatar-preview');
        if (!avatarPreview) return;

        const userInitials = (user.firstName?.[0] || 'U') + (user.lastName?.[0] || '');

        if (this.currentAvatar) {
            avatarPreview.innerHTML = `
                <div class="relative">
                    <img src="${this.currentAvatar}" alt="Avatar" class="w-32 h-32 rounded-full object-cover shadow-lg">
                    <div class="absolute bottom-0 right-0 w-8 h-8 bg-primary rounded-full flex items-center justify-center cursor-pointer hover:bg-orange-600 transition-colors" id="edit-avatar-btn">
                        <i class="fas fa-edit text-white text-xs"></i>
                    </div>
                </div>
            `;
            return;
        }

        if (avatarUrl) {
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

            avatarPreview.innerHTML = `
                <div class="relative">
                    <img src="${fullAvatarUrl}" alt="Avatar" class="w-32 h-32 rounded-full object-cover shadow-lg">
                    <div class="absolute bottom-0 right-0 w-8 h-8 bg-primary rounded-full flex items-center justify-center cursor-pointer hover:bg-orange-600 transition-colors" id="edit-avatar-btn">
                        <i class="fas fa-edit text-white text-xs"></i>
                    </div>
                </div>
            `;
            return;
        }

        this.applyInitialsWithAddButton(avatarPreview, userInitials);
    }

    // ✅ APLICAR INICIAIS COM BOTÃO DE ADICIONAR (PADRONIZADO)
    applyInitialsWithAddButton(avatarElement, initials) {
        avatarElement.innerHTML = `
            <div class="relative">
                <div class="w-32 h-32 rounded-full bg-gradient-to-br from-primary to-orange-400 flex items-center justify-center text-white text-3xl font-bold shadow-lg">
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
        const user = this.currentUser;
        const userInitials = (user.firstName?.[0] || 'U') + (user.lastName?.[0] || '');
        const avatarPreview = document.getElementById('avatar-preview');
        if (avatarPreview) {
            this.applyInitialsWithAddButton(avatarPreview, userInitials);
        }
    }

    fillForms() {
        const user = this.currentUser;
        if (!user) return;

        // Dados Pessoais
        const firstName = document.getElementById('firstName');
        const lastName = document.getElementById('lastName');
        const email = document.getElementById('email');
        const phone = document.getElementById('phone');
        const bio = document.getElementById('bio');

        if (firstName) firstName.value = user.firstName || '';
        if (lastName) lastName.value = user.lastName || '';
        if (email) email.value = user.email || '';
        if (phone) phone.value = user.phone || '';
        if (bio) bio.value = user.bio || '';

        // Preferências (carregar do localStorage)
        const preferences = JSON.parse(localStorage.getItem('user_preferences') || '{}');
        const language = document.getElementById('language');
        const timezone = document.getElementById('timezone');
        const mainInterest = document.getElementById('mainInterest');

        if (language) language.value = preferences.language || 'pt';
        if (timezone) timezone.value = preferences.timezone || 'America/Sao_Paulo';
        if (mainInterest) mainInterest.value = preferences.mainInterest || 'fin';

        // Notificações (carregar do localStorage)
        const notifications = JSON.parse(localStorage.getItem('user_notifications') || '{}');
        const emailNotifications = document.getElementById('emailNotifications');
        const sessionReminders = document.getElementById('sessionReminders');
        const newMentors = document.getElementById('newMentors');
        const pushNotifications = document.getElementById('pushNotifications');

        if (emailNotifications) emailNotifications.checked = notifications.emailNotifications !== false;
        if (sessionReminders) sessionReminders.checked = notifications.sessionReminders !== false;
        if (newMentors) newMentors.checked = notifications.newMentors || false;
        if (pushNotifications) pushNotifications.checked = notifications.pushNotifications || false;
    }

    fillPublicProfileForm() {
        const user = this.currentUser;
        if (!user) return;

        const isPublicToggle = document.getElementById('is-public-toggle');
        const allowIndexingToggle = document.getElementById('allow-indexing-toggle');
        const usernameInput = document.getElementById('username-input');
        const shortcodeInput = document.getElementById('shortcode-input');
        const expertiseInput = document.getElementById('expertise-input');

        if (isPublicToggle) isPublicToggle.checked = Boolean(user.isPublic);
        if (allowIndexingToggle) allowIndexingToggle.checked = user.allowIndexing !== false;
        if (usernameInput) usernameInput.value = user.username || '';
        if (shortcodeInput) shortcodeInput.value = user.publicShortCode || '';
        if (expertiseInput) expertiseInput.value = user.expertise || '';

        const links = user.publicLinks || {};
        const map = {
            website: 'link-website',
            linkedin: 'link-linkedin',
            twitter: 'link-twitter',
            instagram: 'link-instagram',
            github: 'link-github',
            youtube: 'link-youtube',
            tiktok: 'link-tiktok'
        };
        Object.keys(map).forEach(key => {
            const input = document.getElementById(map[key]);
            if (input) input.value = links[key] || '';
        });

        this.updateUsernameStatus();
    }

    updateUsernameStatus() {
        const usernameInput = document.getElementById('username-input');
        const status = document.getElementById('username-status');
        if (!usernameInput || !status) return;

        const value = usernameInput.value.trim();
        if (!value) {
            status.textContent = 'Defina um username para gerar o link público.';
            status.className = 'text-xs text-slate-500 dark:text-slate-400 mt-2';
            return;
        }

        const normalized = value.toLowerCase();
        const isValid = /^[a-z0-9._-]{3,30}$/.test(normalized);
        if (isValid) {
            status.textContent = 'Username válido.';
            status.className = 'text-xs text-green-600 dark:text-green-400 mt-2';
        } else {
            status.textContent = 'Formato inválido. Use 3-30 caracteres: letras, números, ponto, hífen ou sublinhado.';
            status.className = 'text-xs text-red-600 dark:text-red-400 mt-2';
        }
    }

    getPublicProfileState() {
        const isPublicToggle = document.getElementById('is-public-toggle');
        const allowIndexingToggle = document.getElementById('allow-indexing-toggle');
        const usernameInput = document.getElementById('username-input');
        const shortcodeInput = document.getElementById('shortcode-input');

        const username = usernameInput?.value.trim() || this.currentUser?.username || '';
        const defaultShort = this.currentUser?.id ? this.currentUser.id.toString(36) : '';
        const shortCode = shortcodeInput?.value.trim() || this.currentUser?.publicShortCode || defaultShort;
        const isPublic = isPublicToggle ? isPublicToggle.checked : Boolean(this.currentUser?.isPublic);
        const allowIndexing = allowIndexingToggle ? allowIndexingToggle.checked : this.currentUser?.allowIndexing !== false;

        return { username, shortCode, isPublic, allowIndexing };
    }

    buildProfileUrl(username) {
        if (!username) return '-';
        return `${window.location.origin}/@${username}`;
    }

    buildShortUrl(code) {
        if (!code) return '-';
        return `${window.location.origin}/p/${code}`;
    }

    updatePublicProfileLinks() {
        const profileUrlEl = document.getElementById('public-profile-url');
        const shortUrlEl = document.getElementById('public-short-url');
        const statusEl = document.getElementById('public-profile-status');

        const { username, shortCode, isPublic } = this.getPublicProfileState();
        const profileUrl = this.buildProfileUrl(username);
        const shortUrl = this.buildShortUrl(shortCode);

        if (profileUrlEl) profileUrlEl.textContent = profileUrl;
        if (shortUrlEl) shortUrlEl.textContent = shortUrl;

        if (statusEl) {
            if (!username) {
                statusEl.textContent = 'Defina um username para ativar o perfil público.';
            } else if (isPublic) {
                statusEl.textContent = 'Seu perfil está público.';
            } else {
                statusEl.textContent = 'Seu perfil está privado. Use o link seguro para compartilhar.';
            }
        }
    }

    async loadPublicAnalytics() {
        try {
            const response = await fetch(`${this.API_BASE}/profile/public-analytics`, {
                headers: this.authService.getAuthHeaders()
            });
            if (!response.ok) return;
            const result = await response.json();
            if (!result.success) return;

            const data = result.data || {};
            const totalEl = document.getElementById('public-views-total');
            const uniqueEl = document.getElementById('public-views-unique');
            const sourcesEl = document.getElementById('public-views-sources');

            if (totalEl) totalEl.textContent = data.totalViews ?? 0;
            if (uniqueEl) uniqueEl.textContent = data.uniqueViews ?? 0;

            if (sourcesEl) {
                const sources = data.sources || [];
                sourcesEl.innerHTML = sources.length
                    ? sources.map(item => `<li class="flex justify-between"><span>${item.source}</span><span>${item.views}</span></li>`).join('')
                    : '<li class="text-slate-500 dark:text-slate-400">Sem dados ainda</li>';
            }

            if (data.username && !this.currentUser?.username) {
                this.currentUser.username = data.username;
            }
            if (data.shortCode && !this.currentUser?.publicShortCode) {
                this.currentUser.publicShortCode = data.shortCode;
            }
            this.updatePublicProfileLinks();
        } catch (error) {
            console.warn('Erro ao carregar analytics do perfil público:', error);
        }
    }

    async updatePublicProfile() {
        const { username, shortCode, isPublic, allowIndexing } = this.getPublicProfileState();
        const expertiseInput = document.getElementById('expertise-input');

        if (username && !/^[a-z0-9._-]{3,30}$/i.test(username)) {
            this.showNotification('Username inválido. Ajuste e tente novamente.', 'error');
            return;
        }

        if (shortCode && !/^[a-z0-9_-]{3,20}$/i.test(shortCode)) {
            this.showNotification('Link curto inválido. Ajuste e tente novamente.', 'error');
            return;
        }

        const links = {
            website: document.getElementById('link-website')?.value.trim(),
            linkedin: document.getElementById('link-linkedin')?.value.trim(),
            twitter: document.getElementById('link-twitter')?.value.trim(),
            instagram: document.getElementById('link-instagram')?.value.trim(),
            github: document.getElementById('link-github')?.value.trim(),
            youtube: document.getElementById('link-youtube')?.value.trim(),
            tiktok: document.getElementById('link-tiktok')?.value.trim()
        };

        const payload = {
            firstName: this.currentUser.firstName,
            lastName: this.currentUser.lastName,
            username: username || null,
            shortCode: shortCode || null,
            isPublic,
            allowIndexing,
            publicLinks: links,
            expertise: expertiseInput?.value.trim() || ''
        };

        try {
            const result = await this.authService.updateProfile(payload);
            if (result.success) {
                this.currentUser = result.data.user;
                this.showNotification('Perfil público atualizado!', 'success');
                this.fillPublicProfileForm();
                this.updatePublicProfileLinks();
                await this.loadPublicAnalytics();
            } else {
                throw new Error(result.message || 'Erro ao atualizar perfil público');
            }
        } catch (error) {
            this.showNotification(error.message || 'Erro ao atualizar perfil público', 'error');
        }
    }

    async copyPublicLink(preferShort = false) {
        const { username, shortCode, isPublic } = this.getPublicProfileState();
        const shareToken = await this.fetchShareToken();
        let link = this.buildProfileUrl(username);

        if (shareToken) {
            const secureLink = `${window.location.origin}/s/${shareToken}`;
            try {
                await navigator.clipboard.writeText(secureLink);
                this.showNotification('Link seguro copiado!', 'success');
            } catch (error) {
                this.showNotification('Erro ao copiar link', 'error');
            }
            return;
        }

        if (!username) {
            this.showNotification('Defina um username primeiro.', 'error');
            return;
        }

        if (preferShort && shortCode && isPublic) {
            link = this.buildShortUrl(shortCode);
        }

        if (!isPublic) {
            const preview = await this.fetchPreviewToken();
            if (preview) {
                link = `${link}?preview_token=${preview}`;
            }
        }

        try {
            await navigator.clipboard.writeText(link);
            this.showNotification('Link copiado!', 'success');
        } catch (error) {
            this.showNotification('Erro ao copiar link', 'error');
        }
    }

    async previewPublicProfile() {
        const { username, isPublic } = this.getPublicProfileState();
        const shareToken = await this.fetchShareToken();

        if (shareToken) {
            window.open(`${window.location.origin}/s/${shareToken}`, '_blank');
            return;
        }

        if (!username) {
            this.showNotification('Defina um username para visualizar.', 'error');
            return;
        }

        let url = this.buildProfileUrl(username);
        if (!isPublic) {
            const preview = await this.fetchPreviewToken();
            if (!preview) {
                this.showNotification('N??o foi poss??vel gerar preview.', 'error');
                return;
            }
            url = `${url}?preview_token=${preview}`;
        }
        window.open(url, '_blank');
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

    // ✅ MÉTODO DE NAVEGAÇÃO ENTRE ABAS
    setupTabNavigation() {
        const tabButtons = document.querySelectorAll('.tab-button');

        tabButtons.forEach(button => {
            button.addEventListener('click', () => {
                const tabId = button.getAttribute('data-tab');
                this.switchTab(tabId);
            });
        });
    }

    switchTab(tabId) {
        // Atualizar botões ativos
        document.querySelectorAll('.tab-button').forEach(btn => {
            btn.classList.remove('bg-primary/10', 'text-primary');
            btn.classList.add('text-text-main', 'dark:text-white', 'hover:bg-slate-100', 'dark:hover:bg-[#444444]');
        });

        const activeButton = document.getElementById(`tab-${tabId}`);
        if (activeButton) {
            activeButton.classList.add('bg-primary/10', 'text-primary');
            activeButton.classList.remove('text-text-main', 'dark:text-white', 'hover:bg-slate-100', 'dark:hover:bg-[#444444]');
        }

        // Mostrar conteúdo da aba ativa
        document.querySelectorAll('.tab-content').forEach(content => {
            content.classList.add('hidden');
        });

        const activeTab = document.getElementById(`${tabId}-tab`);
        if (activeTab) {
            activeTab.classList.remove('hidden');
        }

        this.currentTab = tabId;
    }

    // ✅ MÉTODO DE CONFIGURAÇÃO DE EVENT LISTENERS (PADRONIZADO)
    setupEventListeners() {
        // Theme toggle
        const themeToggle = document.getElementById('theme-toggle');
        if (themeToggle) {
            themeToggle.addEventListener('click', () => this.toggleTheme());
        }

        // Logout button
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

        // Perfil público
        const usernameInput = document.getElementById('username-input');
        const shortcodeInput = document.getElementById('shortcode-input');
        const isPublicToggle = document.getElementById('is-public-toggle');
        const allowIndexingToggle = document.getElementById('allow-indexing-toggle');
        const copyPublicLinkBtn = document.getElementById('copy-public-link-btn');
        const copyShortLinkBtn = document.getElementById('copy-short-link-btn');
        const previewPublicLinkBtn = document.getElementById('preview-public-link-btn');

        if (usernameInput) {
            usernameInput.addEventListener('input', () => {
                this.updateUsernameStatus();
                this.updatePublicProfileLinks();
            });
        }

        if (shortcodeInput) {
            shortcodeInput.addEventListener('input', () => {
                this.updatePublicProfileLinks();
            });
        }

        if (isPublicToggle) {
            isPublicToggle.addEventListener('change', () => {
                this.updatePublicProfileLinks();
            });
        }

        if (allowIndexingToggle) {
            allowIndexingToggle.addEventListener('change', () => {
                this.updatePublicProfileLinks();
            });
        }

        if (copyPublicLinkBtn) {
            copyPublicLinkBtn.addEventListener('click', () => {
                this.copyPublicLink(false);
            });
        }

        if (copyShortLinkBtn) {
            copyShortLinkBtn.addEventListener('click', () => {
                this.copyPublicLink(true);
            });
        }

        if (previewPublicLinkBtn) {
            previewPublicLinkBtn.addEventListener('click', () => {
                this.previewPublicProfile();
            });
        }
    }

    // ✅ MÉTODO TOGGLE THEME (PADRONIZADO)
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

    // ✅ MÉTODO DE CONFIGURAÇÃO DE FORMULÁRIOS
    setupFormHandlers() {
        // Formulário de dados pessoais
        const personalForm = document.getElementById('personal-form');
        if (personalForm) {
            personalForm.addEventListener('submit', (e) => {
                e.preventDefault();
                this.updatePersonalData();
            });
        }

        // Formulário de senha
        const passwordForm = document.getElementById('password-form');
        if (passwordForm) {
            passwordForm.addEventListener('submit', (e) => {
                e.preventDefault();
                this.updatePassword();
            });
        }

        // Formulário de notificações
        const notificationsForm = document.getElementById('notifications-form');
        if (notificationsForm) {
            notificationsForm.addEventListener('submit', (e) => {
                e.preventDefault();
                this.updateNotifications();
            });
        }

        // Formulário de preferências
        const preferencesForm = document.getElementById('preferences-form');
        if (preferencesForm) {
            preferencesForm.addEventListener('submit', (e) => {
                e.preventDefault();
                this.updatePreferences();
            });
        }

        // Formulário de perfil público
        const publicProfileForm = document.getElementById('public-profile-form');
        if (publicProfileForm) {
            publicProfileForm.addEventListener('submit', (e) => {
                e.preventDefault();
                this.updatePublicProfile();
            });
        }
    }

    // ✅ SISTEMA DE VALIDAÇÃO DE SENHA EM TEMPO REAL
    setupPasswordValidation() {
        const newPasswordInput = document.getElementById('newPassword');
        const confirmPasswordInput = document.getElementById('confirmPassword');
        const currentPasswordInput = document.getElementById('currentPassword');

        // Configurar toggles de visibilidade
        this.setupPasswordVisibilityToggles();

        if (newPasswordInput) {
            newPasswordInput.addEventListener('input', () => {
                this.validatePasswordStrength(newPasswordInput.value);
                this.validatePasswordMatch();
                this.updateSubmitButtonState();
            });
        }

        if (confirmPasswordInput) {
            confirmPasswordInput.addEventListener('input', () => {
                this.validatePasswordMatch();
                this.updateSubmitButtonState();
            });
        }

        if (currentPasswordInput) {
            currentPasswordInput.addEventListener('input', () => {
                this.updateSubmitButtonState();
            });
        }
    }

    setupPasswordVisibilityToggles() {
        const togglePassword = (inputId, toggleId) => {
            const passwordInput = document.getElementById(inputId);
            const toggleIcon = document.getElementById(toggleId);

            if (passwordInput && toggleIcon) {
                toggleIcon.addEventListener('click', () => {
                    const type = passwordInput.getAttribute('type') === 'password' ? 'text' : 'password';
                    passwordInput.setAttribute('type', type);

                    // Alterar ícone
                    const icon = toggleIcon.querySelector('i');
                    if (icon) {
                        icon.classList.toggle('fa-eye');
                        icon.classList.toggle('fa-eye-slash');
                    }
                });
            }
        };

        // Configurar toggles para todos os campos de senha
        togglePassword('currentPassword', 'toggleCurrentPassword');
        togglePassword('newPassword', 'toggleNewPassword');
        togglePassword('confirmPassword', 'toggleConfirmPassword');
    }

    validatePasswordStrength(password) {
        const strengthBar = document.getElementById('password-strength-bar');
        const strengthText = document.getElementById('password-strength');

        // Requisitos
        const requirements = {
            length: password.length >= 8,
            uppercase: /[A-Z]/.test(password),
            lowercase: /[a-z]/.test(password),
            number: /[0-9]/.test(password),
            special: /[@$!%*?&]/.test(password)
        };

        // Atualizar indicadores visuais dos requisitos
        Object.keys(requirements).forEach(req => {
            const element = document.getElementById(`req-${req}`);
            if (element) {
                element.className = `requirement-item ${requirements[req] ? 'valid' : 'invalid'}`;
                const icon = element.querySelector('i');
                if (icon) {
                    icon.className = `fas ${requirements[req] ? 'fa-check-circle' : 'fa-circle'} mr-2 text-xs`;
                }
            }
        });

        // Calcular força
        const validRequirements = Object.values(requirements).filter(Boolean).length;
        let strength = 'weak';
        let strengthMessage = 'Senha fraca';

        if (validRequirements >= 4) {
            strength = 'strong';
            strengthMessage = 'Senha forte';
        } else if (validRequirements >= 3) {
            strength = 'medium';
            strengthMessage = 'Senha média';
        }

        // Atualizar barra de progresso
        if (strengthBar) {
            strengthBar.className = `progress-bar ${strength} h-2 rounded-full transition-all duration-300`;
        }

        // Atualizar texto
        if (strengthText) {
            strengthText.textContent = password ? strengthMessage : '';
            strengthText.className = `password-strength ${strength}`;
        }

        return validRequirements >= 3; // Mínimo 3 requisitos para senha válida
    }

    validatePasswordMatch() {
        const newPassword = document.getElementById('newPassword')?.value;
        const confirmPassword = document.getElementById('confirmPassword')?.value;
        const matchIndicator = document.getElementById('password-match');

        if (!matchIndicator) return;

        if (!newPassword || !confirmPassword) {
            matchIndicator.textContent = '';
            matchIndicator.className = 'password-match';
            return;
        }

        if (newPassword === confirmPassword) {
            matchIndicator.textContent = '✓ Senhas coincidem';
            matchIndicator.className = 'password-match valid';
            return true;
        } else {
            matchIndicator.textContent = '✗ Senhas não coincidem';
            matchIndicator.className = 'password-match invalid';
            return false;
        }
    }

    updateSubmitButtonState() {
        const submitBtn = document.getElementById('password-submit-btn');
        const currentPassword = document.getElementById('currentPassword')?.value;
        const newPassword = document.getElementById('newPassword')?.value;
        const confirmPassword = document.getElementById('confirmPassword')?.value;

        const isCurrentPasswordValid = currentPassword && currentPassword.length > 0;
        const isNewPasswordValid = this.validatePasswordStrength(newPassword);
        const isConfirmPasswordValid = this.validatePasswordMatch();

        const isFormValid = isCurrentPasswordValid && isNewPasswordValid && isConfirmPasswordValid;

        if (submitBtn) {
            submitBtn.disabled = !isFormValid;
        }
    }

    async updatePersonalData() {
        const formData = {
            firstName: document.getElementById('firstName').value.trim(),
            lastName: document.getElementById('lastName').value.trim(),
            email: document.getElementById('email').value.trim(),
            phone: document.getElementById('phone').value.trim(),
            bio: document.getElementById('bio').value.trim()
        };

        // Validações
        if (!formData.firstName) {
            this.showNotification('Nome é obrigatório', 'error');
            return;
        }
        if (!formData.email) {
            this.showNotification('Email e obrigatorio', 'error');
            return;
        }
        if (!/^\S+@\S+\.\S+$/.test(formData.email)) {
            this.showNotification('Formato de email invalido', 'error');
            return;
        }

        try {

            // ✅ TENTAR USAR API PRIMEIRO
            if (typeof this.authService.updateProfile === 'function') {

                const result = await this.authService.updateProfile(formData);

                if (result.success) {
                    // Atualizar dados locais
                    this.currentUser = result.data.user;
                    this.updateUserInfo();
                    this.showNotification('Dados pessoais atualizados com sucesso!', 'success');
                    return;
                } else {
                    throw new Error(result.message || 'Erro na API');
                }
            }

            // ✅ FALLBACK: SALVAR LOCALMENTE

            this.currentUser = { ...this.currentUser, ...formData };
            localStorage.setItem('fin_user', JSON.stringify(this.currentUser));
            this.updateUserInfo();

            this.showNotification('Dados salvos localmente!', 'success');

        } catch (error) {
            console.error('❌ Erro ao atualizar dados:', error);

            // Fallback final
            this.currentUser = { ...this.currentUser, ...formData };
            localStorage.setItem('fin_user', JSON.stringify(this.currentUser));
            this.updateUserInfo();

            this.showNotification('Dados salvos localmente (erro na API)', 'warning');
        }
    }

    async updatePassword() {
        const currentPassword = document.getElementById('currentPassword').value;
        const newPassword = document.getElementById('newPassword').value;
        const confirmPassword = document.getElementById('confirmPassword').value;

        // Validações finais
        if (!this.validatePasswordStrength(newPassword)) {
            this.showNotification('A senha não atende aos requisitos de segurança', 'error');
            return;
        }

        if (!this.validatePasswordMatch()) {
            this.showNotification('As senhas não coincidem', 'error');
            return;
        }

        try {

            // Mostrar loading
            const submitBtn = document.getElementById('password-submit-btn');
            const originalText = submitBtn.textContent;
            submitBtn.innerHTML = '<i class="fas fa-spinner fa-spin mr-2"></i> Alterando...';
            submitBtn.disabled = true;

            // ✅ CORREÇÃO: Usar updatePassword em vez de changePassword
            const result = await this.authService.updatePassword({
                currentPassword,
                newPassword
            });

            if (result.success) {
                this.showNotification('Senha alterada com sucesso!', 'success');

                // Limpar formulário
                document.getElementById('password-form').reset();

                // Resetar validações
                this.validatePasswordStrength('');
                this.validatePasswordMatch();
                this.updateSubmitButtonState();

            } else {
                throw new Error(result.message || 'Erro ao alterar senha');
            }

        } catch (error) {
            console.error('🔴 [PASSWORD] Erro ao alterar senha:', error);

            // Tratamento de erros específicos
            let errorMessage = 'Erro ao alterar senha';

            if (error.message.includes('current password') || error.message.includes('senha atual')) {
                errorMessage = 'Senha atual incorreta';
            } else if (error.message.includes('weak') || error.message.includes('fraca')) {
                errorMessage = 'A senha não atende aos requisitos de segurança';
            } else if (error.message.includes('network') || error.message.includes('conexão')) {
                errorMessage = 'Erro de conexão. Verifique sua internet.';
            } else {
                errorMessage = error.message;
            }

            this.showNotification(errorMessage, 'error');
        } finally {
            // Restaurar botão
            const submitBtn = document.getElementById('password-submit-btn');
            if (submitBtn) {
                submitBtn.innerHTML = 'Alterar Senha';
                submitBtn.disabled = false;
                this.updateSubmitButtonState();
            }
        }
    }
    
    async updateNotifications() {
        const formData = {
            emailNotifications: document.getElementById('emailNotifications').checked,
            sessionReminders: document.getElementById('sessionReminders').checked,
            newMentors: document.getElementById('newMentors').checked,
            pushNotifications: document.getElementById('pushNotifications').checked
        };

        try {

            // Salvar no localStorage
            localStorage.setItem('user_notifications', JSON.stringify(formData));

            this.showNotification('Preferências de notificação atualizadas!', 'success');
        } catch (error) {
            console.error('Erro ao atualizar notificações:', error);
            this.showNotification('Erro ao atualizar notificações', 'error');
        }
    }

    async updatePreferences() {
        const formData = {
            language: document.getElementById('language').value,
            timezone: document.getElementById('timezone').value,
            mainInterest: document.getElementById('mainInterest').value
        };

        try {
            const resp = await finAPI.updatePreferences(formData);
            if (resp && resp.success) {
                localStorage.setItem('user_preferences', JSON.stringify(formData));
                this.showNotification('Preferências atualizadas com sucesso!', 'success');
            } else {
                localStorage.setItem('user_preferences', JSON.stringify(formData));
                this.showNotification('Preferências salvas localmente.', 'warning');
            }
        } catch (error) {
            localStorage.setItem('user_preferences', JSON.stringify(formData));
            this.showNotification('Preferências salvas localmente.', 'warning');
        }
    }

    async loadPreferences() {
        try {
            const resp = await finAPI.getPreferences();
            const prefs = (resp && resp.success) ? (resp.data || {}) : (JSON.parse(localStorage.getItem('user_preferences') || '{}'));
            const langEl = document.getElementById('language');
            const tzEl = document.getElementById('timezone');
            const interestEl = document.getElementById('mainInterest');
            if (langEl && prefs.language) langEl.value = prefs.language;
            if (tzEl && prefs.timezone) tzEl.value = prefs.timezone;
            if (interestEl && prefs.mainInterest) interestEl.value = prefs.mainInterest;
        } catch (e) {
            const prefs = JSON.parse(localStorage.getItem('user_preferences') || '{}');
            const langEl = document.getElementById('language');
            const tzEl = document.getElementById('timezone');
            const interestEl = document.getElementById('mainInterest');
            if (langEl && prefs.language) langEl.value = prefs.language;
            if (tzEl && prefs.timezone) tzEl.value = prefs.timezone;
            if (interestEl && prefs.mainInterest) interestEl.value = prefs.mainInterest;
        }
    }

    // ✅ MÉTODO DE NOTIFICAÇÃO PADRONIZADO (igual ao ProfilePage)
    showNotification(message, type = 'info') {
        const colors = {
            success: 'bg-green-500 text-white',
            error: 'bg-red-500 text-white',
            warning: 'bg-yellow-500 text-white',
            info: 'bg-primary text-white'
        };

        const icons = {
            success: 'fas fa-check-circle',
            error: 'fas fa-exclamation-circle',
            warning: 'fas fa-exclamation-triangle',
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
                notification.style.animation = 'slideOut 0.3s ease-out';
                setTimeout(() => {
                    if (notification.parentNode) {
                        document.body.removeChild(notification);
                    }
                }, 300);
            }
        }, 4000);
    }
}

// ✅ INICIALIZAÇÃO
document.addEventListener('DOMContentLoaded', () => {
    window.configPage = new ConfigPage();
});

// ✅ TEMA INICIAL
if (localStorage.getItem('theme') === 'dark') {
    document.documentElement.classList.add('dark');
} else {
    document.documentElement.classList.remove('dark');
    localStorage.setItem('theme', 'light');
}

// ✅ ANIMAÇÕES CSS PADRONIZADAS
const style = document.createElement('style');
style.textContent = `
    @keyframes fade-in {
        from { opacity: 0; transform: translateY(-10px); }
        to { opacity: 1; transform: translateY(0); }
    }
    @keyframes slideOut {
        from { opacity: 1; transform: translateX(0); }
        to { opacity: 0; transform: translateX(100%); }
    }
    .animate-fade-in {
        animation: fade-in 0.3s ease-out;
    }
`;
document.head.appendChild(style);
