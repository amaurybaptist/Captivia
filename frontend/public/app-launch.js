(() => {
  // Le navigateur peut proposer l'installation avant que l'app soit prête à l'écouter.
  window.addEventListener('beforeinstallprompt', (event) => {
    event.preventDefault();
    window.captiviaInstallPrompt = event;
    window.dispatchEvent(new Event('captivia-install-change'));
  });
  window.addEventListener('appinstalled', () => {
    window.captiviaInstallPrompt = null;
    window.dispatchEvent(new Event('captivia-install-change'));
  });

  // App installée quand le raccourci ouvrait encore la page d'accueil : elle démarre sur « Aujourd'hui ».
  try {
    const standalone = window.matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
    if (!standalone || sessionStorage.getItem('captivia.launched')) return;
    sessionStorage.setItem('captivia.launched', '1');
    const home = /^(\/(?:en|es|de|it|pt))?\/?$/.exec(location.pathname);
    if (home) location.replace(`${home[1] ?? ''}/mes-animaux`);
  } catch {
    // Stockage bloqué : la page d'accueil reste affichée.
  }
})();
