const express = require('express');
const { createHash } = require('node:crypto');
const { PDFDocument } = require('pdf-lib');
const { supabase } = require('./supabase');
const { requireAuth, requireRole } = require('./auth');

const router = express.Router();
const uuid = /^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i;
const jpegHeader = Buffer.from('ffd8ff', 'hex');
const metadata = 'id,sender_name,recipient_name,created_at,acknowledged_at';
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
  requireAuth, requireRole('patient','assurance'), (req,res,next) => {
    if (req.user.role === 'assurance' && !req.user.careAuthorized) {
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

router.post('/send', patient, wrap(async (req,res) => {
  const { recipientId, pages, consent } = req.body || {};
  if (typeof recipientId !== 'string' || !uuid.test(recipientId) || consent !== true ||
      !Array.isArray(pages) || !pages.length || pages.length > 12) {
    return res.status(400).json({ error: 'Choisissez une mutuelle et confirmez le partage.' });
  }
  const images = [];
  let count = 0;
  for (const page of pages) {
    if (typeof page !== 'string' || page.length > 2700000 || !/^[A-Za-z0-9+/]+={0,2}$/.test(page)) {
      return res.status(400).json({ error: 'Image de page invalide.' });
    }
    const bytes = Buffer.from(page,'base64');
    count += bytes.length;
    if (count > 2000000) return res.status(413).json({ error: 'Le dossier dépasse la taille maximale de 2 Mo.' });
    if (bytes.length < 8 || !bytes.subarray(0, 3).equals(jpegHeader)) {
      return res.status(400).json({ error: 'Format de page inattendu.' });
    }
    images.push(bytes);
  }
  const [recipient, sender] = await Promise.all([
    approvedRecipient(recipientId),
    supabase.from('users').select('username,prenom,nom').eq('id',req.user.sub).single(),
  ]);
  if (!recipient) return missing(res);
  if (sender.error) return unavailable(res);

  const checksum = createHash('sha256');
  const pdf = await PDFDocument.create();
  pdf.setTitle('Dossier d’assurance SantéConnect');
  try {
    for (const bytes of images) {
      checksum.update(String(bytes.length) + ':').update(bytes);
      const image = await pdf.embedJpg(bytes);
      if (image.width !== 1240 || image.height !== 1754) throw new Error('Unexpected page dimensions');
      const page = pdf.addPage([595.28,841.89]);
      page.drawImage(image,{ x:0,y:0,width:595.28,height:841.89 });
    }
  } catch {
    return res.status(400).json({ error: 'Une page du dossier ne peut pas être lue.' });
  }
  const bytes = Buffer.from(await pdf.save());
  if (bytes.length > 2000000) return res.status(413).json({ error: 'Le dossier dépasse la taille maximale de 2 Mo.' });
  const fingerprint = checksum.digest('hex');
  const inserted = await supabase.from('mutual_submissions').insert({
    sender_id:req.user.sub, recipient_id:recipientId, sender_name:title(sender.data),
    recipient_name:title(recipient), pdf_base64:bytes.toString('base64'), fingerprint,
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
  return query.eq(req.user.role === 'patient' ? 'sender_id' : 'recipient_id', req.user.sub);
}

router.get('/submissions', wrap(async (req,res) => {
  const list = await scope(req,supabase.from('mutual_submissions').select(metadata))
    .order('created_at',{ascending:false}).limit(100);
  if (list.error) return unavailable(res);
  return res.json({ role:req.user.role, submissions:list.data });
}));

router.get('/submissions/:id/file', wrap(async (req,res) => {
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
