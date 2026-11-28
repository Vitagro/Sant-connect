const express = require('express');
const { createHash } = require('node:crypto');
const { PDFDocument } = require('pdf-lib');
const { supabase } = require('./supabase');
const { requireAuth, requireRole } = require('./auth');

const router = express.Router();
const uuid = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i;
const jpegHeader = Buffer.from('ffd8ff', 'hex');
const metadata = 'id,sender_name,recipient_name,created_at,acknowledged_at,released_at';
const unavailable = res => res.status(503).json({ error: 'Le dépôt auprès de la mutuelle est momentanément indisponible.' });
const missing = res => res.status(404).json({ error: 'Dossier ou mutuelle introuvable.' });
const patient = requireRole('patient');
const insurer = requireRole('assurance');

function wrap(handler) {
  return async (req, res) => {
    try { await handler(req, res); } catch { unavailable(res); }
  };
}

router.use((req,res,next) => { res.set('Cache-Control','no-store'); next(); },
  requireAuth, requireRole('patient','assurance','rh','medecin','pharmacie','labo'), (req,res,next) => {
    if (['assurance','medecin','pharmacie','labo'].includes(req.user.role) && !req.user.careAuthorized) {
      return res.status(403).json({ error: 'Ce compte doit être habilité à recevoir des dossiers.' });
    }
    next();
  });

function title(account) {
  return account.company?.nom || [account.prenom,account.nom].filter(Boolean).join(' ') || account.username;
}

async function approvedRecipient(id) {
  const entity = await supabase.from('users')
    .select('id,username,prenom,nom,profile_id').eq('id',id).eq('role','assurance')
    .eq('is_active',true).eq('care_authorized',true).maybeSingle();
  if (entity.error) throw entity.error;
  if (!entity.data?.profile_id) return null;
  const company = await supabase.from('assurances').select('nom').eq('id',entity.data.profile_id).maybeSingle();
  if (company.error) throw company.error;
  return company.data && { ...entity.data, company: company.data };
}

function rejectedDocument(res, error) {
  return res.status(error instanceof RangeError ? 413 : 400)
    .json({ error: error.message });
}

async function renderClaim(pages) {
  const images = [];
  let count = 0;
  for (const page of pages) {
    if (typeof page !== 'string' || page.length > 2700000 || !/^[A-Za-z0-9+/]+={0,2}$/.test(page)) {
      throw new Error('Image de page invalide.');
    }
    const bytes = Buffer.from(page,'base64');
    count += bytes.length;
    if (count > 2000000) throw new RangeError('Le dossier dépasse la taille maximale de 2 Mo.');
    if (bytes.length < 8 || !bytes.subarray(0, 3).equals(jpegHeader)) {
      throw new Error('Format de page inattendu.');
    }
    images.push(bytes);
  }
  const pdf = await PDFDocument.create();
  pdf.setTitle('Dossier d’assurance SantéConnect');
  const checksum = createHash('sha256');
  try {
    for (const bytes of images) {
      checksum.update(String(bytes.length) + ':').update(bytes);
      const image = await pdf.embedJpg(Uint8Array.from(bytes));
      if (image.width !== 1240 || image.height !== 1754) throw new Error('Dimensions');
      pdf.addPage([595.28,841.89]).drawImage(image,{ x:0,y:0,width:595.28,height:841.89 });
    }
  } catch {
    throw new Error('Une page du dossier ne peut pas être lue.');
  }
  return { pdf, fingerprint: checksum.digest('hex') };
}

const contributor = requireRole('medecin','pharmacie','labo');
const claimReader = requireRole('patient','medecin','pharmacie','labo');

function authorizedOrders(user) {
  if (user.role === 'pharmacie' || user.role === 'labo') {
    return supabase.from('care_requests').select('id,prescription_id,created_at')
      .eq('kind', user.role).eq('provider_id', user.sub).neq('status','unavailable');
  }
  return supabase.from('care_prescriptions').select('id,created_at')
    .eq(user.role === 'patient' ? 'patient_id' : 'doctor_id', user.sub);
}

