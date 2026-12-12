// register.js - SISTEMA DE LOGS VISUAL NO FRONTEND
document.addEventListener('DOMContentLoaded', function() {
  
  const registerForm = document.getElementById('register-form');
  const errorDiv = document.getElementById('register-error');
  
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

  if (!registerForm) {
    const errorMsg = 'Formulário de registro não encontrado. Recarregue a página.';
    showFrontendNotification(errorMsg, 'error');
    return;
  }

  showFrontendNotification('Sistema de registro carregado', 'info');

  // Verificar se o authService está disponível
  if (typeof authService === 'undefined') {
    const errorMsg = 'Sistema de autenticação não carregado. Recarregue a página.';
    showFrontendNotification(errorMsg, 'error');
    return;
  }

  showFrontendNotification('Sistema de registro pronto', 'success');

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
      showFrontendNotification('Não foi possível iniciar cadastro social', 'error');
    }
  };

  const googleBtn = document.getElementById('register-google');
  if (googleBtn) {
    googleBtn.addEventListener('click', () => startOAuth('google'));
  }
  const linkedInBtn = document.getElementById('register-linkedin');
  if (linkedInBtn) {
    linkedInBtn.addEventListener('click', () => startOAuth('linkedin'));
  }

  // ✅ CONFIGURAR TOGGLES DE SENHA
  document.getElementById('toggle-password')?.addEventListener('click', function() {
    const passwordInput = document.getElementById('password');
    const icon = this.querySelector('span');
    
    if (passwordInput.type === 'password') {
      passwordInput.type = 'text';
      icon.textContent = 'visibility_off';
    } else {
      passwordInput.type = 'password';
      icon.textContent = 'visibility';
    }
  });
  
  document.getElementById('toggle-confirm-password')?.addEventListener('click', function() {
    const passwordInput = document.getElementById('confirmPassword');
    const icon = this.querySelector('span');
    
    if (passwordInput.type === 'password') {
      passwordInput.type = 'text';
      icon.textContent = 'visibility_off';
    } else {
      passwordInput.type = 'password';
      icon.textContent = 'visibility';
    }
  });

  document.getElementById('password')?.addEventListener('input', function() {
    const password = this.value;
    const strengthBar = document.getElementById('password-strength-bar');
    const strengthText = document.getElementById('password-strength-text');
    
    if (!strengthBar || !strengthText) return;
    
    let strength = 0;
    let text = 'Muito fraca';
    let colorClass = 'bg-red-500';
    let message = 'Adicione mais caracteres e variedade';
    
    // Critérios de força
    const hasMinLength = password.length >= 8;
    const hasLowerCase = /[a-z]/.test(password);
    const hasUpperCase = /[A-Z]/.test(password);
    const hasNumbers = /[0-9]/.test(password);
    const hasSpecialChars = /[^A-Za-z0-9]/.test(password);
    
    // Calcular força
    if (hasMinLength) strength += 20;
    if (hasLowerCase) strength += 20;
    if (hasUpperCase) strength += 20;
    if (hasNumbers) strength += 20;
    if (hasSpecialChars) strength += 20;
    
    // Determinar nível e mensagem
    if (strength >= 90) {
      text = 'Muito forte 🔒';
      colorClass = 'bg-green-600';
      message = 'Excelente! Sua senha é muito segura';
    } else if (strength >= 70) {
      text = 'Forte 👍';
      colorClass = 'bg-green-500';
      message = 'Boa senha! Pode melhorar com caracteres especiais';
    } else if (strength >= 50) {
      text = 'Média ⚠️';
      colorClass = 'bg-yellow-500';
      message = 'Senha razoável. Adicione maiúsculas e números';
    } else if (strength >= 30) {
      text = 'Fraca 🟡';
      colorClass = 'bg-orange-500';
      message = 'Senha fraca. Use pelo menos 8 caracteres';
    } else {
      text = 'Muito fraca 🔴';
      colorClass = 'bg-red-500';
      message = 'Muito curta ou sem variedade';
    }
    
    // Atualizar UI
    strengthBar.style.width = `${strength}%`;
    strengthBar.className = `h-2 rounded-full transition-all duration-500 ${colorClass}`;
    strengthText.innerHTML = `
      <span class="font-semibold">${text}</span>
      <span class="text-xs block mt-1 text-gray-600 dark:text-gray-400">${message}</span>
    `;
    
    
  });

  // ✅ VALIDAÇÃO EM TEMPO REAL DOS CAMPOS
  document.getElementById('email')?.addEventListener('blur', function() {
    const email = this.value.trim();
    if (email && !isValidEmail(email)) {
      showFrontendNotification('Formato de email inválido', 'warning');
    }
  });

  document.getElementById('confirmPassword')?.addEventListener('input', function() {
    const password = document.getElementById('password').value;
    const confirmPassword = this.value;
    
    if (confirmPassword && password !== confirmPassword) {
      // showFrontendNotification('As senhas não coincidem', 'warning');
    } else if (confirmPassword && password === confirmPassword) {
      // showFrontendNotification('Senhas coincidem ✅', 'success');
    }
  });

  registerForm.addEventListener('submit', async function(e) {
    e.preventDefault();
        
    // Coletar dados do formulário
    const formData = {
      firstName: document.getElementById('firstName').value.trim(),
      lastName: document.getElementById('lastName').value.trim(),
      email: document.getElementById('email').value.trim(),
      password: document.getElementById('password').value,
      confirmPassword: document.getElementById('confirmPassword').value
    };
    
    const terms = document.getElementById('terms').checked;
    
    // ✅ VALIDAÇÃO DETALHADA
    let validationErrors = [];
    
    if (!formData.firstName) validationErrors.push('Nome é obrigatório');
    if (!formData.lastName) validationErrors.push('Sobrenome é obrigatório');
    if (!formData.email) validationErrors.push('Email é obrigatório');
    if (!formData.password) validationErrors.push('Senha é obrigatória');
    if (!formData.confirmPassword) validationErrors.push('Confirmação de senha é obrigatória');
    
    if (formData.email && !isValidEmail(formData.email)) {
      validationErrors.push('Formato de email inválido');
    }
    
    if (!terms) {
      validationErrors.push('Você deve aceitar os Termos de Serviço');
    }
    
    if (formData.password !== formData.confirmPassword) {
      validationErrors.push('As senhas não coincidem');
    }
    
    if (formData.password.length < 8) {
      validationErrors.push('A senha deve ter pelo menos 8 caracteres');
    }

    if (validationErrors.length > 0) {
      const errorMsg = validationErrors.join(', ');
      showFrontendNotification(errorMsg, 'error');
      showError(errorMsg);
      return;
    }

    showFrontendNotification('Tudo certo! Criando sua conta...', 'success');
    
    // Mostrar loading
    const submitBtn = this.querySelector('button[type="submit"]');
    const originalText = submitBtn.innerHTML;
    submitBtn.innerHTML = '<span>Criando conta...</span><span class="material-symbols-outlined ml-2 animate-spin">autorenew</span>';
    submitBtn.disabled = true;
    
    try {
      showFrontendNotification('Conectando com o servidor...', 'info');
      
      const startTime = Date.now();
      const result = await authService.register({
        firstName: formData.firstName,
        lastName: formData.lastName,
        email: formData.email,
        password: formData.password
      });
      const endTime = Date.now();
   
      if (result.success) {
        
        const successMsg = 'Conta criada com sucesso! Redirecionando...';
        showFrontendNotification(successMsg, 'success');
        showSuccess(successMsg);
        
        // Feedback visual adicional
        submitBtn.innerHTML = '<span>✅ Conta Criada!</span>';
        submitBtn.classList.add('bg-success', 'hover:bg-success');
        
        // Redirecionamento
        setTimeout(() => {
          showFrontendNotification('Bem-vindo! Redirecionando para o dashboard...', 'success');
          window.location.href = '../dashboard/';
        }, 2000);

      } else {
        console.error('🔴 [REGISTER] FALHA NO REGISTRO:', {
          message: result.message,
          error: result.error
        });
        
        const errorMsg = result.message || 'Erro ao criar conta. Tente novamente.';
        showFrontendNotification(errorMsg, 'error');
        showError(errorMsg);
        
        // Feedback visual de erro
        submitBtn.innerHTML = '<span>❌ Erro no Registro</span>';
        setTimeout(() => {
          submitBtn.innerHTML = originalText;
          submitBtn.classList.remove('bg-success', 'hover:bg-success');
        }, 2000);
      }
      
    } catch (error) {
      console.error('🔴 [REGISTER] ERRO NA REQUISIÇÃO:', {
        error: error.message,
        type: error.name,
        stack: error.stack
      });
      
      const errorMsg = 'Erro de conexão com o servidor. Verifique sua internet.';
      showFrontendNotification(errorMsg, 'error');
      showError(errorMsg);
      
      // Feedback visual de erro de rede
      submitBtn.innerHTML = '<span>🌐 Erro de Conexão</span>';
      setTimeout(() => {
        submitBtn.innerHTML = originalText;
      }, 2000);
    } finally {
      setTimeout(() => {
        if (submitBtn.innerHTML.includes('❌') || submitBtn.innerHTML.includes('🌐')) {
          submitBtn.innerHTML = originalText;
          submitBtn.disabled = false;
          submitBtn.classList.remove('bg-success', 'hover:bg-success');
        }
      }, 2000);
    }
  });
  
  // ✅ FUNÇÕES AUXILIARES
  function isValidEmail(email) {
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    return emailRegex.test(email);
  }

  function showError(message) {
    console.error('❌ [UI] Exibindo erro:', message);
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

  // ✅ EFEITOS VISUAIS NOS INPUTS
  document.querySelectorAll('.input-field').forEach(input => {
    input.addEventListener('focus', function() {
      this.parentElement.classList.add('ring-2', 'ring-primary/30');
    });
    
    input.addEventListener('blur', function() {
      this.parentElement.classList.remove('ring-2', 'ring-primary/30');
    });
  });

});

// ✅ ADICIONAR CSS PARA ANIMAÇÕES E ESTILOS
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

  /* Efeito de shimmer no botão durante loading */
  .register-btn:disabled {
    position: relative;
    overflow: hidden;
  }

  .register-btn:disabled::after {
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

  /* Indicador de força da senha */
  .password-strength-container {
    margin-top: 0.5rem;
  }

  .password-strength-bar {
    background: #e5e7eb;
    border-radius: 0.25rem;
    overflow: hidden;
    height: 0.5rem;
  }

  /* Validação visual dos inputs */
  .input-field:valid {
    border-color: #10B981;
  }

  .input-field:invalid:not(:placeholder-shown) {
    border-color: #EF4444;
  }

  .terms-checkbox:checked {
    background-color: #FF7A00;
    border-color: #FF7A00;
  }
`;
document.head.appendChild(style);
