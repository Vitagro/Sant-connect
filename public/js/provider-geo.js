const providerGeo = (() => {
  let patientPosition = null;

  function coordinates(entry) {
    if (!entry || !Number.isFinite(entry.latitude) || !Number.isFinite(entry.longitude)) return null;
    return [entry.latitude, entry.longitude];
  }

  function distance(first, second) {
    const radians = degrees => degrees * Math.PI / 180;
    const dLat = radians(second[0] - first[0]);
    const dLon = radians(second[1] - first[1]);
    const a = Math.sin(dLat / 2) ** 2 + Math.cos(radians(first[0])) * Math.cos(radians(second[0])) * Math.sin(dLon / 2) ** 2;
    return 6371 * 2 * Math.asin(Math.sqrt(Math.min(1, a)));
  }

  function list(entries, useGps = true) {
    return entries.map(entry => {
      const point = coordinates(entry);
      return { ...entry, km: useGps && patientPosition && point ? distance(patientPosition, point) : null };
    }).sort((a,b) => (a.km ?? Infinity) - (b.km ?? Infinity) || a.name.localeCompare(b.name, 'fr'));
  }

  function matches(entry, mode, query, specialty = '') {
    const normalize = value => String(value || '').normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
    const terms = normalize(query).trim().split(/\s+/).filter(Boolean);
    const target = mode === 'district' ? entry.district || entry.address :
      mode === 'street' ? entry.street || entry.address : [entry.name,entry.city,entry.address,entry.district,entry.street,specialty].join(' ');
    const haystack = normalize(target);
    return terms.every(term => haystack.includes(term));
  }

  function label(entry) {
    const km = entry.km === null || entry.km === undefined ? '' :
      new Intl.NumberFormat('fr-MA', { maximumFractionDigits: 1 }).format(entry.km) + ' km';
    return [entry.name, entry.city, entry.address, km].filter(Boolean).join(' · ');
  }

  function mapLink(link, entry) {
    const point = coordinates(entry);
    const destination = point?.join(',') || (entry?.address ? [entry.address, entry.city].filter(Boolean).join(', ') : '');
    link.hidden = !destination;
    link.removeAttribute('href');
    if (destination) {
      const query = new URLSearchParams({ api:'1', destination });
      link.href = 'https://www.google.com/maps/dir/?' + query;
    }
  }

  function locate() {
    return new Promise((resolve, reject) => {
      if (!navigator.geolocation) {
        reject(new Error('La localisation est indisponible dans ce navigateur.'));
        return;
      }
      navigator.geolocation.getCurrentPosition(
        ({coords}) => resolve([coords.latitude, coords.longitude]),
        error => reject(new Error(error.code === 1
          ? 'La position n’a pas été partagée. Vous pouvez continuer par ville ou adresse.'
          : 'Position indisponible. Vous pouvez continuer par ville ou adresse.')),
        { enableHighAccuracy:true, maximumAge:30000, timeout:12000 },
      );
    });
  }

  async function locatePatient() {
    patientPosition = await locate();
    window.dispatchEvent(new Event('santeconnect-location'));
  }

  return { list, matches, label, mapLink, locate, locatePatient, hasPatientPosition: () => patientPosition !== null };
})();
