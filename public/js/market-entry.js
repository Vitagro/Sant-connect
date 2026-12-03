(() => {
  const url = new URL(location.href);
  const key = 'santeconnect-morocco-portal';
  if (url.searchParams.get('market') === 'MA') {
    try { sessionStorage.setItem(key, '1'); } catch {}
    return;
  }
  if (url.hash) return;
  try { if (sessionStorage.getItem(key) === '1') return; } catch {}

  fetch('/api/public-trust/country', {
    cache:'no-store', credentials:'omit', signal:AbortSignal.timeout(2000),
  }).then(response => response.ok ? response.json() : null).then(result => {
    const country = result?.country;
    if (typeof country !== 'string' || !/^[A-Z]{2}$/.test(country) || ['MA','ZZ','XX'].includes(country)) return;
    // Preserve an explicitly selected country on the international page.
    let selected;
    try { selected = localStorage.getItem('santeconnect-market-country'); } catch {}
    const target = selected ? '/international.html' : '/international.html?country=' + country;
    location.replace(target);
  }).catch(() => {});
})();