router.get('/care-orders', claimReader, wrap(async (req, res) => {
  const result = await authorizedOrders(req.user).order('created_at', { ascending:false }).limit(100);
  if (result.error) return unavailable(res);
  const ids = new Set();
  return res.json({ role: req.user.role, orders: result.data.flatMap(row => {
    const id = row.prescription_id || row.id;
    if (ids.has(id)) return [];
    ids.add(id);
    return [{ id, created_at:row.created_at }];
  }) });
}));

router.post('/contributions', contributor, wrap(async (req, res) => {
  const { prescriptionId, pages } = req.body || {};
  if (typeof prescriptionId !== 'string' || !uuid.test(prescriptionId) || !Array.isArray(pages) || !pages.length || pages.length > 4) {
    return res.status(400).json({ error: 'Choisissez une ordonnance et complétez votre rubrique.' });
  }
  const field = ['pharmacie','labo'].includes(req.user.role) ? 'prescription_id' : 'id';
  const order = await authorizedOrders(req.user).eq(field, prescriptionId).limit(1);
  if (order.error) return unavailable(res);
  if (!order.data.length) return missing(res);
  let rendered;
  try { rendered = await renderClaim(pages); }
  catch (error) { return rejectedDocument(res, error); }
  const bytes = Buffer.from(await rendered.pdf.save());
  if (bytes.length > 2000000) return res.status(413).json({ error: 'La pièce dépasse 2 Mo.' });
  const saved = await supabase.from('insurance_contributions').insert({
    prescription_id:prescriptionId, provider_id:req.user.sub, role:req.user.role, pdf_base64:bytes.toString('base64'),
  }).select('id').single();
  if (saved.error) return unavailable(res);
  return res.status(201).json(saved.data);
}));

router.get('/contributions', patient, wrap(async (req, res) => {
  if (typeof req.query.order !== 'string' || !uuid.test(req.query.order)) return missing(res);
  const result = await supabase.from('insurance_contributions')
    .select('id,role,provider_id,created_at,prescription:care_prescriptions!inner(patient_id)')
    .eq('prescription.patient_id', req.user.sub).eq('prescription_id', req.query.order)
    .order('created_at', { ascending:false }).limit(100);
  if (result.error) return unavailable(res);
  const providers = new Set();
  return res.json(result.data.flatMap(({ id, role, provider_id, created_at }) => {
    if (providers.has(provider_id)) return [];
    providers.add(provider_id);
    return [{ id, role, created_at }];
  }));
}));

router.get('/contributions/:id/file', patient, wrap(async (req, res) => {
  if (!uuid.test(req.params.id)) return missing(res);
  const record = await supabase.from('insurance_contributions')
    .select('pdf_base64,prescription:care_prescriptions!inner(patient_id)')
    .eq('prescription.patient_id', req.user.sub).eq('id', req.params.id).maybeSingle();
  if (record.error) return unavailable(res);
  if (!record.data) return missing(res);
  res.set('Content-Disposition','attachment; filename="Piece-professionnelle-SanteConnect.pdf"');
  return res.type('application/pdf').send(Buffer.from(record.data.pdf_base64,'base64'));
}));

router.get('/recipients', patient, wrap(async (req,res) => {
  const accounts = await supabase.from('users').select('id,username,prenom,nom,profile_id')
    .eq('role','assurance').eq('is_active',true).eq('care_authorized',true)
    .not('profile_id','is',null).order('username').limit(200);
  if (accounts.error) return unavailable(res);
  if (!accounts.data.length) return res.json([]);
  const companies = await supabase.from('assurances').select('id,nom')
    .in('id', accounts.data.map(account => account.profile_id));
  if (companies.error) return unavailable(res);
  const names = new Map(companies.data.map(company => [company.id, company.nom]));
  return res.json(accounts.data.filter(account => names.has(account.profile_id))
    .map(account => ({ id: account.id, name: names.get(account.profile_id) })));
}));

