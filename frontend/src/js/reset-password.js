// reset-password.js - SISTEMA DE REDEFINIÇÃO DE SENHA
document.addEventListener('DOMContentLoaded', function() {
  console.log('🔐 [RESET-PASSWORD] Sistema de redefinição carregado');
  
  const form = document.getElementById('reset-password-form');
  const errorDiv = document.getElementById('form-error');
  const successDiv = document.getElementById('form-success');
  
  if (!form) {
    console.error('🔴 [RESET-PASSWORD] Formulário não encontrado');
    return;
  }

  // ✅ INICIALIZAR SISTEMA
  function initializeResetPassword() {
    
    // Verificar token na URL
    const urlParams = new URLSearchParams(window.location.search);
    const token = urlParams.get('token');
    const email = urlParams.get('email');
    
    if (!token) {
      showError('Link de redefinição inválido ou expirado');
      showFrontendNotification('Link inválido. Solicite um novo link de recuperação.', 'error');
      return;
    }
    
    if (email) {
      console.log('📧 [RESET-PASSWORD] Redefinindo senha para:', email);
    }
    
    // Verificar token com a API
    verifyToken(token);
    
    // Configurar toggles de senha
    setupPasswordToggles();
    setupPasswordStrength();
  }

  // ✅ VERIFICAR TOKEN
  async function verifyToken(token) {
    try {
      const result = await authService.verifyResetToken(token);
      if (!result.success) {
        throw new Error(result.message);
      }
    } catch (error) {
      console.error('🔴 [RESET-PASSWORD] Token inválido:', error);
      showError(error.message);
    }
  }

  // ✅ CONFIGURAR TOGGLES DE SENHA
  function setupPasswordToggles() {
    document.querySelectorAll('.password-toggle').forEach(toggle => {
      toggle.addEventListener('click', function() {
        const targetId = this.getAttribute('data-target');
        const passwordInput = document.getElementById(targetId);
        const icon = this.querySelector('span');
        
        if (passwordInput.type === 'password') {
          passwordInput.type = 'text';
          icon.textContent = 'visibility_off';
        } else {
          passwordInput.type = 'password';
          icon.textContent = 'visibility';
        }
      });
    });
  }

  // ✅ CONFIGURAR INDICADOR DE FORÇA DA SENHA
  function setupPasswordStrength() {
    const passwordInput = document.getElementById('new-password');
    const strengthBar = document.getElementById('password-strength-bar');
    const strengthText = document.getElementById('password-strength-text');
    
    if (!passwordInput || !strengthBar || !strengthText) return;
    
    passwordInput.addEventListener('input', function() {
      const password = this.value;
      let strength = 0;
      let text = 'fraca';
      let color = 'text-red-500';
      
      // Critérios de força
      if (password.length >= 8) strength += 25;
      if (/[a-z]/.test(password)) strength += 25;
      if (/[A-Z]/.test(password)) strength += 25;
      if (/[0-9]/.test(password)) strength += 25;
      
      // Determinar nível
      if (strength >= 90) {
        text = 'muito forte';
        color = 'text-green-600';
      } else if (strength >= 70) {
        text = 'forte';
        color = 'text-green-500';
      } else if (strength >= 50) {
        text = 'média';
        color = 'text-yellow-500';
      } else {
        text = 'fraca';
        color = 'text-red-500';
      }
      
      // Atualizar UI
      strengthBar.style.width = `${strength}%`;
      strengthBar.className = `progress-fill ${color.replace('text-', 'bg-')}`;
      strengthText.innerHTML = `Força da senha: <span class="font-medium ${color}">${text}</span>`;
    });
  }

  // ✅ ENVIO DO FORMULÁRIO
  form.addEventListener('submit', async function(e) {
    e.preventDefault();
    
    const newPassword = document.getElementById('new-password').value;
    const confirmPassword = document.getElementById('confirm-password').value;
    const submitBtn = this.querySelector('button[type="submit"]');
    
    const urlParams = new URLSearchParams(window.location.search);
    const token = urlParams.get('token');
    const email = urlParams.get('email');
    
    // Validações
    if (newPassword.length < 8) {
      showError('A senha deve ter pelo menos 8 caracteres');
      return;
    }
    
    if (newPassword !== confirmPassword) {
      showError('As senhas não coincidem');
      return;
    }
    
    if (!token) {
      showError('Token de redefinição inválido');
      return;
    }

    // Mostrar loading
    showLoading(submitBtn, 'Redefinindo...');
    hideMessages();

    try {
      // Chamar API de redefinição de senha
      const result = await authService.resetPassword(token, newPassword, email);
      
      if (result.success) {
        showSuccess('Senha redefinida com sucesso! Redirecionando...');
        showFrontendNotification('Senha alterada com sucesso!', 'success');
        
        // Feedback visual
        submitBtn.innerHTML = '<span>✅ Senha Redefinida!</span>';
        submitBtn.classList.add('bg-success', 'hover:bg-success');
        submitBtn.disabled = true;
        
        // Redirecionar para login
        setTimeout(() => {
          window.location.href = 'login.html?message=password_reset_success';
        }, 2000);
        
      } else {
        throw new Error(result.message || 'Erro ao redefinir senha');
      }
      
    } catch (error) {
      console.error('🔴 [RESET-PASSWORD] Erro:', error);
      
      let errorMessage = 'Erro ao redefinir senha';
      
      // Tratamento específico de erros
      if (error.message.includes('token expirado')) {
        errorMessage = 'Link expirado. Solicite um novo link de recuperação.';
      } else if (error.message.includes('token inválido')) {
        errorMessage = 'Link inválido. Solicite um novo link de recuperação.';
      } else if (error.message.includes('NetworkError')) {
        errorMessage = 'Erro de conexão com o servidor. Verifique se o servidor está rodando na porta 5000.';
      } else {
        errorMessage = error.message || 'Erro ao processar redefinição';
      }
      
      showError(errorMessage);
      showFrontendNotification(errorMessage, 'error');
      
      // Restaurar botão
      hideLoading(submitBtn, 'Redefinir Senha');
    }
  });

  // ✅ FUNÇÕES AUXILIARES
  function showLoading(button, text) {
    const originalHTML = button.innerHTML;
    button.setAttribute('data-original-html', originalHTML);
    button.innerHTML = `
      <span>${text}</span>
      <span class="material-symbols-outlined ml-2 animate-spin">autorenew</span>
    `;
    button.disabled = true;
  }

  function hideLoading(button, text) {
    const originalHTML = button.getAttribute('data-original-html');
    if (originalHTML) {
      button.innerHTML = originalHTML;
    } else {
      button.innerHTML = `
        <span>${text}</span>
        <span class="material-symbols-outlined ml-2">check</span>
      `;
    }
    button.disabled = false;
  }

  function showError(message) {
    errorDiv.textContent = message;
    errorDiv.classList.remove('hidden');
    successDiv.classList.add('hidden');
  }

  function showSuccess(message) {
    successDiv.textContent = message;
    successDiv.classList.remove('hidden');
    errorDiv.classList.add('hidden');
  }

  function hideMessages() {
    errorDiv.classList.add('hidden');
    successDiv.classList.add('hidden');
  }

  function showFrontendNotification(message, type = 'info') {
    const notificationContainer = document.getElementById('notification-container') || createNotificationSystem();
    
    const notification = document.createElement('div');
    const types = {
      success: { bg: 'bg-success', text: 'text-white', icon: '✅', title: 'Sucesso' },
      error: { bg: 'bg-danger', text: 'text-white', icon: '❌', title: 'Erro' },
      warning: { bg: 'bg-warning', text: 'text-white', icon: '⚠️', title: 'Aviso' },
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

    setTimeout(() => notification.classList.remove('translate-x-full'), 10);
    setTimeout(() => {
      if (notification.parentElement) {
        notification.remove();
      }
    }, 5000);
  }

  function createNotificationSystem() {
    const container = document.createElement('div');
    container.id = 'notification-container';
    container.className = 'fixed top-4 right-4 z-50 space-y-2 max-w-sm';
    document.body.appendChild(container);
    return container;
  }

  // ✅ INICIAR SISTEMA
  initializeResetPassword();
});