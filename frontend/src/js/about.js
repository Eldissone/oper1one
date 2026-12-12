class AboutPage {
    constructor() {
        this.currentUser = null;
        this.init();
    }

    async init() {
        try {
            this.showLoading(true);

            // ✅ VERIFICAÇÃO DE AUTENTICAÇÃO
            const isAuthenticated = await this.checkAuth();

            // Renderizar o header apropriado
            this.renderAuthButtons(isAuthenticated);

            // Renderizar os botões no menu mobile também
            this.renderMobileAuthButtons(isAuthenticated);

            if (isAuthenticated) {
                this.updateUserInfo();
            }

            this.setupEventListeners();
            this.setupMobileMenu(); // Adicionar funcionalidade do menu hamburger
            this.showLoading(false);
            this.showContent(true);

        } catch (error) {
            console.error('💥 Erro na página Sobre:', error);
            this.showLoading(false);
            this.showContent(true);
        }
    }

    async checkAuth() {
        const token = localStorage.getItem('fin_token');
        if (!token) {
            return false;
        }

        try {
            const response = await fetch(`${BACKEND_URL}/api/auth/profile`, {
                headers: { 'Authorization': `Bearer ${token}` }
            });

            if (response.ok) {
                const data = await response.json();
                this.currentUser = data.data.user;
                return true;
            }
            return false;
        } catch (error) {
            return false;
        }
    }

    renderAuthButtons(isAuthenticated) {
        const container = document.getElementById('auth-buttons-container');
        if (!container) return;

        // Limpar conteúdo existente
        const themeToggle = container.querySelector('#theme-toggle');
        container.innerHTML = '';

        // Adicionar botão de tema de volta
        if (themeToggle) {
            container.appendChild(themeToggle);
        }

        if (isAuthenticated) {
            // Template para usuário autenticado
            container.innerHTML += `
            <div class="flex items-center space-x-3">
              <div
                class="w-8 h-8 rounded-full bg-primary/20 flex items-center justify-center text-primary font-bold text-sm"
                id="user-avatar">U</div>
              <span class="text-sm font-medium text-text-main dark:text-white hidden md:block"
                id="user-name">Usuário</span>
            </div>
            <button id="logout-btn"
              class="px-4 py-2 text-sm font-medium text-primary border border-primary rounded-lg hover:bg-primary hover:text-white transition-colors">Sair</button>
          `;
        } else {
            // Template para usuário não autenticado
            container.innerHTML += `
            <button id="login-btn-desktop"
              class="hidden md:block px-4 py-2 text-sm font-medium text-primary border border-primary rounded-lg hover:bg-primary hover:text-white transition-colors">
              Entrar
            </button>
            <button id="register-btn-desktop"
              class="px-4 py-2 text-sm font-medium text-white bg-primary rounded-lg hover:bg-orange-600 transition-colors shadow-sm hover:shadow">
              Cadastrar
            </button>
          `;
        }
    }

    renderMobileAuthButtons(isAuthenticated) {
        const container = document.getElementById('mobile-auth-buttons');
        if (!container) return;

        if (isAuthenticated) {
            // Template para usuário autenticado (mobile)
            container.innerHTML = `
            <div class="flex items-center justify-between mb-3">
              <div class="flex items-center space-x-2">
                <div class="w-8 h-8 rounded-full bg-primary/20 flex items-center justify-center text-primary font-bold text-sm" id="user-avatar-mobile">U</div>
                <span class="text-sm text-text-main dark:text-white" id="user-name-mobile">Usuário</span>
              </div>
              <button id="dashboard-btn-mobile"
                class="px-4 py-2 text-sm font-medium text-white bg-primary rounded-lg hover:bg-orange-600 transition-colors shadow-sm hover:shadow">
                Dashboard
              </button>
            </div>
            <button id="logout-btn-mobile"
              class="w-full px-4 py-2 text-sm font-medium text-primary border border-primary rounded-lg hover:bg-primary hover:text-white transition-colors">
              Sair
            </button>
          `;
        } else {
            // Template para usuário não autenticado (mobile)
            container.innerHTML = `
            <div class="flex flex-col space-y-3">
              <button id="login-btn-mobile"
                class="w-full px-4 py-2 text-sm font-medium text-primary border border-primary rounded-lg hover:bg-primary hover:text-white transition-colors">
                Entrar
              </button>
              <button id="register-btn-mobile"
                class="w-full px-4 py-2 text-sm font-medium text-white bg-primary rounded-lg hover:bg-orange-600 transition-colors shadow-sm hover:shadow">
                Cadastrar
              </button>
            </div>
          `;
        }
    }

    updateUserInfo() {
        const user = this.currentUser;
        if (!user) return;

        // Nome do usuário no header desktop
        const userNameElement = document.getElementById('user-name');
        if (userNameElement) {
            const firstName = user.firstName || 'Usuário';
            const lastName = user.lastName || '';
            const userName = `${firstName} ${lastName}`.trim();
            userNameElement.textContent = userName;
        }

        // Nome do usuário no header mobile
        const userNameMobileElement = document.getElementById('user-name-mobile');
        if (userNameMobileElement) {
            const firstName = user.firstName || 'Usuário';
            const lastName = user.lastName || '';
            const userName = `${firstName} ${lastName}`.trim();
            userNameMobileElement.textContent = userName;
        }

        // Avatar do usuário desktop
        const userAvatarElement = document.getElementById('user-avatar');
        if (userAvatarElement) {
            this.updateAvatar(userAvatarElement, user);
        }

        // Avatar do usuário mobile
        const userAvatarMobileElement = document.getElementById('user-avatar-mobile');
        if (userAvatarMobileElement) {
            this.updateAvatar(userAvatarMobileElement, user);
        }
    }

    updateAvatar(avatarElement, user) {
        const userInitials = (user.firstName?.[0] || 'U') + (user.lastName?.[0] || '');

        if (user.avatarUrl) {
            let fullAvatarUrl;

            if (user.avatarUrl.startsWith('http')) {
                fullAvatarUrl = user.avatarUrl;
            } else if (user.avatarUrl.startsWith('/uploads/')) {
                fullAvatarUrl = `${BACKEND_URL}${user.avatarUrl}`;
            } else if (user.avatarUrl.startsWith('uploads/')) {
                fullAvatarUrl = `${BACKEND_URL}/${user.avatarUrl}`;
            } else {
                fullAvatarUrl = `${BACKEND_URL}/uploads/avatars/${user.avatarUrl}`;
            }

            const testImage = new Image();
            testImage.onload = () => {
                avatarElement.innerHTML = `<img src="${fullAvatarUrl}" alt="Avatar" class="w-8 h-8 rounded-full object-cover">`;
            };

            testImage.onerror = () => {
                avatarElement.innerHTML = `<span class="flex items-center justify-center w-8 h-8 rounded-full bg-primary/20 text-primary font-bold text-sm">${userInitials}</span>`;
            };

            testImage.src = `${fullAvatarUrl}?t=${Date.now()}`;

            setTimeout(() => {
                if (!testImage.complete) {
                    avatarElement.innerHTML = `<span class="flex items-center justify-center w-8 h-8 rounded-full bg-primary/20 text-primary font-bold text-sm">${userInitials}</span>`;
                }
            }, 3000);
            return;
        }

        avatarElement.innerHTML = `<span class="flex items-center justify-center w-8 h-8 rounded-full bg-primary/20 text-primary font-bold text-sm">${userInitials}</span>`;
    }

    showLoading(show) {
        const loadingElement = document.getElementById('loading-state');
        const contentElement = document.getElementById('content');

        if (loadingElement) {
            loadingElement.style.display = show ? 'flex' : 'none';
        }
        if (contentElement) {
            contentElement.style.display = show ? 'none' : 'block';
        }
    }

    showContent(show) {
        const contentElement = document.getElementById('content');
        if (contentElement) {
            contentElement.style.display = show ? 'block' : 'none';
        }
    }

    setupEventListeners() {
        // Logout desktop
        setTimeout(() => {
            const logoutBtn = document.getElementById('logout-btn');
            if (logoutBtn) {
                logoutBtn.addEventListener('click', () => this.handleLogout());
            }

            // Logout mobile
            const logoutBtnMobile = document.getElementById('logout-btn-mobile');
            if (logoutBtnMobile) {
                logoutBtnMobile.addEventListener('click', () => this.handleLogout());
            }

            // Login desktop
            const loginBtnDesktop = document.getElementById('login-btn-desktop');
            if (loginBtnDesktop) {
                loginBtnDesktop.addEventListener('click', () => {
                    window.location.href = '/login';
                });
            }

            // Login mobile
            const loginBtnMobile = document.getElementById('login-btn-mobile');
            if (loginBtnMobile) {
                loginBtnMobile.addEventListener('click', () => {
                    window.location.href = '/login';
                });
            }

            // Register desktop
            const registerBtnDesktop = document.getElementById('register-btn-desktop');
            if (registerBtnDesktop) {
                registerBtnDesktop.addEventListener('click', () => {
                    window.location.href = '/register';
                });
            }

            // Register mobile
            const registerBtnMobile = document.getElementById('register-btn-mobile');
            if (registerBtnMobile) {
                registerBtnMobile.addEventListener('click', () => {
                    window.location.href = '/register';
                });
            }

            // Dashboard mobile
            const dashboardBtnMobile = document.getElementById('dashboard-btn-mobile');
            if (dashboardBtnMobile) {
                dashboardBtnMobile.addEventListener('click', () => {
                    window.location.href = '/dashboard';
                });
            }
        }, 100);

        // Tema
        const themeToggle = document.getElementById('theme-toggle');
        if (themeToggle) {
            themeToggle.addEventListener('click', () => this.toggleTheme());
        }

        // Tema mobile
        const themeToggleMobile = document.getElementById('theme-toggle-mobile');
        if (themeToggleMobile) {
            themeToggleMobile.addEventListener('click', () => this.toggleTheme());
        }

        // Botão do mentor FIN (pode ser desativado ou redirecionar para dashboard)
        const mentorBtn = document.getElementById('open-mentor-modal');
        if (mentorBtn) {
            mentorBtn.addEventListener('click', () => {
                window.location.href = '/dashboard';
            });
        }
    }

    setupMobileMenu() {
        const mobileMenuButton = document.getElementById('mobile-menu-button');
        const mobileMenu = document.getElementById('mobile-menu');

        if (mobileMenuButton && mobileMenu) {
            mobileMenuButton.addEventListener('click', () => {
                mobileMenu.classList.toggle('hidden');

                // Alternar ícone do botão
                const icon = mobileMenuButton.querySelector('svg');
                if (mobileMenu.classList.contains('hidden')) {
                    icon.innerHTML = '<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 6h16M4 12h16M4 18h16" />';
                } else {
                    icon.innerHTML = '<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M6 18L18 6M6 6l12 12" />';
                }
            });

            // Fechar menu ao clicar em um link
            const mobileLinks = mobileMenu.querySelectorAll('a');
            mobileLinks.forEach(link => {
                link.addEventListener('click', () => {
                    mobileMenu.classList.add('hidden');
                    const icon = mobileMenuButton.querySelector('svg');
                    icon.innerHTML = '<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 6h16M4 12h16M4 18h16" />';
                });
            });
        }
    }

    handleLogout() {
        if (confirm('Tem certeza que deseja sair?')) {
            localStorage.removeItem('fin_token');
            localStorage.removeItem('fin_user');
            localStorage.removeItem('user_avatar_base64');
            localStorage.removeItem('user_avatar');
            window.location.href = '/login';
        }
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
    new AboutPage();

    // ✅ TEMA INICIAL
    if (localStorage.getItem('theme') === 'dark' ||
        (!('theme' in localStorage) && window.matchMedia('(prefers-color-scheme: dark)').matches)) {
        document.documentElement.classList.add('dark');
        localStorage.setItem('theme', 'dark');
    } else {
        document.documentElement.classList.remove('dark');
        localStorage.setItem('theme', 'light');
    }
});

