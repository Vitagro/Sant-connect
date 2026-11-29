const express = require('express');
const { requireAuth, requireRole } = require('./auth');
const { supabase } = require('./supabase');
const { labSpecialties, labResultChannels } = require('../public/js/lab-specialties');

const router = express.Router();
const fields = 'specialties,hours,collection_hours,phone,turnaround,wheelchair_access,home_collection,result_channels';
const limits = { hours:280, collection_hours:160, phone:30, turnaround:100 };

function handle(fn) {
  return async (req, res) => {
    try { return await fn(req, res); }
    catch { return res.status(503).json({ error:'La fiche du laboratoire est momentanément indisponible.' }); }
  };
}
function selection(values, catalog) {
  return Array.isArray(values) && values.length <= Object.keys(catalog).length &&
    values.every(value => typeof value === 'string' && Object.hasOwn(catalog, value));
}

router.use((req,res,next) => { res.set('Cache-Control','no-store'); next(); }, requireAuth, requireRole('labo'));
router.get('/', handle(async (req,res) => {
  const record = await supabase.from('lab_service_profiles').select(fields).eq('provider_id',req.user.sub).maybeSingle();
  if (record.error) throw record.error;
  return res.json(record.data || {});
}));
router.put('/', handle(async (req,res) => {
  const body = req.body || {};
  const invalid = Object.entries(limits).some(([key, limit]) => typeof body[key] !== 'string' || body[key].trim().length > limit) ||
    !selection(body.specialties, labSpecialties) || !selection(body.result_channels, labResultChannels) ||
    [body.home_collection, body.wheelchair_access].some(value => value !== null && typeof value !== 'boolean') ||
    (body.phone && (!/^[+\d(). -]+$/.test(body.phone) || body.phone.replace(/\D/g,'').length < 6));
  if (invalid) return res.status(400).json({ error:'Vérifiez les spécialités et les informations de contact.' });
  const details = Object.fromEntries(Object.keys(limits).map(key => [key, body[key].trim() || null]));
  const record = await supabase.from('lab_service_profiles').upsert({
    provider_id:req.user.sub, ...details, specialties:[...new Set(body.specialties)],
    result_channels:[...new Set(body.result_channels)], home_collection:body.home_collection,
    wheelchair_access:body.wheelchair_access, updated_at:new Date().toISOString(),
  }).select(fields).single();
  if (record.error) throw record.error;
  return res.json(record.data);
}));

module.exports = router;
