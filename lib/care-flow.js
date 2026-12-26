const express = require('express');
const { supabase } = require('./supabase');
const { requireAuth, requireRole } = require('./auth');

const router = express.Router();
const uuid = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i;
const isUuid = value => typeof value === 'string' && uuid.test(value);
const text = (value, max = 240) => typeof value === 'string' ? value.trim().slice(0, max) : '';
const kinds = ['pharmacie', 'labo'];
const requestFields = 'id,prescription_id,provider_id,kind,status,amount,message,visit_mode,proposal,approved_changes,revision,created_at';
const prescriptionFields = 'id,doctor_id,patient_id,medications,analyses,notes,created_at';
const failure = res => res.status(503).json({ error: 'Le suivi des soins est momentanément indisponible.' });
const invalid = res => res.status(400).json({ error: 'Vérifiez les informations saisies.' });
const missing = res => res.status(404).json({ error: 'Demande introuvable.' });

function route(handler) {
  return async (req, res) => {
    try { await handler(req, res); } catch { failure(res); }
  };
}

router.use((req, res, next) => { res.set('Cache-Control', 'no-store'); next(); },
  requireAuth, requireRole('medecin', 'patient', 'pharmacie', 'labo'), (req, res, next) => {
    if (req.user.role !== 'patient' && !req.user.careAuthorized) {
      return res.status(403).json({ error: 'Le suivi des ordonnances nécessite une habilitation de votre compte par un administrateur.' });
    }
    next();
  });

router.get('/dashboard', route(async (req, res) => {
  const { role, sub } = req.user;
  const notifications = supabase.from('care_notifications').select('id,message,read_at,created_at')
    .eq('recipient_id', sub).order('created_at', { ascending: false }).limit(25);
  if (kinds.includes(role)) {
    const relevant = role === 'pharmacie' ? 'medications' : 'analyses';
    const [requests, notices] = await Promise.all([
      supabase.from('care_requests').select(requestFields + ',prescription:care_prescriptions(' + relevant + ')')
        .eq('provider_id', sub).eq('kind', role).order('created_at', { ascending: false }).limit(100),
      notifications,
    ]);
    if (requests.error || notices.error) return failure(res);
    return res.json({ requests: requests.data, notices: notices.data });
  }
  const [orders, notices, account] = await Promise.all([
    supabase.from('care_prescriptions').select(prescriptionFields + ',requests:care_requests(' + requestFields + ')')
      .eq(role === 'medecin' ? 'doctor_id' : 'patient_id', sub)
      .order('created_at', { ascending: false }).limit(100),
    notifications,
    role === 'patient' ? supabase.from('users').select('care_patient_code').eq('id', sub).single() : {},
  ]);
  if (orders.error || notices.error || account.error) return failure(res);
  const prescriptions = orders.data.map(order => ({
    ...order,
    requests: order.requests.map(request => role === 'patient' ? { ...request, proposal: null } : request),
  }));
  return res.json({ prescriptions, notices: notices.data, patientCode: account.data?.care_patient_code });
}));

router.post('/notifications/read', route(async (req, res) => {
  const result = await supabase.from('care_notifications').update({ read_at: new Date().toISOString() })
    .eq('recipient_id', req.user.sub).is('read_at', null);
  if (result.error) return failure(res);
  return res.json({ success: true });
}));

router.post('/prescriptions', requireRole('medecin'), route(async (req, res) => {
  const { patientCode, medications, analyses, notes, slotId } = req.body || {};
  if (!isUuid(patientCode) || !Array.isArray(medications) || !Array.isArray(analyses) ||
      medications.length > 30 || analyses.length > 30) return invalid(res);
  const meds = medications.map(item => {
    const { nom, dosage, frequence, duree, moment, condition_util, notes } = item || {};
    return { nom: text(nom), dosage: text(dosage), frequence: text(frequence), duree: text(duree),
      moment: text(moment), condition_util: text(condition_util), notes: text(notes, 800) };
  });
  const tests = analyses.map(item => ({ nom: text(item?.nom), urgence: text(item?.urgence), instructions: text(item?.instructions, 800) }));
  if (!(meds.length + tests.length) || [...meds, ...tests].some(item => !item.nom)) return invalid(res);
  const patient = await supabase.from('users').select('id').eq('care_patient_code', patientCode)
    .eq('role', 'patient').eq('is_active', true).maybeSingle();
  if (patient.error) return failure(res);
  if (!patient.data) return res.status(404).json({ error: 'Code patient invalide ou compte indisponible.' });
  if (slotId !== undefined) {
    if (!isUuid(slotId)) return invalid(res);
    const slot = await supabase.from('appointment_slots').select('id').eq('id', slotId)
      .eq('doctor_id', req.user.sub).eq('patient_id', patient.data.id).eq('status', 'booked').maybeSingle();
    if (slot.error) return failure(res);
    if (!slot.data) return res.status(409).json({ error: 'Le code ne correspond pas au rendez-vous sélectionné ou celui-ci a été annulé.' });
  }
  const result = await supabase.from('care_prescriptions').insert({
    doctor_id: req.user.sub, patient_id: patient.data.id, medications: meds, analyses: tests, notes: text(notes, 1600),
  }).select('id').single();
  if (result.error) return failure(res);
  return res.status(201).json(result.data);
}));

