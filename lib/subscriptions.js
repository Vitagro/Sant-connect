const express = require('express');
const { supabase } = require('./supabase');
const { requireAuth, requireRole } = require('./auth');
const router = express.Router();
const roles = ['medecin', 'pharmacie', 'labo'];
const labels = { medecin: 'Cabinet', pharmacie: 'Officine', labo: 'Laboratoire' };
const table = 'professional_subscriptions';
const fields = 'id,role,months,cents,order_id,paid_at,expires_at,capture_id';
const professional = requireRole(...roles);
const admin = requireRole('super_admin');
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;
const origin = 'https://santeconnect-vita.vercel.app';
const unavailable = res => res.status(503).json({ error: 'Paiement en ligne momentanément indisponible.' });
const ready = () => Boolean(process.env.PAYPAL_CLIENT_ID && process.env.PAYPAL_CLIENT_SECRET && process.env.PAYPAL_MODE === 'live');

router.use((req, res, next) => { res.set('Cache-Control', 'no-store'); next(); }, requireAuth);

function route(handler) {
  return async (req, res) => {
    try { await handler(req, res); } catch { unavailable(res); }
  };
}
async function current(userId, role) {
  const result = await supabase.from(table).select(fields).eq('user_id', userId).eq('role', role)
    .order('created_at', { ascending: false }).limit(1).maybeSingle();
  if (result.error) throw result.error;
  return result.data;
}
function show(quote) {
  if (!quote) return null;
  const { id, role, months, cents, paid_at, expires_at, capture_id, order_id } = quote;
  return { id, role, months, cents, paid_at, expires_at, capture_id, started: Boolean(order_id) };
}

router.get('/trial', professional, route(async (req, res) => {
  const result = await supabase.from('professional_trials').select('completed_at')
    .eq('user_id', req.user.sub).maybeSingle();
  if (result.error) return res.sendStatus(503);
  res.json({ used: Boolean(result.data) });
}));
router.post('/trial', professional, route(async (req, res) => {
  if (!req.body || Object.keys(req.body).length !== 0) return res.sendStatus(400);
  const result = await supabase.from('professional_trials').insert({
    user_id: req.user.sub, role: req.user.role,
  });
  if (result.error?.code === '23505') return res.sendStatus(409);
  if (result.error) return res.sendStatus(503);
  res.status(201).json({ used: true });
}));

router.get('/', professional, route(async (req, res) => {
  res.json({ enabled: ready(), role: req.user.role, quote: show(await current(req.user.sub, req.user.role)) });
}));
router.get('/quotes/:userId', admin, route(async (req, res) => {
  if (!uuid.test(req.params.userId)) return res.sendStatus(400);
  const result = await supabase.from(table).select(fields).eq('user_id', req.params.userId)
    .order('created_at', { ascending:false }).limit(1).maybeSingle();
  if (result.error) return unavailable(res);
  res.json({ quote:show(result.data), enabled:ready() });
}));
router.delete('/quotes/:id', admin, route(async (req, res) => {
  if (!uuid.test(req.params.id)) return res.sendStatus(400);
  const result = await supabase.from(table).delete().eq('id', req.params.id)
    .is('paid_at', null).is('order_id', null).select('id').maybeSingle();
  if (result.error) return unavailable(res);
  if (!result.data) return res.sendStatus(409);
  res.json({ removed:true });
}));
router.post('/quotes', admin, route(async (req, res) => {
  const { userId, cents, months } = req.body || {};
  if (typeof userId !== 'string' || !uuid.test(userId) || !Number.isInteger(cents) || cents < 1 || cents > 99999999 || ![1, 12].includes(months)) {
    return res.status(400).json({ error: 'Vérifiez le montant et la durée du devis.' });
  }
  const account = await supabase.from('users').select('role').eq('id', userId).eq('is_active', true).maybeSingle();
  if (account.error) return unavailable(res);
  const role = account.data?.role;
  if (!roles.includes(role)) return res.sendStatus(404);
  const previous = await current(userId, role);
  if (previous && (!previous.paid_at || Date.parse(previous.expires_at) > Date.now())) {
    return res.status(409).json({ error: 'Ce compte a déjà un devis en attente ou un abonnement actif.' });
  }
  const result = await supabase.from(table).insert({ user_id:userId, role, months, cents, created_by:req.user.sub })
    .select(fields).single();
  if (result.error?.code === '23505') return res.status(409).json({ error: 'Un devis existe déjà.' });
  if (result.error) return unavailable(res);
  res.status(201).json(show(result.data));
}));

