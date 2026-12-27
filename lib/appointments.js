const express = require('express');
const { supabase } = require('./supabase');
const { specialtyFields, directorySpecialty } = require('../public/js/specialties');
const { requireAuth, requireRole, isTeamRole } = require('./auth');

const router = express.Router();
const uuid = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i;
const date = /^\d{4}-\d{2}-\d{2}$/;
const halfHour = /^(?:[01]\d|2[0-3]):(?:00|30)$/;
const regions = ['tanger','oriental','fes','rabat','beni','casablanca','marrakech','draa','souss','guelmim','laayoune','dakhla'];
const reasons = ['general', 'followup', 'pain', 'respiratory', 'digestive', 'skin', 'other'];
const columns = 'id, doctor_id, local_day, starts_at, ends_at, status';
const privateColumns = columns + ',visit_reason,arrived_at';
const validDay = value => typeof value === 'string' && date.test(value) &&
  Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0, 10) === value;

router.use((req, res, next) => { res.set('Cache-Control', 'no-store'); next(); }, requireAuth);
const patient = requireRole('patient');
const planner = requireRole('medecin', 'assistant', 'infirmier', 'labo');
const doctorId = req => isTeamRole(req.user.role) ? req.user.teamOwnerId : req.user.sub;
const unavailable = res => res.status(503).json({ error: 'Le calendrier est momentanément indisponible.' });
const conflict = res => res.status(409).json({ error: 'Ce créneau n’est plus disponible. Le calendrier a été actualisé.' });

function route(handler) {
  return async (req, res) => {
    try { await handler(req, res); } catch { unavailable(res); }
  };
}

router.get('/doctors', patient, route(async (req, res) => {
  const role = req.query.kind === 'labo' ? 'labo' : 'medecin';
  const result = await supabase.rpc('calendar_directory', { p_role: role });
  if (result.error) return unavailable(res);
  const profileTable = role === 'labo' ? 'laboratoires' : 'medecins';
  const accounts = await supabase.from('users').select('id,profile_id').eq('role', role).eq('is_active', true);
  if (accounts.error) return unavailable(res);
  const [profiles, modes] = await Promise.all([
    supabase.from(profileTable).select(role === 'medecin' ? 'id,ville,specialty,titre,adresse,latitude,longitude,quartier,boulevard' : 'id,ville,adresse,latitude,longitude,quartier,boulevard'),
    supabase.from('calendar_modes').select('provider_id,region'),
  ]);
  if (profiles.error || modes.error) return unavailable(res);
  const byProfile = new Map(profiles.data.map(row => [row.id, row]));
  const byAccount = new Map(accounts.data.map(row => [row.id, byProfile.get(row.profile_id)]));
  const regionByAccount = new Map(modes.data.map(row => [row.provider_id, row.region]));
  return res.json(result.data.map(row => {
    const profile = byAccount.get(row.id);
    return { ...row, city: profile?.ville || null, address: profile?.adresse || null, district: profile?.quartier || null, street: profile?.boulevard || null,
      latitude: profile?.latitude ?? null, longitude: profile?.longitude ?? null, region: regionByAccount.get(row.id) || null,
      ...(role === 'medecin' ? directorySpecialty(profile) : { specialty: null }) };
  }));
}));

const physician = (req, res, next) => {
  if (req.user.role !== 'medecin') {
    return res.status(403).json({ error: 'Connectez-vous avec votre compte médecin pour gérer votre profil dans l’annuaire.' });
  }
  next();
};
async function ownDoctorProfile(user) {
  return supabase.from('users').select('profile_id').eq('id', user.sub).eq('role', 'medecin')
    .eq('is_active', true).maybeSingle();
}

router.get('/specialty', physician, route(async (req, res) => {
  const account = await ownDoctorProfile(req.user);
  if (account.error) return unavailable(res);
  if (!account.data?.profile_id) return res.status(404).json({ error: 'Profil médecin introuvable.' });
  const profile = await supabase.from('medecins').select('specialty,titre').eq('id', account.data.profile_id).maybeSingle();
  if (profile.error) return unavailable(res);
  if (!profile.data) return res.status(404).json({ error: 'Profil médecin introuvable.' });
  return res.json(directorySpecialty(profile.data));
}));

