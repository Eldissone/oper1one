// forgot-password.js - SISTEMA DE RECUPERAÇÃO DE SENHA CORRIGIDO
document.addEventListener('DOMContentLoaded', function() {
  console.log('🔐 [FORGOT-PASSWORD] Sistema de recuperação carregado');
  
  const form = document.getElementById('forgot-password-form');
  const errorDiv = document.getElementById('form-error');
  const successDiv = document.getElementById('form-success');
  
  if (!form) {
    console.error('🔴 [FORGOT-PASSWORD] Formulário não encontrado');
    return;
  }

  // ✅ INICIALIZAR SISTEMA
  function initializeForgotPassword() {
    const urlParams = new URLSearchParams(window.location.search);
    const email = urlParams.get('email');
    const message = urlParams.get('message');
    
    if (email) {
      document.getElementById('email').value = email;
    }

    if (message === 'recovery_email_sent') {
      showFrontendNotification('Email de recuperação enviado com sucesso!', 'success');
    }
  }

  initializeForgotPassword();

  // ✅ ENVIO DO FORMULÁRIO - CORRIGIDO
  form.addEventListener('submit', async function(e) {
    e.preventDefault();
    
    const email = document.getElementById('email').value.trim();
    const submitBtn = this.querySelector('button[type="submit"]');
    
    console.log('📧 [FORGOT-PASSWORD] Solicitando recuperação para:', email);
    
    // Validação
    if (!isValidEmail(email)) {
      showError('Por favor, insira um email válido');
      return;
    }

    // Mostrar loading
    showLoading(submitBtn, 'Enviando...');
    hideMessages();

    try {
      const result = await authService.forgotPassword(email);
      
      if (result.success) {
        console.log('✅ [FORGOT-PASSWORD] Solicitação processada com sucesso');
        
        showSuccess(result.message || 'Link de recuperação enviado com sucesso!');
        showFrontendNotification('Email enviado! Verifique sua caixa de entrada.', 'success');
        
        // Feedback visual
        submitBtn.innerHTML = '<span>Email Enviado!</span>';
        submitBtn.classList.remove('bg-primary');
        submitBtn.classList.add('bg-success', 'hover:bg-success');
        submitBtn.disabled = true;
        
        // Redirecionar após sucesso
        setTimeout(() => {
          window.location.href = 'login.html?message=recovery_email_sent';
        }, 3000);
        
      } else {
        throw new Error(result.message || 'Erro ao enviar solicitação');
      }
      
    } catch (error) {
      console.error('🔴 [FORGOT-PASSWORD] Erro:', error);
      
      let errorMessage = error.message;
      
      if (error.message.includes('NetworkError') || error.message.includes('Failed to fetch')) {
        errorMessage = 'Erro de conexão com o servidor. Verifique se o servidor está rodando na porta 5000.';
      } else if (error.message.includes('JSON')) {
        errorMessage = 'Erro na comunicação com o servidor. Tente novamente.';
      }
      
      showError(errorMessage);
      showFrontendNotification(errorMessage, 'error');
      
      // Restaurar botão
      hideLoading(submitBtn, 'Enviar Link de Recuperação');
    }
  });

  // ✅ FUNÇÕES AUXILIARES (mantidas iguais)
  function isValidEmail(email) {
    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    return emailRegex.test(email);
  }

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
        <span class="material-symbols-outlined ml-2">send</span>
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

  // ✅ SISTEMA DE NOTIFICAÇÕES (mantido igual)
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
});