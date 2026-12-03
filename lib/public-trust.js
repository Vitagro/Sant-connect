const express = require('express');
const rateLimit = require('express-rate-limit');
const { supabase } = require('./supabase');
const { requireAuth, requireRole, verifyToken } = require('./auth');

const router = express.Router();
const admin = [requireAuth, requireRole('super_admin')];
const sameOrigin = (req,res,next) => {
  try {
    const allowed = ['https://santeconnect-vita.vercel.app', 'https://sante.vita-core.org'];
    const origin = new URL(req.get('origin') || '');
    if (origin.host !== req.get('host') && !allowed.includes(origin.origin)) return res.sendStatus(403);
    next();
  } catch { return res.sendStatus(403); }
};

router.use((req,res,next) => { res.set('Cache-Control','no-store'); next(); });

function excludeAdminVisits(req, res, next) {
  const authorization = req.get('authorization') || '';
  if (authorization.startsWith('Bearer ')) {
    try {
      if (verifyToken(authorization.slice(7)).role === 'super_admin') return res.sendStatus(204);
    } catch {
      // Expired or invalid sessions are handled as anonymous visits.
    }
  }
  next();
}

router.get('/country', (req, res) => {
  const country = req.get('x-vercel-ip-country');
  return res.json({ country: /^[A-Z]{2}$/.test(country || '') ? country : null });
});

router.get('/language', (req, res) => {
  const country = req.get('x-vercel-ip-country');
  if (country === 'MA') return res.json({ language: 'darija' });
  if (['AR', 'BO', 'CL', 'CO', 'CR', 'DO', 'EC', 'ES', 'GT', 'HN', 'MX', 'NI', 'PA', 'PE', 'PY', 'SV', 'UY', 'VE'].includes(country)) {
    return res.json({ language: 'es' });
  }
  if (['AO', 'BR', 'CV', 'GW', 'MZ', 'PT', 'ST'].includes(country)) return res.json({ language: 'pt' });
  if (country === 'IT' || country === 'SM') return res.json({ language: 'it' });
  if (country === 'DE' || country === 'AT' || country === 'LI') return res.json({ language: 'de' });
  if (['AE', 'BH', 'DZ', 'EG', 'IQ', 'JO', 'KW', 'LB', 'LY', 'OM', 'PS', 'QA', 'SA', 'SD', 'SY', 'TN', 'YE'].includes(country)) {
    return res.json({ language: 'ar' });
  }
  if (['BJ', 'CI', 'FR', 'MC', 'SN', 'TG'].includes(country)) return res.json({ language: 'fr' });
  if (['AU', 'GB', 'GH', 'IE', 'KE', 'NG', 'NZ', 'US', 'ZA'].includes(country)) {
    return res.json({ language: 'en' });
  }
  return res.json({ language: null });
});

router.post('/view', sameOrigin, excludeAdminVisits, async (req, res) => {
  const { error } = await supabase.rpc('record_public_page_view');
  return res.sendStatus(error ? 503 : 204);
});

router.post('/visit', sameOrigin, excludeAdminVisits, async (req,res) => {
  if (req.body?.consent !== true) return res.sendStatus(400);
  const rawDistrict = req.body.district ?? '';
  if (typeof rawDistrict !== 'string' || rawDistrict.length > 60) return res.sendStatus(400);
  const district = rawDistrict.normalize('NFC').trim().replace(/\s+/gu, ' ');
  if (district && !/^\p{L}[\p{L}\p{M} .’'-]{0,59}$/u.test(district)) return res.sendStatus(400);
  const authorization = req.get('authorization') || '';
  let visitorKind = 'guest';
  if (authorization.startsWith('Bearer ')) {
    try { if (verifyToken(authorization.slice(7)).sub) visitorKind = 'account'; } catch {}
  }
  const country = req.get('x-vercel-ip-country');
  const countryCode = /^[A-Z]{2}$/.test(country || '') ? country : 'ZZ';
  let city = '';
  try {
    const decoded = decodeURIComponent(req.get('x-vercel-ip-city') || '').trim();
    if (countryCode !== 'ZZ' && /^[\p{L}\p{M}\d .’'-]{1,80}$/u.test(decoded)) city = decoded;
  } catch {}
  const { error } = await supabase.rpc('record_public_visit_detail',{
    p_country:countryCode, p_city:city, p_district:city ? district : '', p_visitor_kind:visitorKind,
  });
  return res.sendStatus(error ? 503 : 204);
});

router.get('/visits', ...admin, async (req,res) => {
  const start = new Date();
  start.setUTCHours(0, 0, 0, 0);
  start.setUTCDate(start.getUTCDate() - 29);
  const [geo, views, details, registrations] = await Promise.all([
    supabase.rpc('public_visit_report'),
    supabase.rpc('public_page_view_total'),
    supabase.rpc('public_visit_details'),
    supabase.from('users').select('id',{count:'exact',head:true}).neq('role','super_admin').gte('created_at',start.toISOString()),
  ]);
  if (geo.error || views.error || details.error || registrations.error) return res.status(503).json({error:'Statistiques indisponibles.'});
  return res.json({ ...geo.data, pageViews: views.data, details: details.data, registrations: registrations.count });
});

router.post('/privacy', sameOrigin, rateLimit({windowMs:60*60*1000,limit:5,standardHeaders:true,legacyHeaders:false}), async (req,res) => {
  const { email, category, message } = req.body || {};
  if (typeof email !== 'string' || email.length>200 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim()) ||
      !['access','rectification','opposition','erasure','other'].includes(category) ||
      typeof message !== 'string' || message.trim().length<10 || message.trim().length>500) {
    return res.status(400).json({error:'Vérifiez l’adresse e-mail et la demande (10 à 500 caractères).'});
  }
  const { error } = await supabase.from('privacy_requests').insert({email:email.trim(),category,message:message.trim()});
  if (error) return res.status(503).json({error:'La demande n’a pas pu être enregistrée.'});
  return res.status(201).json({success:true});
});

router.get('/privacy', ...admin, async (req,res) => {
  const {data,error} = await supabase.from('privacy_requests').select('id,email,category,message,status,created_at')
    .eq('status','pending').order('created_at',{ascending:true}).limit(100);
  if(error) return res.status(503).json({error:'Demandes indisponibles.'});
  return res.json(data);
});

router.post('/privacy/:id/close', ...admin, async (req,res) => {
  if (!/^[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}$/i.test(req.params.id)) return res.sendStatus(404);
  const {data,error} = await supabase.from('privacy_requests').update({status:'closed'}).eq('id',req.params.id)
    .eq('status','pending').select('id').maybeSingle();
  if(error) return res.sendStatus(503);
  return res.sendStatus(data ? 204 : 404);
});

module.exports = router;