const professionalFields = ['nom', 'prenom', 'inpe', 'rpps', 'assurance', 'cabinet', 'adresse', 'ville', 'telephone', 'email'];
router.route('/professional-profile').all(physician, route(async (req, res) => {
  const account = await ownDoctorProfile(req.user);
  if (account.error) return unavailable(res);
  if (!account.data?.profile_id) return res.status(404).json({ error: 'Profil médecin introuvable.' });
  let query = supabase.from('medecins');
  if (req.method === 'PUT') {
    const changes = {};
    for (const key of professionalFields) {
      const value = req.body?.[key];
      if (typeof value !== 'string' || value.length > 240 || /[<>\u0000-\u001f]/.test(value)) {
        return res.status(400).json({ error: 'Vérifiez vos informations professionnelles.' });
      }
      changes[key] = value.trim();
    }
    if (!changes.nom || !changes.prenom || !changes.cabinet ||
        (changes.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(changes.email))) {
      return res.status(400).json({ error: 'Vérifiez le nom, le prénom, le cabinet et l’adresse email.' });
    }
    query = query.update(changes);
  } else if (req.method !== 'GET') return res.sendStatus(405);
  const profile = await query.select(professionalFields.join(',')).eq('id', account.data.profile_id).maybeSingle();
  if (profile.error) return unavailable(res);
  if (!profile.data) return res.status(404).json({ error: 'Profil médecin introuvable.' });
  return res.json(profile.data);
}));

router.put('/specialty', physician, route(async (req, res) => {
  const fields = specialtyFields(req.body?.specialty, req.body?.other);
  if (!fields) return res.status(400).json({ error: 'Choisissez une spécialité ou indiquez son nom exact dans « Autre ».' });
  const account = await ownDoctorProfile(req.user);
  if (account.error) return unavailable(res);
  if (!account.data?.profile_id) return res.status(404).json({ error: 'Profil médecin introuvable.' });
  const profile = await supabase.from('medecins').update(fields)
    .eq('id', account.data.profile_id).select('id').maybeSingle();
  if (profile.error) return unavailable(res);
  if (!profile.data) return res.status(404).json({ error: 'Profil médecin introuvable.' });
  return res.json(directorySpecialty(fields));
}));

router.get('/available', patient, route(async (req, res) => {
  const { doctor, day } = req.query;
  if (typeof doctor !== 'string' || !uuid.test(doctor) || !validDay(day)) return res.status(400).json({ error: 'Date ou médecin invalide.' });
  const role = req.query.kind === 'labo' ? 'labo' : 'medecin';
  const directory = await supabase.rpc('calendar_directory', { p_role: role });
  if (directory.error) return unavailable(res);
  if (!directory.data.some(item => item.id === doctor && item.booking)) return res.json([]);
  const result = await supabase.from('appointment_slots').select(columns).eq('doctor_id', doctor)
    .eq('local_day', day).eq('status', 'available').gt('starts_at', new Date().toISOString()).order('starts_at');
  if (result.error) return unavailable(res);
  return res.json(result.data);
}));

router.get('/mine', patient, route(async (req, res) => {
  const result = await supabase.from('appointment_slots')
    .select(privateColumns + ',doctor:users!appointment_slots_doctor_id_fkey(nom,prenom,username,role)')
    .eq('patient_id', req.user.sub).eq('status', 'booked').gt('ends_at', new Date().toISOString()).order('starts_at');
  if (result.error) return unavailable(res);
  const labs = result.data.some(slot => slot.doctor?.role === 'labo')
    ? await supabase.rpc('calendar_directory', { p_role: 'labo' }) : {};
  const labNames = new Map((labs.data || []).map(lab => [lab.id, lab.name]));
  return res.json(result.data.map(({ doctor, ...slot }) => ({
    ...slot, doctor_role: doctor?.role, doctor_name: labNames.get(slot.doctor_id) || [doctor?.prenom, doctor?.nom].filter(Boolean).join(' ') || doctor?.username || 'Médecin',
  })));
}));

router.post('/:action(book|cancel|move|arrive)/:id', patient, route(async (req, res) => {
  const { action, id } = req.params;
  const { reason = null, target = null } = req.body || {};
  if (!uuid.test(id) || (reason !== null && !reasons.includes(reason)) ||
      (action === 'move' && (typeof target !== 'string' || !uuid.test(target)))) {
    return res.status(400).json({ error: 'Créneau ou motif invalide.' });
  }
  const result = await supabase.rpc('calendar_journey', {
    p_slot: id, p_patient: req.user.sub, p_action: action, p_target: target, p_reason: reason,
  });
  if (result.error) return unavailable(res);
  if (!result.data && action === 'arrive') return res.status(409).json({
    error: 'Vous pouvez confirmer votre arrivée à partir d’une heure avant le rendez-vous et jusqu’à la fin du créneau.',
  });
  if (!result.data) return conflict(res);
  return res.status(action === 'book' ? 201 : 200).json({ id: result.data, success: true });
}));

