(() => {
  if (typeof window === 'undefined') return;
  if (!window.BACKEND_URL) {
    const protocol = window.location.protocol || 'http:';
    const host = window.location.hostname || 'localhost';
    const port = window.location.port;
    const backendPort = port && (port === '10000' || port === '3000' || port === '5500') ? '5000' : (port || '5000');
    window.BACKEND_URL = `${protocol}//${host}${backendPort ? `:${backendPort}` : ''}`;
  }
  if (!window.API_BASE && window.BACKEND_URL) {
    window.API_BASE = `${window.BACKEND_URL}/api`;
  }
})();

class AuthService {
  constructor() {
    this.baseURL = `${BACKEND_URL}/api`;
    this.API_BASE_URL = this.baseURL;
    this.isRefreshing = false;
    this.isRedirecting = false;
  }

  setAuthCookie(token) {
    if (!token) return;
    const maxAge = 60 * 60 * 24; // 1 day
    document.cookie = `fin_token=${encodeURIComponent(token)}; Max-Age=${maxAge}; Path=/; SameSite=Lax`;
  }

  getAuthCookie() {
    const match = document.cookie.match(/(?:^|; )fin_token=([^;]+)/);
    if (!match) return null;
    try {
      return decodeURIComponent(match[1]);
    } catch (error) {
      return match[1];
    }
  }

  clearAuthCookie() {
    document.cookie = 'fin_token=; Max-Age=0; Path=/; SameSite=Lax';
  }

  getToken() {
    const token = localStorage.getItem('fin_token') || this.getAuthCookie();
    if (token && !localStorage.getItem('fin_token')) {
      localStorage.setItem('fin_token', token);
    }
    return token;
  }

  clearClientState(options = {}) {
    const { clearSessionStorage = false, preserveKeys = [] } = options;
    const preserved = {};

    if (Array.isArray(preserveKeys) && preserveKeys.length) {
      preserveKeys.forEach((key) => {
        try {
          const value = localStorage.getItem(key);
          if (value !== null) {
            preserved[key] = value;
          }
        } catch (error) {
          console.warn('Nao foi possivel preservar chave do localStorage:', key, error);
        }
      });
    }

    try {
      localStorage.clear();
    } catch (error) {
      console.warn('Nao foi possivel limpar localStorage:', error);
    }

    Object.keys(preserved).forEach((key) => {
      try {
        localStorage.setItem(key, preserved[key]);
      } catch (error) {
        console.warn('Nao foi possivel restaurar chave do localStorage:', key, error);
      }
    });

    if (clearSessionStorage) {
      try {
        sessionStorage.clear();
      } catch (error) {
        console.warn('Nao foi possivel limpar sessionStorage:', error);
      }
    }

    try {
      if (typeof document !== 'undefined') {
        const cookies = document.cookie ? document.cookie.split(';') : [];
        const hostname = window.location.hostname;
        cookies.forEach((cookie) => {
          const eqPos = cookie.indexOf('=');
          const name = (eqPos > -1 ? cookie.substring(0, eqPos) : cookie).trim();
          if (!name) return;
          const expired = 'Thu, 01 Jan 1970 00:00:00 GMT';
          document.cookie = `${name}=; Expires=${expired}; Path=/`;
          document.cookie = `${name}=; Expires=${expired}; Path=/; Domain=${hostname}`;
          document.cookie = `${name}=; Expires=${expired}; Path=/; Domain=.${hostname}`;
        });
      }
    } catch (error) {
      console.warn('Nao foi possivel limpar cookies:', error);
    }

    this.clearAuthCookie();
  }

  // Pega o token atual do localStorage
  getAuthHeaders() {
    const token = this.getToken();
    const headers = { 'Content-Type': 'application/json' };
    if (token) headers['Authorization'] = `Bearer ${token}`;
    return headers;
  }

  // Verifica se o token é válido
  isValidToken(token) {
    if (!token) return false;

    try {
      const payload = JSON.parse(atob(token.split('.')[1]));
      const now = Date.now() / 1000;
      return payload.exp > now;
    } catch (error) {
      return false;
    }
  }

