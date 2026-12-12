
// JavaScript para controlar o menu mobile
// Apply saved theme as early as possible
try {
    const saved = localStorage.getItem('theme');
    if (saved === 'dark') {
        document.documentElement.classList.add('dark');
    } else if (saved === 'light') {
        document.documentElement.classList.remove('dark');
    }
} catch (e) {}

document.addEventListener('DOMContentLoaded', function () {
    const mobileMenuButton = document.getElementById('mobile-menu-button');
    const mobileMenu = document.getElementById('mobile-menu');
    const themeToggle = document.getElementById('theme-toggle');
    const themeToggleMobile = document.getElementById('theme-toggle-mobile');

    // Alternar menu mobile
    if (mobileMenuButton && mobileMenu) {
        mobileMenuButton.addEventListener('click', function () {
            mobileMenu.classList.toggle('hidden');

            // Alternar ícone do botão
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

    // Fechar menu ao clicar em um link (opcional)
    if (mobileMenu && mobileMenuButton) {
        const mobileLinks = mobileMenu.querySelectorAll('a');
        mobileLinks.forEach(link => {
            link.addEventListener('click', function () {
                mobileMenu.classList.add('hidden');
                const icon = mobileMenuButton.querySelector('svg');
                if (icon) {
                    icon.innerHTML = '<path stroke-linecap="round" stroke-linejoin="round" stroke-width="2" d="M4 6h16M4 12h16M4 18h16" />';
                }
            });
        });
    }

    // Toggle de tema (exemplo básico)
    function toggleTheme() {
        const html = document.documentElement;
        if (html.classList.contains('dark')) {
            html.classList.remove('dark');
            // Salvar preferência no localStorage
            localStorage.setItem('theme', 'light');
        } else {
            html.classList.add('dark');
            localStorage.setItem('theme', 'dark');
        }
    }

    // Adicionar evento aos botões de tema
    if (themeToggle) {
        themeToggle.addEventListener('click', toggleTheme);
    }

    if (themeToggleMobile) {
        themeToggleMobile.addEventListener('click', toggleTheme);
    }

    // Feed link in header (desktop + mobile)
    function ensureFeedLink() {
        const feedHref = '/feed';

        const desktopNav = document.querySelector('header nav.hidden.md\\:flex');
        if (desktopNav && !desktopNav.querySelector(`a[href="${feedHref}"]`)) {
            const link = document.createElement('a');
            link.href = feedHref;
            link.className = 'text-text-main dark:text-white font-medium hover:text-primary transition-colors';
            link.textContent = 'Feed';
            desktopNav.insertBefore(link, desktopNav.firstChild);
        }

        const mobileMenu = document.getElementById('mobile-menu');
        if (mobileMenu && !mobileMenu.querySelector(`a[href="${feedHref}"]`)) {
            const container = mobileMenu.querySelector('.flex.flex-col.space-y-4') || mobileMenu;
            const link = document.createElement('a');
            link.href = feedHref;
            link.className = 'text-text-main dark:text-white font-medium py-2 pl-3 hover:text-primary transition-colors';
            link.textContent = 'Feed';
            container.insertBefore(link, container.firstChild);
        }
    }

    function ensureBottomNavStyles() {
        if (document.getElementById('bottom-nav-styles')) return;
        const style = document.createElement('style');
        style.id = 'bottom-nav-styles';
        style.textContent = `
          @media (min-width: 1024px) {
            #bottom-nav { display: none !important; }
          }
        `;
        document.head.appendChild(style);
    }

    function ensureBottomNav() {
        if (document.getElementById('bottom-nav')) return;
        ensureBottomNavStyles();

        const nav = document.createElement('nav');
        nav.id = 'bottom-nav';
        nav.className = 'fixed bottom-0 left-0 right-0 bg-white/90 dark:bg-[#141414]/90 backdrop-blur-md border-t border-slate-200 dark:border-slate-700 px-4 py-2 z-40 lg:hidden';

        const container = document.createElement('div');
        container.className = 'max-w-md mx-auto flex justify-between items-center';

        const currentPath = (location.pathname || '').toLowerCase();
        const items = [
            { href: '/feed',            label: 'Feed',      icon: 'home' },
            { href: '/mentores',        label: 'Mentores',  icon: 'groups' },
            { href: '/mentoria',        label: 'Mentorias', icon: 'handshake' },
            { href: '/perfil',          label: 'Perfil',    icon: 'person' }
        ];

        items.forEach((item) => {
            const isActive = currentPath === item.href || currentPath.startsWith(item.href + '/');
            const link = document.createElement('a');
            link.href = item.href;
            link.className = `flex flex-col items-center gap-0.5 transition-colors ${isActive ? 'text-primary' : 'text-slate-500 hover:text-primary'}`;
            link.setAttribute('aria-current', isActive ? 'page' : 'false');
            link.innerHTML = `
                <span class="material-symbols-outlined ${isActive ? 'fill-[1]' : ''}">${item.icon}</span>
                <span class="text-[10px] font-bold uppercase tracking-wider">${item.label}</span>
            `;
            container.appendChild(link);
        });

        nav.appendChild(container);
        document.body.appendChild(nav);
    }


    // Admin link in header (desktop + mobile)
    function isAdminUser() {
        try {
            const userStr = localStorage.getItem('fin_user');
            if (!userStr) return false;
            const user = JSON.parse(userStr);
            const role = String(user.role || '').toLowerCase();
            return role === 'admin' || role === 'administrator';
        } catch (e) {
            return false;
        }
    }

    function ensureAdminLink() {
        if (!isAdminUser()) return;

        const adminHref = '../admin/index.html';

        const desktopNav = document.querySelector('header nav.hidden.md\\:flex');
        if (desktopNav && !desktopNav.querySelector(`a[href="${adminHref}"]`)) {
            const link = document.createElement('a');
            link.href = adminHref;
            link.className = 'text-text-main dark:text-white font-medium hover:text-primary transition-colors';
            link.textContent = 'Admin';
            desktopNav.appendChild(link);
        }

        const mobileMenu = document.getElementById('mobile-menu');
        if (mobileMenu && !mobileMenu.querySelector(`a[href="${adminHref}"]`)) {
            const container = mobileMenu.querySelector('.flex.flex-col.space-y-4') || mobileMenu;
            const link = document.createElement('a');
            link.href = adminHref;
            link.className = 'text-text-main dark:text-white font-medium py-2 pl-3 hover:text-primary transition-colors';
            link.textContent = 'Admin';
            // Insert before the bottom action area if present
            const actionArea = mobileMenu.querySelector('.pt-4.border-t') || null;
            if (actionArea && container.contains(actionArea)) {
                container.insertBefore(link, actionArea);
            } else {
                container.appendChild(link);
            }
        }
    }

    ensureFeedLink();
    ensureBottomNav();
    ensureAdminLink();


    // Verificar tema salvo no carregamento
    const savedTheme = localStorage.getItem('theme');
    if (savedTheme === 'dark') {
        document.documentElement.classList.add('dark');
    }

    // Chat widget is loaded by main.js via dynamic import — no need to inject here.
});
