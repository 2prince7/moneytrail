// Light or dark colors. Loaded before the page is drawn, so the wrong ones never flash.
// "auto" follows the phone. The choice stays on this phone.
(() => {
  const KEY = 'moneytrail-theme', phone = matchMedia('(prefers-color-scheme: dark)');
  let choice = 'auto';
  try { choice = localStorage.getItem(KEY) ?? 'auto'; } catch { /* storage not available */ }
  function apply() {
    const dark = choice === 'dark' || (choice === 'auto' && phone.matches);
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    document.querySelector('meta[name=theme-color]').content = dark ? '#060a08' : '#f3f7f5';
  }
  apply();
  phone.addEventListener('change', apply);
  window.theme = {
    get choice() { return choice; },
    choose(value) {
      choice = value;
      try { localStorage.setItem(KEY, value); } catch { /* it lasts until the app is closed */ }
      apply();
    },
  };
})();