router.get('/employments', patient, wrap(async (req, res) => {
  const result = await supabase.from('employment_verifications')
    .select('id,policy_number,affiliation_number,employer:employers(name)')
    .eq('patient_id', req.user.sub).eq('status', 'confirmed').not('policy_number', 'is', null);
  if (result.error) return unavailable(res);
  return res.json(result.data);
}));

const hr = requireRole('rh');

router.get('/employer-queue', hr, wrap(async (req, res) => {
  if (!req.user.employerId) return res.status(403).json({ error: 'Votre compte RH doit être rattaché à une entreprise.' });
  const result = await supabase.from('mutual_submissions').select(metadata +
    ',employment:employment_verifications(employee_name,employee_reference,status,policy_number,affiliation_number)')
    .eq('employer_id', req.user.employerId).order('created_at', { ascending: false }).limit(100);
  if (result.error) return unavailable(res);
  return res.json(result.data);
}));

router.post('/employer-queue/:id/release', hr, wrap(async (req, res) => {
  if (!req.user.employerId || !uuid.test(req.params.id)) return missing(res);
  const result = await supabase.rpc('release_employee_claim', {
    p_id: req.params.id, p_employer: req.user.employerId, p_actor: req.user.sub,
  });
  if (result.error) return unavailable(res);
  if (!result.data) return res.status(409).json({ error: 'Vérifiez l’affiliation, l’habilitation de la mutuelle et le statut du dossier.' });
  return res.json({ success: true });
}));

router.post('/send', patient, wrap(async (req,res) => {
  const { recipientId, pages, consent, employmentId = null, contributionIds = [], prescriptionId = null } = req.body || {};
  if (typeof recipientId !== 'string' || !uuid.test(recipientId) || consent !== true ||
      (employmentId !== null && (typeof employmentId !== 'string' || !uuid.test(employmentId))) ||
      (employmentId !== null && prescriptionId === null) ||
      (prescriptionId !== null && (typeof prescriptionId !== 'string' || !uuid.test(prescriptionId))) ||
      !Array.isArray(contributionIds) || contributionIds.length > 12 ||
      contributionIds.some(id => typeof id !== 'string' || !uuid.test(id)) || new Set(contributionIds).size !== contributionIds.length ||
      !Array.isArray(pages) || !pages.length || pages.length > 12) {
    return res.status(400).json({ error: 'Choisissez une mutuelle et confirmez le partage.' });
  }
  let rendered;
  try { rendered = await renderClaim(pages); }
  catch (error) { return rejectedDocument(res, error); }
  const [recipient, sender] = await Promise.all([
    approvedRecipient(recipientId),
    supabase.from('users').select('username,prenom,nom').eq('id',req.user.sub).single(),
  ]);
  if (!recipient) return missing(res);
  if (sender.error) return unavailable(res);

  let employment = null;
  if (employmentId) {
    const record = await supabase.from('employment_verifications').select('employer_id')
      .eq('id', employmentId).eq('patient_id', req.user.sub).eq('status', 'confirmed')
      .not('policy_number', 'is', null).maybeSingle();
    if (record.error) return unavailable(res);
    if (!record.data) return missing(res);
    employment = record.data;
  }

  if (prescriptionId) {
    const order = await authorizedOrders(req.user).eq('id', prescriptionId).maybeSingle();
    if (order.error) return unavailable(res);
    if (!order.data) return missing(res);
  } else if (contributionIds.length) return missing(res);
  const checksum = createHash('sha256').update(employmentId || 'direct').update(prescriptionId || '').update(rendered.fingerprint);
  let reviewedProviders = new Set();
  if (contributionIds.length) {
    const entries = await supabase.from('insurance_contributions')
      .select('id,pdf_base64,role,provider_id,prescription:care_prescriptions!inner(patient_id)')
      .eq('prescription.patient_id', req.user.sub).eq('prescription_id', prescriptionId).in('id', contributionIds);
    if (entries.error) return unavailable(res);
    if (entries.data.length !== contributionIds.length) return missing(res);
    reviewedProviders = new Set(entries.data.map(row => row.role + ':' + row.provider_id));
    for (const id of contributionIds) {
      const entry = entries.data.find(row => row.id === id);
      const attachment = await PDFDocument.load(Uint8Array.from(Buffer.from(entry.pdf_base64, 'base64')));
      const pages = await rendered.pdf.copyPages(attachment, attachment.getPageIndices());
      for (const page of pages) rendered.pdf.addPage(page);
      checksum.update(id);
    }
  }
  if (employment) {
    const [order, requests] = await Promise.all([
      supabase.from('care_prescriptions').select('doctor_id').eq('id', prescriptionId).eq('patient_id', req.user.sub).single(),
      supabase.from('care_requests').select('provider_id,kind').eq('prescription_id', prescriptionId).neq('status','unavailable'),
    ]);
    if (order.error || requests.error) return unavailable(res);
    const required = ['medecin:' + order.data.doctor_id,
      ...requests.data.map(row => row.kind + ':' + row.provider_id)];
    if (required.some(key => !reviewedProviders.has(key))) return res.status(409).json({
      error: 'Il manque une rubrique du médecin, de la pharmacie ou du laboratoire sélectionné. Actualisez les pièces avant de viser.',
    });
  }
  const bytes = Buffer.from(await rendered.pdf.save());
  if (bytes.length > 2000000) return res.status(413).json({ error: 'Le dossier complet dépasse 2 Mo.' });
  const fingerprint = checksum.digest('hex');
  const inserted = await supabase.from('mutual_submissions').insert({
    sender_id:req.user.sub, recipient_id:recipientId, sender_name:title(sender.data),
    recipient_name:title(recipient), prescription_id:prescriptionId, employment_id:employmentId, employer_id:employment?.employer_id || null,
    released_at:employment ? null : new Date().toISOString(), pdf_base64:bytes.toString('base64'), fingerprint,
  }).select(metadata).single();
  if (inserted.error?.code === '23505') {
    const existing = await supabase.from('mutual_submissions').select(metadata).eq('sender_id',req.user.sub)
      .eq('recipient_id',recipientId).eq('fingerprint',fingerprint).single();
    if (existing.error) return unavailable(res);
    return res.json(existing.data);
  }
  if (inserted.error) return unavailable(res);
  return res.status(201).json(inserted.data);
}));

