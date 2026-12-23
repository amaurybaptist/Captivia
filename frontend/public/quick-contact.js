/*
 * Page publique d'un animal perdu, réseau lent : affiche « Appeler » ou « Écrire » dès que l'API a
 * répondu, sans attendre les polices ni le reste du code. La page complète prend ensuite le relais.
 * Règles de composition : les mêmes que `phoneHref` (src/components/animal-share/format.ts), test à l'appui.
 */
(() => {
  const url = document.currentScript && document.currentScript.dataset.url;
  if (!url) return;

  const show = (contact) => {
    const slot = document.getElementById('quick-contact');
    if (!slot || slot.firstChild) return;
    const { call, write, look } = slot.dataset;
    const link = document.createElement('a');
    if (contact.kind === 'phone') {
      const number = contact.value.trim().replace(/^00/, '+');
      link.href = `tel:${(/^\(?\+/.test(number) ? number.replace(/\(0\)/, '') : number).replace(/[^\d+]/g, '')}`;
      link.textContent = call.replace('{number}', contact.value);
    } else {
      link.href = `mailto:${encodeURIComponent(contact.value).replace('%40', '@')}`;
      link.textContent = write;
    }
    link.className = look;
    slot.append(link);
  };

  const load = (tries) => {
    fetch(url)
      .then((response) => (response.ok ? response.json() : null))
      .then((profile) => {
        const contact = profile && profile.lost && profile.lost.contact;
        if (!contact) return;
        if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => show(contact));
        else show(contact);
      })
      .catch(() => {
        if (tries < 3) setTimeout(() => load(tries + 1), 2000);
      });
  };
  load(0);
})();