async function paypal(path, method, body, key) {
  const base = 'https://api-m.paypal.com';
  const credentials = Buffer.from(process.env.PAYPAL_CLIENT_ID + ':' + process.env.PAYPAL_CLIENT_SECRET).toString('base64');
  const token = await fetch(base + '/v1/oauth2/token', {
    method:'POST', headers:{ Authorization:'Basic ' + credentials, 'Content-Type':'application/x-www-form-urlencoded' },
    body:'grant_type=client_credentials', signal:AbortSignal.timeout(8000),
  });
  if (!token.ok) throw new Error('Payment authorization failed');
  const access = (await token.json()).access_token;
  const result = await fetch(base + '/v2/checkout/orders' + path, {
    method, headers:{ Authorization:'Bearer ' + access, 'Content-Type':'application/json', Prefer:'return=representation',
      ...(key && { 'PayPal-Request-Id':key }) }, body:body && JSON.stringify(body), signal:AbortSignal.timeout(12000),
  });
  if (!result.ok) throw new Error('Payment request failed');
  return result.json();
}
function amount(quote) {
  return { currency_code:'EUR', value:(quote.cents / 100).toFixed(2) };
}
function paymentLink(order) {
  const link = order.links?.find(item => ['approve','payer-action'].includes(item.rel));
  if (!link) return null;
  const url = new URL(link.href);
  return url.origin === 'https://www.paypal.com' && url.searchParams.get('token') === order.id ? url.href : null;
}
function confirmed(order, quote) {
  const unit = order.purchase_units?.[0];
  const capture = unit?.payments?.captures?.[0];
  return order.id === quote.order_id && order.status === 'COMPLETED' && order.purchase_units?.length === 1 &&
    unit.custom_id === quote.id && unit.payments?.captures?.length === 1 && capture?.status === 'COMPLETED' &&
    capture.amount?.currency_code === 'EUR' && capture.amount.value === amount(quote).value && capture.id ? capture : null;
}
function endDate(start, months) {
  const date = new Date(start);
  const day = date.getUTCDate();
  date.setUTCDate(1);
  date.setUTCMonth(date.getUTCMonth() + months);
  const lastDay = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate();
  date.setUTCDate(Math.min(day, lastDay));
  return date.toISOString();
}
async function settle(quote, order) {
  const capture = confirmed(order, quote);
  if (!capture || !Number.isFinite(Date.parse(capture.create_time))) return null;
  const paid_at = new Date(capture.create_time).toISOString();
  const result = await supabase.from(table).update({ paid_at, expires_at:endDate(paid_at, quote.months), capture_id:capture.id })
    .eq('id', quote.id).eq('order_id', order.id).is('paid_at', null).select(fields).maybeSingle();
  if (result.error) throw result.error;
  if (result.data) return show(result.data);
  const existing = await supabase.from(table).select(fields).eq('id', quote.id).eq('capture_id', capture.id).maybeSingle();
  if (existing.error) throw existing.error;
  return show(existing.data);
}
router.post('/checkout', professional, route(async (req, res) => {
  if (!ready()) return unavailable(res);
  const quote = await current(req.user.sub, req.user.role);
  if (!quote || quote.id !== req.body?.quoteId || quote.paid_at) return res.sendStatus(409);
  const order = quote.order_id ? await paypal('/' + quote.order_id, 'GET') : await paypal('', 'POST', {
    intent:'CAPTURE',
    purchase_units:[{ custom_id:quote.id, amount:amount(quote), description:'SantéConnect · ' + labels[quote.role] + ' · ' + quote.months + ' mois' }],
    payment_source:{ paypal:{ experience_context:{ user_action:'PAY_NOW', shipping_preference:'NO_SHIPPING',
      return_url:origin + '/offres.html?payment=return', cancel_url:origin + '/offres.html?payment=cancel' } } },
  }, quote.id);
  if (!/^[A-Z0-9]{8,32}$/.test(order.id) || (quote.order_id && order.id !== quote.order_id)) return unavailable(res);
  if (!quote.order_id) {
    const saved = await supabase.from(table).update({order_id:order.id}).eq('id', quote.id)
      .is('order_id', null).select('id').maybeSingle();
    if (saved.error || !saved.data) return res.sendStatus(409);
    quote.order_id = order.id;
  }
  if (order.status === 'COMPLETED') {
    const paid = await settle(quote, order);
    if (!paid) return res.sendStatus(409);
    return res.json({ quote:paid });
  }
  if (order.status === 'APPROVED') return res.json({ approved:true });
  const url = paymentLink(order);
  if (!url || !['CREATED','PAYER_ACTION_REQUIRED'].includes(order.status)) return unavailable(res);
  res.json({ url });
}));
router.post('/confirm', professional, route(async (req, res) => {
  if (!ready()) return unavailable(res);
  const quote = await current(req.user.sub, req.user.role);
  if (!quote?.order_id || quote.id !== req.body?.quoteId || (req.body.token && quote.order_id !== req.body.token)) return res.sendStatus(409);
  if (quote.paid_at) return res.json({ quote:show(quote) });
  let order = await paypal('/' + quote.order_id, 'GET');
  if (order.id !== quote.order_id || order.purchase_units?.length !== 1 || order.purchase_units[0].custom_id !== quote.id ||
    order.purchase_units[0].amount?.currency_code !== 'EUR' || order.purchase_units[0].amount.value !== amount(quote).value) return res.sendStatus(409);
  if (order.status === 'APPROVED') {
    order = await paypal('/' + quote.order_id + '/capture', 'POST', {}, 'capture-' + quote.id);
    // A minimal capture response can omit the purchase unit metadata.
    if (order.status === 'COMPLETED' && !confirmed(order, quote)) {
      order = await paypal('/' + quote.order_id, 'GET');
    }
  }
  const paid = await settle(quote, order);
  if (!paid) return res.status(409).json({ error:'Paiement en attente de confirmation.' });
  res.json({ quote:paid });
}));
module.exports = router;