router.get('/notices', planner, route(async (req, res) => {
  const result = await supabase.from('care_notifications').select('id,message,created_at')
    .eq('recipient_id', req.user.sub).in('message', [
      'Un rendez-vous a été réservé.', 'Un rendez-vous a été libéré.', 'Un patient a signalé son arrivée.',
    ]).order('created_at', { ascending: false }).limit(10);
  if (result.error) return unavailable(res);
  return res.json(result.data);
}));

router.get('/schedule', planner, route(async (req, res) => {
  const { day } = req.query;
  if (!validDay(day)) return res.status(400).json({ error: 'Date invalide.' });
  const selection = req.user.role === 'medecin'
    ? privateColumns + ',patient:users!appointment_slots_patient_id_fkey(nom,prenom,username)'
    : req.user.role === 'assistant' ? privateColumns : columns + ',arrived_at';
  const result = await supabase.from('appointment_slots').select(selection)
    .eq('doctor_id', doctorId(req)).eq('local_day', day).order('starts_at');
  if (result.error) return unavailable(res);
  return res.json(result.data.map(({ patient: account, ...slot }) => ({
    ...slot,
    ...(account && slot.status === 'booked' ? {
      patient_name: [account.prenom, account.nom].filter(Boolean).join(' ') || account.username,
      patient_first: account.prenom || '', patient_last: account.nom || '',
    } : {}),
  })));
}));

router.get('/consultation/:id/birth-date', physician, route(async (req, res) => {
  if (!uuid.test(req.params.id)) return res.status(400).json({ error: 'Rendez-vous invalide.' });
  const slot = await supabase.from('appointment_slots').select('patient_id,patient:users!appointment_slots_patient_id_fkey!inner(id)')
    .eq('id', req.params.id).eq('doctor_id', req.user.sub).eq('status', 'booked')
    .eq('patient.is_active', true).eq('patient.role', 'patient').maybeSingle();
  if (slot.error) return unavailable(res);
  if (!slot.data?.patient_id) return res.status(404).json({ error: 'Rendez-vous indisponible.' });
  const profile = await supabase.from('patient_private_profiles').select('birth_date')
    .eq('patient_id', slot.data.patient_id).eq('share_birth_date', true).maybeSingle();
  if (profile.error) return unavailable(res);
  return res.json({ birthDate: profile.data?.birth_date || null });
}));

router.put('/schedule', planner, route(async (req, res) => {
  const { day, start, end, status, minutes = '30' } = req.body || {};
  if (!validDay(day) || typeof start !== 'string' || typeof end !== 'string' ||
      !halfHour.test(start) || !halfHour.test(end) || start >= end ||
      !['available', 'blocked'].includes(status) || !['30','60'].includes(String(minutes))) return res.status(400).json({ error: 'Plage horaire invalide.' });
  const result = await supabase.rpc('calendar_set_range_v2', {
    p_doctor: doctorId(req), p_day: day, p_start: start, p_end: end, p_status: status, p_minutes: Number(minutes),
  });
  if (result.error?.code === '22023') return res.status(400).json({ error: 'Choisissez une date dans les 90 prochains jours et une plage divisible par la durée, entre 07 h et 22 h.' });
  if (result.error) return unavailable(res);
  return res.json({ updated: result.data });
}));

router.get('/modes', planner, route(async (req, res) => {
  const result = await supabase.from('calendar_modes').select('booking, walk_in, region').eq('provider_id', doctorId(req)).maybeSingle();
  if (result.error) return unavailable(res);
  return res.json(result.data || { booking: true, walk_in: false });
}));

router.put('/modes', planner, route(async (req, res) => {
  const { booking, walk_in, region = null } = req.body || {};
  if (typeof booking !== 'boolean' || typeof walk_in !== 'boolean' || (!booking && !walk_in) || (region !== null && !regions.includes(region))) {
    return res.status(400).json({ error: 'Choisissez au moins un mode de consultation.' });
  }
  const result = await supabase.rpc('calendar_save_modes_v2', { p_provider: doctorId(req), p_booking: booking, p_walk_in: walk_in, p_region: region });
  if (result.error) return unavailable(res);
  return res.json({ booking, walk_in });
}));

module.exports = router;
