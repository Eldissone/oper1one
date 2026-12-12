// login.js - SISTEMA DE LOGS VISUAL NO FRONTEND

document.addEventListener('DOMContentLoaded', function() {

  const loginForm = document.getElementById('login-form');

  const errorDiv = document.getElementById('login-error');

  

  // ✅ CRIAR SISTEMA DE NOTIFICAÇÕES VISUAIS

  function createNotificationSystem() {

    const notificationContainer = document.createElement('div');

    notificationContainer.id = 'notification-container';

    notificationContainer.className = 'fixed top-4 right-4 z-50 space-y-2 max-w-sm';

    document.body.appendChild(notificationContainer);

    return notificationContainer;

  }


  // ✅ FUNÇÃO PARA MOSTRAR NOTIFICAÇÕES VISUAIS

  function showFrontendNotification(message, type = 'info') {

    const notificationContainer = document.getElementById('notification-container') || createNotificationSystem();

    const notification = document.createElement('div');

    const types = {

      success: {

        bg: 'bg-success',

        text: 'text-white',

        icon: '✅',

        title: 'Sucesso'

      },

      error: {

        bg: 'bg-red-500',

        text: 'text-white', 

        icon: '❌',

        title: 'Erro'

      },

      warning: {

        bg: 'bg-yellow-500',

        text: 'text-white',

        icon: '⚠️',

        title: 'Aviso'

      },

      info: {

        bg: 'bg-blue-500',

        text: 'text-white'

      }

    };

    const style = types[type] || types.info;

    notification.className = `${style.bg} ${style.text} p-4 rounded-lg shadow-lg transform transition-all duration-300 translate-x-full`;

    notification.innerHTML = `

      <div class="flex items-center">

        <span class="text-lg mr-2">${style.icon}</span>

        <div class="flex-1">

          <div class="font-semibold">${style.title}</div>

          <div class="text-sm opacity-90">${message}</div>

        </div>

        <button class="ml-2 text-white hover:text-gray-200 transition-colors" onclick="this.parentElement.parentElement.remove()">

          <span class="material-symbols-outlined text-sm">close</span>

        </button>

      </div>

    `;

    notificationContainer.appendChild(notification);

    // Animação de entrada

    setTimeout(() => {

      notification.classList.remove('translate-x-full');

    }, 10);



    // Auto-remover após 5 segundos

    setTimeout(() => {

      if (notification.parentElement) {

        notification.style.opacity = '0';

        notification.style.transform = 'translateX(100%)';

        setTimeout(() => {

          if (notification.parentElement) {

            notification.remove();

          }

        }, 300);

      }

    }, 5000);

  }



  if (!loginForm) {

    const errorMsg = 'Formulário de login não encontrado. Recarregue a página.';

    console.error('🔴 [LOGIN] CRÍTICO:', errorMsg);

    showFrontendNotification(errorMsg, 'error');

    return;

  }

  // ? CONFIGURAR TOGGLES DE SENHA

  const togglePasswordButton = document.getElementById('toggle-password');
  if (togglePasswordButton) {
    togglePasswordButton.addEventListener('click', function() {
      const passwordInput = document.getElementById('password');
      const icon = this.querySelector('span');

      if (!passwordInput || !icon) return;

      const isHidden = passwordInput.type === 'password';
      passwordInput.type = isHidden ? 'text' : 'password';
      icon.textContent = isHidden ? 'visibility_off' : 'visibility';
      this.setAttribute('aria-pressed', isHidden ? 'true' : 'false');
    });
  }


  // Verificar se o authService está disponível

  if (typeof authService === 'undefined') {

    const errorMsg = 'Sistema de autenticação não carregado. Recarregue a página.';

    console.error('🔴 [LOGIN] CRÍTICO:', errorMsg);

    showFrontendNotification(errorMsg, 'error');

    return;

  }

  const getSafeReturnTo = () => {
    try {
      const params = new URLSearchParams(window.location.search);
      const value = (params.get('returnTo') || '').trim();
      if (!value) return null;
      if (value.length > 2048) return null;
      if (!value.startsWith('/')) return null;
      return value;
    } catch (e) {
      return null;
    }
  };

  const startOAuth = (provider) => {
    try {
      const backend = (window.BACKEND_URL || '').trim();
      const base = backend || window.location.origin;
      const url = new URL(`/api/auth/oauth/${provider}`, base);
      const returnTo = getSafeReturnTo();
      if (returnTo) url.searchParams.set('returnTo', returnTo);
      window.location.href = url.toString();
    } catch (e) {
      showFrontendNotification('Não foi possível iniciar login social', 'error');
    }
  };

  const googleBtn = document.getElementById('login-google');
  if (googleBtn) {
    googleBtn.addEventListener('click', () => startOAuth('google'));
  }
  const linkedInBtn = document.getElementById('login-linkedin');
  if (linkedInBtn) {
    linkedInBtn.addEventListener('click', () => startOAuth('linkedin'));
  }





  (async () => {
    try {
      const hash = (window.location.hash || '').replace(/^#/, '');
      const hashParams = new URLSearchParams(hash);
      const oauthToken = (hashParams.get('token') || '').trim();
      const oauthError = (hashParams.get('error') || '').trim();
      const provider = (hashParams.get('provider') || '').trim();

      if (oauthError) {
        showFrontendNotification(`Falha no login ${provider ? `(${provider})` : ''}`, 'error');
      }

      if (oauthToken) {
        try {
          localStorage.setItem('fin_token', oauthToken);
          if (typeof authService.setAuthCookie === 'function') {
            authService.setAuthCookie(oauthToken);
          }
        } catch (e) {
        }

        try {
          window.history.replaceState(null, document.title, window.location.pathname + window.location.search);
        } catch (e) {
        }

        const profile = await authService.getProfile();
        if (profile && profile.success && profile.data?.user) {
          const user = profile.data.user;
          const returnTo = getSafeReturnTo();
          if (String(user.role || '').toLowerCase() === 'admin') {
            window.location.href = '../admin/index.html';
            return;
          }
          if (returnTo) {
            window.location.href = returnTo;
            return;
          }
          window.location.href = '../dashboard/';
          return;
        }

        try {
          localStorage.removeItem('fin_token');
          localStorage.removeItem('fin_user');
          if (typeof authService.clearAuthCookie === 'function') {
            authService.clearAuthCookie();
          }
        } catch (e) {
        }

        showFrontendNotification('Falha ao finalizar login social', 'error');
      }
    } catch (e) {
    }

    checkExistingAuth();
  })();





  loginForm.addEventListener('submit', async function(e) {

    e.preventDefault();

    const formData = {

      email: document.getElementById('email').value.trim(),

      password: document.getElementById('password').value

    };


    // Validação dos campos

    if (!formData.email || !formData.password) {

      const errorMsg = 'Por favor, preencha todos os campos.';

      console.warn('🟡 [LOGIN] Validação falhou - campos vazios');

      showFrontendNotification(errorMsg, 'error');

      showError(errorMsg);

      return;

    }



    if (formData.password.length < 6) {

      const errorMsg = 'A senha deve ter pelo menos 6 caracteres.';

      console.warn('🟡 [LOGIN] Validação falhou - senha muito curta');

      showFrontendNotification(errorMsg, 'warning');

      showError(errorMsg);

      return;

    }


    const submitBtn = this.querySelector('button[type="submit"]');

    const originalText = submitBtn.innerHTML;

    

    // Estado de loading

    submitBtn.innerHTML = '<span>Entrando...</span><span class="material-symbols-outlined ml-2 animate-spin">autorenew</span>';

    submitBtn.disabled = true;

    errorDiv.classList.add('hidden');

      

    try {

      const startTime = Date.now();

      const result = await authService.login(formData);

      const endTime = Date.now();
      
      if (result.success) {        

        const successMsg = 'Login realizado com sucesso! Redirecionando...';


        showSuccess(successMsg);

        // Feedback visual adicional

        submitBtn.innerHTML = '<span>✅ Sucesso!</span>';

        submitBtn.classList.add('bg-success', 'hover:bg-success');

        

        // Redirecionamento

        setTimeout(() => {

          if (typeof authService.redirectBasedOnRole === 'function') {

            const user = authService.getCurrentUser();
            const returnTo = getSafeReturnTo();
            if (user && String(user.role || '').toLowerCase() === 'admin') {
              window.location.href = '../admin/index.html';
              return;
            }
            if (returnTo) {
              window.location.href = returnTo;
              return;
            }
            window.location.href = '../dashboard/';

          } else {

            const user = authService.getCurrentUser();
            const returnTo = getSafeReturnTo();
            if (user && String(user.role || '').toLowerCase() === 'admin') {
              window.location.href = '../admin/index.html';
              return;
            }
            if (returnTo) {
              window.location.href = returnTo;
              return;
            }
            window.location.href = '../dashboard/';

          }

        }, 2000);



      } else {

        console.error('🔴 [LOGIN] FALHA NO LOGIN:', result.message);

        const errorMsg = result.message || 'Email ou senha incorretos.';

        showFrontendNotification(errorMsg, 'error');

        showError(errorMsg);

        

        // Feedback visual de erro

        submitBtn.innerHTML = '<span>❌ Erro</span>';

        setTimeout(() => {

          submitBtn.innerHTML = originalText;

          submitBtn.classList.remove('bg-success', 'hover:bg-success');

        }, 2000);

      }

    } catch (error) {

      console.error('🔴 [LOGIN] ERRO NA REQUISIÇÃO:', error.message);

      const errorMsg = 'Erro de conexão. Verifique sua internet.';

      showFrontendNotification(errorMsg, 'error');

      showError(errorMsg);

      

      // Feedback visual de erro de rede

      submitBtn.innerHTML = '<span>🌐 Erro de Rede</span>';

      setTimeout(() => {

        submitBtn.innerHTML = originalText;

      }, 2000);

    } finally {

      setTimeout(() => {

        submitBtn.innerHTML = originalText;

        submitBtn.disabled = false;

        submitBtn.classList.remove('bg-success', 'hover:bg-success');

      }, 2000);

    }

  });



  async function checkExistingAuth() {

    try {

      

      const token = localStorage.getItem('fin_token');

      if (token && authService.isValidToken && authService.isValidToken(token)) {

        showFrontendNotification('Usuário já autenticado. Redirecionando...', 'info');

        

        const profile = await authService.getProfile();

        if (profile.success) {

          setTimeout(() => {

            const user = profile.data.user;

            const redirectMsg = user.role === 'admin' ? 

              'Redirecionando para painel administrativo...' : 

              'Redirecionando para dashboard...';

            

            showFrontendNotification(redirectMsg, 'success');

            

            setTimeout(() => {

            const returnTo = getSafeReturnTo();
            if (String(user.role || '').toLowerCase() === 'admin') {
              window.location.href = '../admin/index.html';
              return;
            }
            if (returnTo) {
              window.location.href = returnTo;
              return;
            }
            window.location.href = '../dashboard/';

            }, 1000);

          }, 500);

        }

      }

    } catch (error) {

      console.error('🔴 [LOGIN] Erro ao verificar autenticação:', error);

    }

  }



  function showError(message) {

    errorDiv.textContent = message;

    errorDiv.classList.remove('hidden');

    errorDiv.classList.remove('bg-green-100', 'text-green-700', 'dark:bg-green-900/30', 'dark:text-green-400');

    errorDiv.classList.add('bg-red-100', 'text-red-700', 'dark:bg-red-900/30', 'dark:text-red-400');

  }



  function showSuccess(message) {

    errorDiv.textContent = message;

    errorDiv.classList.remove('hidden');

    errorDiv.classList.remove('bg-red-100', 'text-red-700', 'dark:bg-red-900/30', 'dark:text-red-400');

    errorDiv.classList.add('bg-green-100', 'text-green-700', 'dark:bg-green-900/30', 'dark:text-green-400');

  }

});



const style = document.createElement('style');

style.textContent = `

  @keyframes spin {

    from { transform: rotate(0deg); }

    to { transform: rotate(360deg); }

  }

  .animate-spin {

    animation: spin 1s linear infinite;

  }



  /* Animações para notificações */

  #notification-container {

    pointer-events: none;

  }



  #notification-container > div {

    pointer-events: auto;

    transition: all 0.3s cubic-bezier(0.4, 0, 0.2, 1);

  }



  /* Efeito de shimmer no botão de login durante loading */

  .login-btn:disabled {

    position: relative;

    overflow: hidden;

  }



  .login-btn:disabled::after {

    content: '';

    position: absolute;

    top: 0;

    left: -100%;

    width: 100%;

    height: 100%;

    background: linear-gradient(90deg, transparent, rgba(255,255,255,0.3), transparent);

    animation: shimmer 1.5s infinite;

  }



  @keyframes shimmer {

    0% { left: -100%; }

    100% { left: 100%; }

  }



  /* Feedback visual para inputs */

  .input-field:valid {

    border-color: #10B981;

  }



  .input-field:invalid:not(:placeholder-shown) {

    border-color: #EF4444;

  }

`;

document.head.appendChild(style);
