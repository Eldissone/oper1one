(() => {
  const moduleId = 'about';
  let notice;

  const report = (error) => {
    console.error('[module:' + moduleId + ']', error);
    if (!document.body || notice) return;
    notice = document.createElement('aside');
    notice.setAttribute('role', 'alert');
    notice.setAttribute('aria-live', 'assertive');
    notice.textContent = 'O módulo desta página encontrou um problema. Atualize a página ou volte mais tarde.';
    Object.assign(notice.style, {
      position: 'fixed', inset: 'auto 1rem 1rem', zIndex: '10000',
      padding: '1rem 1.25rem', borderRadius: '0.75rem',
      background: '#7f1d1d', color: '#fff', font: '500 14px/1.5 system-ui, sans-serif',
      boxShadow: '0 8px 24px rgb(15 23 42 / .2)'
    });
    document.body.appendChild(notice);
  };

  window.addEventListener('error', (event) => report(event.error || event.message));
  window.addEventListener('unhandledrejection', (event) => report(event.reason));
})();