  // 🔐 RECUPERAÇÃO DE SENHA - CORRIGIDA
  async forgotPassword(email) {
    try {

      const response = await fetch(`${this.baseURL}/auth/forgot-password`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ email })
      });

      // Verifica se a resposta está vazia
      if (response.status === 204) {
        return {
          success: true,
          message: 'Email de recuperação enviado com sucesso'
        };
      }

      // Tenta parsear JSON apenas se houver conteúdo
      const text = await response.text();
      let result;

      if (text) {
        result = JSON.parse(text);
      } else {
        // Resposta vazia - considerar sucesso
        return {
          success: true,
          message: 'Email de recuperação enviado com sucesso'
        };
      }

      if (!response.ok) {
        throw new Error(result.message || 'Erro ao solicitar recuperação');
      }

      return {
        success: true,
        message: result.message || 'Email de recuperação enviado com sucesso',
        data: result.data
      };

    } catch (error) {
      console.error('🔴 [AUTH] Erro na recuperação de senha:', error);

      // Tratamento específico para erro de JSON
      if (error instanceof SyntaxError) {
        return {
          success: true,
          message: 'Solicitação processada com sucesso'
        };
      }

      return {
        success: false,
        message: error.message || 'Erro ao processar solicitação',
        error: error
      };
    }
  }

  // 🔐 REDEFINIÇÃO DE SENHA
  async resetPassword(token, newPassword, email = null) {
    try {

      const requestBody = { token, newPassword };
      if (email) {
        requestBody.email = email;
      }

      const response = await fetch(`${this.baseURL}/auth/reset-password`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(requestBody)
      });

      const text = await response.text();
      let result;

      if (text) {
        result = JSON.parse(text);
      } else {
        throw new Error('Resposta vazia do servidor');
      }

      if (!response.ok) {
        throw new Error(result.message || 'Erro ao redefinir senha');
      }

      return {
        success: true,
        message: 'Senha redefinida com sucesso',
        data: result.data
      };

    } catch (error) {
      console.error('🔴 [AUTH] Erro na redefinição de senha:', error);
      return {
        success: false,
        message: error.message,
        error: error
      };
    }
  }

  // 🔐 VERIFICAR TOKEN DE REDEFINIÇÃO
  async verifyResetToken(token) {
    try {

      const response = await fetch(`${this.baseURL}/auth/verify-reset-token`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ token })
      });

      const text = await response.text();
      let result;

      if (text) {
        result = JSON.parse(text);
      } else {
        throw new Error('Resposta vazia do servidor');
      }

      if (!response.ok) {
        throw new Error(result.message || 'Token inválido ou expirado');
      }

      return {
        success: true,
        message: 'Token válido',
        data: result.data
      };

    } catch (error) {
      console.error('🔴 [AUTH] Token inválido:', error);
      return {
        success: false,
        message: error.message,
        error: error
      };
    }
  }

  async register(userData) {
    try {
      const response = await fetch(`${this.baseURL}/auth/register`, {
        method: 'POST',
        headers: this.getAuthHeaders(),
        body: JSON.stringify(userData)
      });

      const data = await response.json();

      if (data.success && data.data?.token) {
        localStorage.setItem('fin_token', data.data.token);
        localStorage.setItem('fin_user', JSON.stringify(data.data.user));
        this.setAuthCookie(data.data.token);
        window.dispatchEvent(new Event('authChange'));
      }

      return data;

    } catch (error) {
      console.error('Erro no registro:', error);
      return { success: false, message: 'Erro de conexão com o servidor' };
    }
  }

  async login(credentials) {
    try {
      this.clearClientState({ clearSessionStorage: false, preserveKeys: ['theme'] });
      const response = await fetch(`${this.baseURL}/auth/login`, {
        method: 'POST',
        headers: this.getAuthHeaders(),
        body: JSON.stringify(credentials)
      });

      const data = await response.json();

      if (data.success && data.data?.token) {
        localStorage.setItem('fin_token', data.data.token);
        localStorage.setItem('fin_user', JSON.stringify(data.data.user));
        this.setAuthCookie(data.data.token);
        window.dispatchEvent(new Event('authChange'));
      }

      return data;

    } catch (error) {
      console.error('Erro no login:', error);
      return { success: false, message: 'Erro de conexão com o servidor' };
    }
  }

  redirectBasedOnRole(user = null) {
    const currentUser = user || this.getCurrentUser();
    if (!currentUser) {
      window.location.href = '/login';
      return;
    }

    if (currentUser.role === 'admin' || currentUser.role === 'administrator') {
      window.location.href = '../admin/index.html';
    } else {
      window.location.href = '../dashboard/';
    }
  }

  shouldRedirectToAdmin(user, currentPath) {
    if (!user) return false;
    const isAdmin = user.role === 'admin' || user.role === 'administrator';
    if (!isAdmin) return false;

    const path = (currentPath || '').toLowerCase();
    if (path.includes('/admin')) return false;
    return '../admin/index.html';
  }

  logout() {
    this.clearClientState({ clearSessionStorage: true, preserveKeys: ['theme'] });
    window.dispatchEvent(new Event('authChange'));

    if (this.isRedirecting) {
      return;
    }

    this.isRedirecting = true;
    window.location.href = '/login';
  }

  isAuthenticated() {
    const token = this.getToken();
    if (!token) {
      return false;
    }
    if (!this.isValidToken(token)) {
      this.logout();
      return false;
    }
    return true;
  }

  getCurrentUser() {
    const userStr = localStorage.getItem('fin_user');
    if (userStr) {
      try {
        return JSON.parse(userStr);
      } catch (error) {
        console.error('Erro ao parsear usuário:', error);
        return null;
      }
    }
    return null;
  }

  async getProfile() {
    try {
      const response = await fetch(`${this.baseURL}/auth/profile`, {
        method: 'GET',
        headers: this.getAuthHeaders()
      });

      if (response.status === 401) {
        this.logout();
        return { success: false, message: 'Token inválido ou expirado' };
      }

      const data = await response.json();

      if (data.success && data.data?.user) {
        localStorage.setItem('fin_user', JSON.stringify(data.data.user));
        localStorage.removeItem('user_avatar_base64');
        localStorage.removeItem('user_avatar');
        window.dispatchEvent(new Event('authChange'));
      }

      return data;

    } catch (error) {
      console.error('Erro ao buscar perfil:', error);
      return {
        success: false,
        message: 'Erro de conexão com o servidor',
        offline: true
      };
    }
  }

  checkAuth() {
    return new Promise((resolve) => {
      const token = this.getToken();
      if (!token) {
        resolve(false);
        return;
      }
      if (this.isValidToken(token)) {
        resolve(true);
      } else {
        this.logout();
        resolve(false);
      }
    });
  }

  // 🔄 ATUALIZAR PERFIL DO USUÁRIO
  async updateProfile(profileData) {
    try {

      const response = await fetch(`${this.baseURL}/auth/profile`, {
        method: 'PUT',
        headers: this.getAuthHeaders(),
        body: JSON.stringify(profileData)
      });

      const result = await response.json();

      if (result.success && result.data?.user) {
        // Atualizar localStorage
        localStorage.setItem('fin_user', JSON.stringify(result.data.user));
        window.dispatchEvent(new Event('authChange'));

      }

      return result;

    } catch (error) {
      console.error('🔴 [AUTH] Erro ao atualizar perfil:', error);
      return {
        success: false,
        message: 'Erro de conexão com o servidor'
      };
    }
  }

  // 🔄 ATUALIZAR SENHA
  async updatePassword(passwordData) {
    try {

      const response = await fetch(`${this.baseURL}/auth/password`, {
        method: 'PUT',
        headers: this.getAuthHeaders(),
        body: JSON.stringify(passwordData)
      });

      const result = await response.json();
      return result;

    } catch (error) {
      console.error('🔴 [AUTH] Erro ao atualizar senha:', error);
      return {
        success: false,
        message: 'Erro de conexão com o servidor'
      };
    }
  }

  // 🔄 ATUALIZAR AVATAR
  async updateAvatar(formData) {
    try {

      const response = await fetch(`${this.baseURL}/auth/avatar`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${localStorage.getItem('fin_token')}`
        },
        body: formData
      });

      const result = await response.json();

      if (result.success && result.data?.user) {
        // Atualizar localStorage
        const currentUser = JSON.parse(localStorage.getItem('fin_user') || '{}');
        const updatedUser = { ...currentUser, ...result.data.user };
        localStorage.setItem('fin_user', JSON.stringify(updatedUser));
        window.dispatchEvent(new Event('authChange'));
      }

      return result;

    } catch (error) {
      console.error('🔴 [AUTH] Erro ao atualizar avatar:', error);
      return {
        success: false,
        message: 'Erro de conexão com o servidor'
      };
    }
  }

}

const authService = new AuthService();

async function initHeader() {
  const token = authService.getToken();
  const isLoggedIn = token && authService.isValidToken(token);
  const user = authService.getCurrentUser();

  const signInLinks = document.querySelectorAll('a[href*="login"]');
  const signUpLinks = document.querySelectorAll('a[href*="register"]');

  if (isLoggedIn && user) {
    signInLinks.forEach(el => { el.style.display = 'none'; });
    signUpLinks.forEach(el => { el.style.display = 'none'; });

    const userGreeting = document.getElementById('header-user-greeting');
    if (userGreeting) {
      userGreeting.textContent = user.name || user.email || 'Conta';
      userGreeting.style.display = '';
    }

    const nav = document.querySelector('header nav') || document.querySelector('header .nav-links');
    if (nav && !nav.querySelector('a[href*="dashboard"]')) {
      const dashLink = document.createElement('a');
      dashLink.href = '/src/dashboard/';
      dashLink.textContent = 'Dashboard';
      dashLink.className = 'text-white hover:text-primary transition-colors';
      nav.appendChild(dashLink);
    }
  } else {
    // Ensure sign-in / sign-up links are visible
    signInLinks.forEach(el => { el.style.display = ''; });
    signUpLinks.forEach(el => { el.style.display = ''; });
  }
}

/**
 * Returns the current user object from the server (or cached localStorage).
 * @returns {Promise<{user: object|null}>}
 */
async function me() {
  const token = authService.getToken();
  if (!token || !authService.isValidToken(token)) {
    return { user: null };
  }
  try {
    const result = await authService.getProfile();
    if (result && result.success && result.data?.user) {
      return { user: result.data.user };
    }
  } catch (e) { /* ignore */ }
  // Fallback to cached user
  return { user: authService.getCurrentUser() };
}

// Expose globals so both plain <script> pages and main.js can access them
window.initHeader = initHeader;
window.me = me;