router.get('/directory', requireRole('patient'), route(async (req, res) => {
  const kind = req.query.kind;
  if (!kinds.includes(kind)) return invalid(res);
  const result = await supabase.rpc('care_directory_services', { p_role: kind });
  if (result.error) return failure(res);
  const normalize = input => text(input, 200).normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase();
  const terms = normalize(req.query.location).split(/\s+/).filter(Boolean);
  return res.json(result.data.filter(item => {
    const area = normalize([item.city, item.address, item.name, item.district, item.street].filter(Boolean).join(' '));
    return terms.every(term => area.includes(term));
  }));
}));

router.post('/requests', requireRole('patient'), route(async (req, res) => {
  const { prescriptionId, providerId, kind } = req.body || {};
  if (!isUuid(prescriptionId) || !isUuid(providerId) || !kinds.includes(kind)) return invalid(res);
  const [prescription, directory] = await Promise.all([
    supabase.from('care_prescriptions').select('id,medications,analyses')
      .eq('id', prescriptionId).eq('patient_id', req.user.sub).maybeSingle(),
    supabase.rpc('care_directory', { p_role: kind }),
  ]);
  if (prescription.error || directory.error) return failure(res);
  if (!prescription.data || !directory.data.some(provider => provider.id === providerId)) return missing(res);
  if (!prescription.data[kind === 'pharmacie' ? 'medications' : 'analyses'].length) return invalid(res);
  const result = await supabase.from('care_requests').insert({
    prescription_id: prescriptionId, provider_id: providerId, kind,
  }).select('id').single();
  if (result.error?.code === '23505') return res.status(409).json({ error: 'Une demande a déjà été envoyée pour ce type de service.' });
  if (result.error) return failure(res);
  return res.status(201).json(result.data);
}));

router.patch('/requests/:id', requireRole('medecin', 'pharmacie', 'labo'), route(async (req, res) => {
  if (!isUuid(req.params.id)) return invalid(res);
  const { role, sub } = req.user;
  const { action, amount, message, visitMode, line, name, reason, reference } = req.body || {};
  const found = await supabase.from('care_requests').select(requestFields +
    ',prescription:care_prescriptions!inner(doctor_id,medications)').eq('id', req.params.id)
    .eq(role === 'medecin' ? 'prescription.doctor_id' : 'provider_id', sub).maybeSingle();
  if (found.error) return failure(res);
  const row = found.data;
  if (!row || (role !== 'medecin' && role !== row.kind)) return missing(res);

  const editable = ['sent', 'reviewed', 'unavailable'].includes(row.status);
  let patch;
  if (role === 'medecin' && row.status === 'review' && ['approve', 'reject'].includes(action)) {
    patch = { status: 'reviewed', proposal: { ...row.proposal, decision: action } };
    if (action === 'approve') patch.approved_changes = [...row.approved_changes.filter(change => change.line !== row.proposal.line), row.proposal];
  } else if (role === 'pharmacie' && editable && action === 'propose') {
    const lineNumber = Number(line);
    if (!Number.isInteger(lineNumber) || lineNumber < 0 || !row.prescription.medications[lineNumber] ||
        !text(name) || !text(reference) || !text(reason, 800)) return invalid(res);
    patch = { status: 'review', proposal: { line: lineNumber, name: text(name), reason: text(reason, 800), reference: text(reference, 600) } };
  } else if (role !== 'medecin' && editable && ['confirm', 'unavailable'].includes(action)) {
    const quoted = Number(amount);
    if (action === 'confirm' && (amount === '' || amount == null || !Number.isFinite(quoted) || quoted < 0 || quoted > 99999999)) return invalid(res);
    if (role === 'labo' && action === 'confirm') {
      if (!['booking', 'walk_in'].includes(visitMode)) return invalid(res);
      const modes = await supabase.from('calendar_modes').select('booking,walk_in').eq('provider_id', sub).maybeSingle();
      if (modes.error) return failure(res);
      if (!(modes.data || { booking: true, walk_in: false })[visitMode]) {
        return res.status(400).json({ error: 'Activez ce mode dans le calendrier avant de confirmer.' });
      }
    }
    patch = { status: action === 'confirm' ? 'confirmed' : 'unavailable', amount: action === 'confirm' ? quoted : null,
      message: text(message, 800), visit_mode: role === 'labo' && action === 'confirm' ? visitMode : null };
  } else {
    return res.status(409).json({ error: 'Cette action ne correspond plus à l’état de la demande.' });
  }
  const result = await supabase.from('care_requests').update({ ...patch, revision: row.revision + 1 })
    .eq('id', row.id).eq('revision', row.revision).select('id,status').maybeSingle();
  if (result.error) return failure(res);
  if (!result.data) return res.status(409).json({ error: 'La demande a été modifiée. Actualisez avant de réessayer.' });
  return res.json(result.data);
}));

module.exports = router;
