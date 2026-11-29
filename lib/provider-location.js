const express = require('express');
const { supabase } = require('./supabase');
const { requireAuth, requireRole } = require('./auth');

const router = express.Router();
const tables = { medecin:'medecins', pharmacie:'pharmacies', labo:'laboratoires' };
const fields = 'adresse,ville,latitude,longitude,quartier,boulevard';
const unavailable = res => res.status(503).json({ error: 'Le profil du lieu de consultation est momentanément indisponible.' });

router.use((req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
}, requireAuth, requireRole(...Object.keys(tables)));

async function withProfile(req, res, next) {
  try {
    const account = await supabase.from('users').select('profile_id').eq('id', req.user.sub)
      .eq('role', req.user.role).eq('is_active', true).maybeSingle();
    if (account.error) return unavailable(res);
    if (!account.data?.profile_id) return res.status(404).json({ error: 'Profil professionnel introuvable.' });
    req.providerProfile = account.data.profile_id;
    next();
  } catch { return unavailable(res); }
}

router.get('/', withProfile, async (req, res) => {
  try {
    const row = await supabase.from(tables[req.user.role]).select(fields).eq('id', req.providerProfile).maybeSingle();
    if (row.error) return unavailable(res);
    if (!row.data) return res.status(404).json({ error: 'Profil professionnel introuvable.' });
    return res.json(row.data);
  } catch { return unavailable(res); }
});

router.put('/', withProfile, async (req, res) => {
  const { address, city, district, street, latitude = null, longitude = null } = req.body || {};
  const addressText = typeof address === 'string' ? address.trim() : '';
  const cityText = typeof city === 'string' ? city.trim() : '';
  const optional = (value, limit) => value === undefined || value === null ||
    (typeof value === 'string' && value.trim().length <= limit);
  const validCoordinates = (latitude === null && longitude === null) ||
    (Number.isFinite(latitude) && Math.abs(latitude) <= 90 && Number.isFinite(longitude) && Math.abs(longitude) <= 180);
  if (!addressText || addressText.length > 240 || !cityText || cityText.length > 100 || !validCoordinates || !optional(district, 100) || !optional(street, 140)) {
    return res.status(400).json({ error: 'Renseignez la ville et l’adresse. Vérifiez les deux coordonnées si vous choisissez un point GPS.' });
  }
  try {
    const row = await supabase.from(tables[req.user.role])
      .update({ adresse:addressText, ville:cityText, latitude, longitude,
        ...(district !== undefined && { quartier:district?.trim() || null }),
        ...(street !== undefined && { boulevard:street?.trim() || null }) })
      .eq('id', req.providerProfile).select(fields).maybeSingle();
    if (row.error) return unavailable(res);
    if (!row.data) return res.status(404).json({ error: 'Profil professionnel introuvable.' });
    return res.json(row.data);
  } catch { return unavailable(res); }
});

module.exports = router;