function scope(req, query) {
  if (req.user.role === 'patient') return query.eq('sender_id', req.user.sub);
  return query.eq('recipient_id', req.user.sub).not('released_at', 'is', null);
}

router.get('/submissions', requireRole('patient','assurance'), wrap(async (req,res) => {
  const list = await scope(req,supabase.from('mutual_submissions').select(metadata))
    .order('created_at',{ascending:false}).limit(100);
  if (list.error) return unavailable(res);
  return res.json({ role:req.user.role, submissions:list.data });
}));

router.get('/submissions/:id/file', requireRole('patient','assurance'), wrap(async (req,res) => {
  if (!uuid.test(req.params.id)) return missing(res);
  const record = await scope(req,supabase.from('mutual_submissions').select('pdf_base64'))
    .eq('id',req.params.id).maybeSingle();
  if (record.error) return unavailable(res);
  if (!record.data) return missing(res);
  res.set('Content-Disposition','attachment; filename="Dossier-assurance-SanteConnect.pdf"');
  return res.type('application/pdf').send(Buffer.from(record.data.pdf_base64,'base64'));
}));

router.post('/submissions/:id/ack', insurer, wrap(async (req,res) => {
  if (!uuid.test(req.params.id)) return missing(res);
  const result = await scope(req,supabase.from('mutual_submissions').update({ acknowledged_at:new Date().toISOString() }))
    .eq('id',req.params.id).is('acknowledged_at',null).select(metadata).maybeSingle();
  if (result.error) return unavailable(res);
  if (!result.data) return missing(res);
  return res.json(result.data);
}));

module.exports = router;

