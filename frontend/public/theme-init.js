(() => {
  // Barre du système : Next recrée ces balises à chaque navigation, avec le thème du téléphone.
  const alignBar = () => {
    const color = document.documentElement.dataset.theme === 'dark' ? '#121714' : '#f6f3ec';
    document.querySelectorAll('meta[name="theme-color"]').forEach((meta) => { if (meta.content !== color) meta.content = color; });
  };
  new MutationObserver(alignBar).observe(document.head, { childList: true, subtree: true, attributes: true, attributeFilter: ['content'] });
  try {
    const choice = localStorage.getItem('captivia.theme');
    const dark = choice === 'dark' || (choice !== 'light' && window.matchMedia('(prefers-color-scheme: dark)').matches);
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    alignBar();
  } catch {
    const dark = window.matchMedia('(prefers-color-scheme: dark)').matches;
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    alignBar();
  }
})();
