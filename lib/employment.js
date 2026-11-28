const express = require('express');
const { supabase } = require('./supabase');
const { requireAuth, requireRole } = require('./auth');

const router = express.Router();
const id = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i;
const fields = 'id,employer_id,employee_name,employee_reference,status,created_at,decided_at';
const serverError = res => res.status(503).json({ error: 'Service RH momentanément indisponible.' });
const missing = res => res.status(404).json({ error: 'Élément introuvable ou demande déjà traitée.' });
const trim = (value, length) => typeof value === 'string' && value.trim().length <= length ? value.trim() : '';

function route(fn) {
  return async (req, res) => {
    try { await fn(req, res); } catch { serverError(res); }
  };
}

router.use((req, res, next) => { res.set('Cache-Control', 'no-store'); next(); }, requireAuth);

router.get('/companies', requireRole('patient'), route(async (req, res) => {
  const result = await supabase.from('employers').select('id,name').order('name').limit(200);
  if (result.error) return serverError(res);
  return res.json(result.data);
}));

router.get('/mine', requireRole('patient'), route(async (req, res) => {
  const result = await supabase.from('employment_verifications').select(fields + ',employer:employers(name)')
    .eq('patient_id', req.user.sub).order('created_at', { ascending: false }).limit(100);
  if (result.error) return serverError(res);
  return res.json(result.data);
}));

router.post('/mine', requireRole('patient'), route(async (req, res) => {
  const { employerId, employeeName, employeeReference, consent } = req.body || {};
  const name = trim(employeeName, 120);
  const reference = trim(employeeReference, 60);
  if (typeof employerId !== 'string' || !id.test(employerId) || !name || consent !== true ||
      (employeeReference && !reference)) return res.status(400).json({ error: 'Vérifiez les informations et la confirmation de partage.' });
  const result = await supabase.from('employment_verifications').insert({
    employer_id: employerId, employee_name: name, employee_reference: reference || null, patient_id: req.user.sub,
  }).select('id').single();
  if (result.error?.code === '23505') return res.status(409).json({ error: 'Une demande est déjà en attente pour cette entreprise.' });
  if (result.error?.code === '23503') return missing(res);
  if (result.error) return serverError(res);
  return res.status(201).json(result.data);
}));

router.post('/mine/:id/cancel', requireRole('patient'), route(async (req, res) => {
  if (!id.test(req.params.id)) return missing(res);
  const result = await supabase.from('employment_verifications').update({ status: 'cancelled' })
    .eq('id', req.params.id).eq('patient_id', req.user.sub).eq('status', 'pending').select('id').maybeSingle();
  if (result.error) return serverError(res);
  if (!result.data) return missing(res);
  return res.json({ success: true });
}));

router.get('/inbox', requireRole('rh'), route(async (req, res) => {
  if (!req.user.employerId) return res.status(403).json({ error: 'Votre compte RH doit être rattaché à une entreprise par un administrateur.' });
  const [queue, employer] = await Promise.all([
    supabase.from('employment_verifications').select(fields).eq('employer_id', req.user.employerId)
      .neq('status', 'cancelled').order('created_at', { ascending: false }).limit(100),
    supabase.from('employers').select('name').eq('id', req.user.employerId).single(),
  ]);
  if (queue.error || employer.error) return serverError(res);
  return res.json({ company: employer.data.name, requests: queue.data });
}));

router.patch('/inbox/:id', requireRole('rh'), route(async (req, res) => {
  if (!req.user.employerId || !id.test(req.params.id) || !['confirmed','rejected'].includes(req.body?.status)) return missing(res);
  const result = await supabase.from('employment_verifications').update({
    status: req.body.status, decided_by: req.user.sub, decided_at: new Date().toISOString(),
  }).eq('id', req.params.id).eq('employer_id', req.user.employerId).eq('status','pending').select('id').maybeSingle();
  if (result.error) return serverError(res);
  if (!result.data) return missing(res);
  return res.json({ success: true });
}));

router.post('/admin/assign', requireRole('super_admin'), route(async (req, res) => {
  const { username, companyName, companyCode } = req.body || {};
  const name = trim(companyName, 120);
  const code = trim(companyCode, 36).toUpperCase();
  if (!trim(username, 255) || !name || !/^[A-Z0-9_-]{3,36}$/.test(code)) {
    return res.status(400).json({ error: 'Renseignez un identifiant RH, le nom et le code de l’entreprise.' });
  }
  const account = await supabase.from('users').select('id').eq('username', username.trim()).eq('role', 'rh')
    .eq('is_active', true).maybeSingle();
  if (account.error) return serverError(res);
  if (!account.data) return missing(res);
  const created = await supabase.from('employers').upsert({ code, name }, { onConflict: 'code', ignoreDuplicates: true });
  if (created.error) return serverError(res);
  const entity = await supabase.from('employers').select('id,name').eq('code', code).single();
  if (entity.error) return serverError(res);
  if (entity.data.name !== name) return res.status(409).json({ error: 'Ce code est déjà lié à une entreprise portant un autre nom.' });
  const link = await supabase.from('users').update({ employer_id: entity.data.id })
    .eq('id', account.data.id).eq('role', 'rh').eq('is_active', true).select('id').maybeSingle();
  if (link.error) return serverError(res);
  if (!link.data) return missing(res);
  return res.json({ company: entity.data.name });
}));

module.exports = router;
