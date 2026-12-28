(() => {
  // Next recrée les balises à la navigation ; les trois palettes suivent le choix de l'app.
  const alignBar = () => {
    const theme = document.documentElement.dataset.theme;
    const color = theme === 'dark' ? '#121714' : theme === 'natural' ? '#f6f3ec' : '#ffffff';
    document.querySelectorAll('meta[name="theme-color"]').forEach((meta) => { if (meta.content !== color) meta.content = color; });
  };
  new MutationObserver(alignBar).observe(document.head, { childList: true, subtree: true, attributes: true, attributeFilter: ['content'] });
  const systemTheme = () => window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
  let choice;
  try { choice = localStorage.getItem('captivia.theme'); } catch { /* stockage refusé */ }
  document.documentElement.dataset.theme = choice === 'light' || choice === 'natural' || choice === 'dark' ? choice : systemTheme();
  alignBar();
})();
