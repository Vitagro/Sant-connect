const express = require('express');
const { createHash, randomBytes } = require('node:crypto');
const { supabase } = require('./supabase');
const { requireAuth, requireRole } = require('./auth');

const router = express.Router();
const id = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i;
const fields = 'id,employer_id,employee_name,employee_reference,status,created_at,decided_at,policy_number,affiliation_number';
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

const tokenHash = token => createHash('sha256').update(token).digest('hex');

const profileFields = 'birth_date,medical_history,spouse_covered,children_covered,share_birth_date';

router.get('/private-profile', requireRole('patient'), route(async (req, res) => {
  const result = await supabase.from('patient_private_profiles').select(profileFields)
    .eq('patient_id', req.user.sub).maybeSingle();
  if (result.error) return serverError(res);
  return res.json(result.data || {});
}));

router.post('/private-profile', requireRole('patient'), route(async (req, res) => {
  const { birthDate, history, spouse, children, shareBirthDate } = req.body || {};
  const date = typeof birthDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(birthDate) ? new Date(birthDate) : null;
  if ((birthDate !== '' && (!date || !Number.isFinite(date.getTime()) ||
      date.toISOString().slice(0, 10) !== birthDate || birthDate < '1900-01-01' || date > new Date())) ||
      (shareBirthDate !== undefined && typeof shareBirthDate !== 'boolean') ||
      (shareBirthDate === true && !birthDate) ||
      typeof history !== 'string' || history.length > 3000 || !['','yes','no'].includes(spouse) ||
      (children !== '' && (typeof children !== 'string' || !/^(?:[0-9]|1[0-9]|20)$/.test(children)))) {
    return res.status(400).json({ error: 'Vérifiez la date de naissance et les renseignements du profil.' });
  }
  const result = await supabase.from('patient_private_profiles').upsert({
    patient_id: req.user.sub, birth_date: birthDate || null, medical_history: history.trim(),
    ...(shareBirthDate !== undefined || !birthDate ? { share_birth_date: shareBirthDate === true } : {}),
    spouse_covered: spouse === '' ? null : spouse === 'yes', children_covered: children === '' ? null : Number(children),
    updated_at:new Date().toISOString(),
  }).select(profileFields).single();
  if (result.error) return serverError(res);
  return res.json(result.data);
}));

router.post('/invitations', requireRole('rh'), route(async (req, res) => {
  if (!req.user.employerId) return res.status(403).json({ error: 'Votre compte RH doit être rattaché à une entreprise.' });
  const email = trim(req.body?.email, 200).toLowerCase();
  const name = trim(req.body?.employeeName, 120);
  const reference = trim(req.body?.employeeReference, 60);
  const policy = trim(req.body?.policy, 80);
  const affiliation = trim(req.body?.affiliation, 80);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !name || !policy || !affiliation || (req.body?.employeeReference && !reference)) {
    return res.status(400).json({ error: 'Vérifiez l’identité, l’adresse e-mail et les numéros d’affiliation.' });
  }
  const code = randomBytes(24).toString('base64url');
  const result = await supabase.from('employment_invitations').insert({
    employer_id: req.user.employerId, created_by: req.user.sub, email, employee_name: name,
    employee_reference: reference || null, policy_number: policy, affiliation_number: affiliation, token_hash: tokenHash(code),
  });
  if (result.error) return serverError(res);
  return res.status(201).json({ code });
}));

router.post('/invitations/redeem', requireRole('patient'), route(async (req, res) => {
  const code = trim(req.body?.code, 32);
  if (!/^[A-Za-z0-9_-]{32}$/.test(code)) return missing(res);
  const result = await supabase.rpc('redeem_employment_invitation', { p_hash: tokenHash(code), p_patient: req.user.sub });
  if (result.error) return serverError(res);
  if (!result.data) return res.status(404).json({ error: 'Invitation expirée, déjà utilisée ou associée à une autre adresse e-mail.' });
  return res.json({ id: result.data });
}));

router.patch('/inbox/:id/affiliation', requireRole('rh'), route(async (req, res) => {
  if (!req.user.employerId || !id.test(req.params.id)) return missing(res);
  const policy = trim(req.body?.policy, 80);
  const affiliation = trim(req.body?.affiliation, 80);
  if (!policy || !affiliation) return res.status(400).json({ error: 'Renseignez les deux numéros.' });
  const result = await supabase.from('employment_verifications').update({
    policy_number: policy, affiliation_number: affiliation,
  }).eq('id', req.params.id).eq('employer_id', req.user.employerId).eq('status', 'confirmed')
    .select(fields).maybeSingle();
  if (result.error) return serverError(res);
  if (!result.data) return missing(res);
  return res.json(result.data);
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
