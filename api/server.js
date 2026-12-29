// api/server.js — SantéConnect v3 by Vita Tech
// Domain: vita-core.org
require('dotenv').config();
const express  = require('express');
const cors     = require('cors');
const helmet   = require('helmet');
const rateLimit = require('express-rate-limit');
const path     = require('path');
const crypto   = require('crypto');
const Joi      = require('joi');
const { supabase } = require('../lib/supabase');
const { serveDocumentAsset } = require('../lib/document-assets');
const { evidenceHandler } = require('../lib/evidence');
const { generateRecoveryCode, resetPassword, changePassword } = require('../lib/account-security');
const { getWorkspace, evidenceTopics } = require('../lib/evidence-topics');
const team = require('../lib/doctor-team');
const appointments = require('../lib/appointments');
const careFlow = require('../lib/care-flow');
const employment = require('../lib/employment');
const insuranceDelivery = require('../lib/insurance-delivery');
const workspaceSummary = require('../lib/workspace-summary');
const providerLocation = require('../lib/provider-location');
const labServices = require('../lib/lab-services');
const { specialtyFields } = require('../public/js/specialties');
const { termsAcceptance } = require('../lib/terms');
const publicTrust = require('../lib/public-trust');
const { isTeamRole, isEmailRequiredForRole, hashPassword, comparePassword, signToken, requireAuth, requireRole } = require('../lib/auth');

// Reserve the administrative username for operator-managed accounts.
const SUPERADMIN_USERNAME = process.env.SUPERADMIN_USERNAME || 'superadmin';
const PUBLIC_ROLES = ['medecin', 'patient', 'labo', 'pharmacie', 'assurance', 'rh'];

const app = express();

// ── SECURITY HEADERS ──────────────────────────────────────────
app.use(helmet({
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc:  ["'self'", "'unsafe-inline'", "fonts.googleapis.com"],
      styleSrc:   ["'self'", "'unsafe-inline'", "fonts.googleapis.com", "fonts.gstatic.com"],
      fontSrc:    ["'self'", "fonts.gstatic.com"],
      imgSrc:     ["'self'", "data:", "blob:"],
      connectSrc: ["'self'", process.env.SUPABASE_URL || '', "https://api.twilio.com"],
    },
  },
  hsts: { maxAge: 31536000, includeSubDomains: true, preload: true },
}));

app.use(cors({
  origin: [
    'https://vita-core.org',
    'https://www.vita-core.org',
    'https://sante.vita-core.org',
    process.env.FRONTEND_URL || 'http://localhost:3000',
  ],
  methods: ['GET','POST','PUT','DELETE'],
  credentials: true,
}));

app.use(express.json({ limit: '5mb' }));
app.use(express.static(path.join(__dirname, '../public')));

app.get('/api/document-assets/:asset', serveDocumentAsset);

// ── RATE LIMITING ─────────────────────────────────────────────
app.use('/api/', rateLimit({ windowMs: 15*60*1000, max: 100, standardHeaders: true }));
app.use('/api/auth/', rateLimit({ windowMs: 15*60*1000, max: 5, skipSuccessfulRequests: true }));
app.use('/api/paiements/', rateLimit({ windowMs: 60*60*1000, max: 10 }));
app.use('/api/appointments', appointments);
app.use('/api/centres', require('../lib/centres'));
app.use('/api/subscriptions', require('../lib/subscriptions'));
app.use('/api/care', careFlow);
app.use('/api/employment', employment);
app.use('/api/insurance-delivery', insuranceDelivery);
app.use('/api/workspace-summary', workspaceSummary);
app.use('/api/provider-location', providerLocation);
app.use('/api/lab-services', labServices);
app.use('/api/public-trust', publicTrust);
app.use('/api/hosted-chat', require('../lib/hosted-chat'));

function evidenceNoCache(req, res, next) {
  res.set('Cache-Control', 'no-store');
  next();
}

function requireEvidenceAccount(req, res, next) {
  if (!getWorkspace(req.user.role)) return res.status(403).json({ error: 'role_not_allowed' });
  next();
}

app.get('/api/evidence/topics', evidenceNoCache, requireAuth, requireDatabase, requireEvidenceAccount, evidenceTopics);

const evidenceRateLimit = rateLimit({ windowMs: 15 * 60 * 1000, limit: 15, standardHeaders: true, legacyHeaders: false });
app.post('/api/evidence/free',
  evidenceNoCache, requireAuth, requireDatabase, requireEvidenceAccount, evidenceRateLimit,
  evidenceHandler({freeText:true}));
app.all('/api/evidence',
  evidenceNoCache, requireAuth, requireDatabase, requireEvidenceAccount,
  evidenceRateLimit,
  evidenceHandler());

function requireDatabase(req, res, next) {
  if (!supabase) return res.status(503).json({ error: 'Service momentanément indisponible.' });
  next();
}

function requireAccountService(req, res, next) {
  res.set('Cache-Control', 'no-store');
  if (!supabase || !process.env.JWT_SECRET?.trim()) {
    return res.status(503).json({ error: 'Service des comptes momentanément indisponible. Vous pouvez continuer sans compte.' });
  }
  next();
}

// ── STATUS ────────────────────────────────────────────────────
app.get('/api/status', async (req, res) => {
  const { error } = supabase ? await supabase.from('ordonnances').select('id', { head: true }).limit(1) : { error: true };
  res.json({
    status: 'ok',
    service: 'SantéConnect v3',
    powered_by: 'Vita Tech',
    domain: 'vita-core.org',
    supabase: !error,
    whatsapp: !!process.env.TWILIO_ACCOUNT_SID,
    timestamp: new Date().toISOString(),
  });
});

function excludeTeamAccounts(req, res, next) {
  if (isTeamRole(req.user.role) || req.user.role === 'rh') return res.status(403).json({ error: 'Accès réservé aux comptes habilités.' });
  next();
}

// ── LISTS ─────────────────────────────────────────────────────
app.get('/api/pharmacies', requireAuth, excludeTeamAccounts, requireDatabase, async (req, res) => {
  const { data, error } = await supabase.from('pharmacies').select('*').is('archived_at', null).order('nom');
  if (error) return res.status(500).json({ error: error.message });
  res.json(data);
});

app.get('/api/laboratoires', requireAuth, excludeTeamAccounts, requireDatabase, async (req, res) => {
  const { data, error } = await supabase.from('laboratoires').select('*').is('archived_at', null).order('nom');
  if (error) return res.status(500).json({ error: error.message });
  res.json(data);
});

// Older demo routes are retained as explicit, authenticated retirement responses.
const retiredCareRoute = (req, res) => {
  res.set('Cache-Control', 'no-store');
  return res.status(410).json({ error: 'Utilisez le suivi des soins ou l’espace de dépôt auprès de la mutuelle.' });
};
app.post('/api/ordonnances', requireAuth, retiredCareRoute);
app.post('/api/confirmations/pharmacie', requireAuth, retiredCareRoute);
app.post('/api/confirmations/labo', requireAuth, retiredCareRoute);
app.post('/api/assurances/verifier', requireAuth, retiredCareRoute);

// ── PAYMENT INITIATE ──────────────────────────────────────────
app.post('/api/paiements/initier', requireAuth, excludeTeamAccounts, requireDatabase, async (req, res) => {
  const { montant, methode, ordonnance_id, patient_id } = req.body;
  if (!montant || montant <= 0) return res.status(400).json({ error: 'Montant invalide' });

  try {
    if (methode === 'cmi') {
      const txId = 'CMI-' + Date.now() + '-' + crypto.randomBytes(4).toString('hex').toUpperCase();
      const payload = {
        clientid: process.env.CMI_CLIENT_ID || 'VITACORE',
        amount: parseFloat(montant).toFixed(2),
        currency: '504',
        oid: txId,
        okurl: `https://vita-core.org/paiement/success?ref=${txId}`,
        failurl: `https://vita-core.org/paiement/error?ref=${txId}`,
        lang: 'fr',
        use3DSecure: 'Y',
        BillToName: req.body.patientNom || 'Patient',
        email: req.body.patientEmail || '',
      };
      await supabase.from('transactions').insert([{
        id: txId, ordonnance_id: ordonnance_id || null,
        montant, devise: 'MAD', methode: 'cmi', statut: 'pending',
        created_at: new Date().toISOString(),
        expires_at: new Date(Date.now() + 30*60*1000).toISOString(),
      }]).catch(() => {});
      return res.json({ method: 'cmi', transaction_id: txId, redirect_url: process.env.CMI_GATEWAY_URL || 'https://testpayment.cmi.co.ma/fim/est3Dgate', form_data: payload });
    }

    if (methode === 'virement') {
      const ref = 'SC-' + new Date().getFullYear() + '-' + crypto.createHmac('sha256', process.env.VIREMENT_SECRET || 'vitacore')
        .update(`${ordonnance_id}:${montant}:${Date.now()}`).digest('hex').slice(0,8).toUpperCase();
      await supabase.from('transactions').insert([{
        id: ref, ordonnance_id: ordonnance_id || null,
        montant, devise: 'MAD', methode: 'virement', statut: 'en_attente_virement',
        reference_virement: ref, created_at: new Date().toISOString(),
      }]).catch(() => {});
      return res.json({
        method: 'virement', reference: ref,
        iban: process.env.BANK_IBAN || 'MA64 0000 0000 0000 0000 0000 00',
        swift: process.env.BANK_SWIFT || 'BCMAMAMC',
        montant, devise: 'MAD', validite: '72h',
      });
    }

    // Generic (payzone, wafacash, edahabia, cash)
    const ref = 'SC-' + methode.toUpperCase() + '-' + crypto.randomBytes(4).toString('hex').toUpperCase();
    res.json({ method: methode, reference: ref, montant, devise: 'MAD', message: 'Paiement initié' });

  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── CMI CALLBACK ──────────────────────────────────────────────
app.post('/api/paiements/callback/cmi', requireDatabase, async (req, res) => {
  const { oid, Response } = req.body;
  if (Response === 'Approved') {
    await supabase.from('transactions').update({ statut: 'payee', paid_at: new Date().toISOString() }).eq('id', oid).catch(() => {});
    console.log('[CMI] Paiement approuvé:', oid);
  } else {
    await supabase.from('transactions').update({ statut: 'echec' }).eq('id', oid).catch(() => {});
  }
  res.send('OK');
});

app.post('/api/notify/test', requireAuth, retiredCareRoute);

// ── ORDONNANCES LIST ──────────────────────────────────────────
app.get('/api/ordonnances', requireAuth, requireRole('super_admin'), requireDatabase, async (req, res) => {
  const { pharmacie_id, labo_id, statut, limit = 20 } = req.query;
  let q = supabase.from('ordonnances').select(`
    *, medecins(*), patients(*), pharmacies(*), laboratoires(*),
    medicaments_prescrits(*), analyses_prescrites(*)
  `).order('created_at', { ascending: false }).limit(Number(limit));
  if (pharmacie_id) q = q.eq('pharmacie_id', pharmacie_id);
  if (labo_id) q = q.eq('labo_id', labo_id);
  if (statut) q = q.eq('statut', statut);
  const { data, error } = await q;
  if (error) return res.status(500).json({ error: error.message });
  res.json(data);
});

// ── AUTH: REGISTER ────────────────────────────────────────────
app.post('/api/auth/register', requireAccountService, termsAcceptance, async (req, res) => {
  const { username: rawUsername, password, role, email: rawEmail, nom, prenom, telephone, profile } = req.body || {};
  const username = typeof rawUsername === 'string' ? rawUsername.trim() : '';
  const email = typeof rawEmail === 'string' ? rawEmail.trim() : '';

  if (!username || typeof password !== 'string' || !PUBLIC_ROLES.includes(role)) {
    return res.status(400).json({ error: 'Vérifiez le nom d’utilisateur, le mot de passe et le rôle.' });
  }
  if (username.toLowerCase() === SUPERADMIN_USERNAME.trim().toLowerCase()) {
    return res.status(400).json({ error: 'Ce nom d’utilisateur n’est pas disponible.' });
  }
  if (password.length < 6 || Buffer.byteLength(password, 'utf8') > 72) {
    return res.status(400).json({ error: 'Choisissez un mot de passe de 6 caractères minimum et de 72 octets maximum.' });
  }
  if (isEmailRequiredForRole(role) && !email) {
    return res.status(400).json({ error: 'L’email est obligatoire pour ce type de compte.' });
  }

  const specialty = role === 'medecin' && profile?.specialty !== undefined
    ? specialtyFields(profile.specialty, profile.other) : null;
  if (role === 'medecin' && profile?.specialty !== undefined && !specialty) {
    return res.status(400).json({ error: 'Choisissez une spécialité ou indiquez son nom exact dans « Autre ».' });
  }
  const profileName = profile?.nom || nom;
  if (role === 'medecin' && (!nom || !prenom)) {
    return res.status(400).json({ error: 'Le nom et le prénom du médecin sont obligatoires.' });
  }
  const profileTables = { medecin: 'medecins', labo: 'laboratoires', pharmacie: 'pharmacies', assurance: 'assurances' };
  const table = profileTables[role];
  if (table && !profileName) {
    return res.status(400).json({ error: 'Renseignez le nom de votre établissement ou votre nom.' });
  }

  const id = crypto.randomUUID();
  let profileId = null;
  let stage = 'lookup';
  try {
    // Prepare the session before any write, so a bad JWT configuration cannot leave a new account behind.
    const token = signToken({ id, username, role });
    const { data: existing, error: lookupError } = await supabase.from('users')
      .select('id').eq('username', username).maybeSingle();
    if (lookupError) throw lookupError;
    if (existing) return res.status(409).json({ error: 'Ce nom d’utilisateur est déjà pris.' });
    const password_hash = await hashPassword(password);

    if (table) {
      stage = 'profile';
      const values = role === 'medecin'
        ? { nom, prenom, ...(specialty || { titre: profile?.titre || 'generaliste' }), cabinet: profile?.cabinet || profileName,
          ville: profile?.ville || '', telephone: telephone || '', email: email || null }
        : { nom: profileName, adresse: profile?.adresse || null, ville: profile?.ville || null, telephone: telephone || null };
      const { data, error } = await supabase.from(table).insert(values).select('id').single();
      if (error) throw error;
      profileId = data.id;
    }

    stage = 'account';
    const { data: user, error } = await supabase.from('users').insert({
      id, username, email: email || null, password_hash, role,
      nom: nom || null, prenom: prenom || null, telephone: telephone || null, profile_id: profileId,
      ...req.termsAcceptance,
    }).select('id, username, email, role, nom, prenom, telephone').single();
    if (error) throw error;
    return res.status(201).json({ token, user });
  } catch (err) {
    // Delete only a profile we just created, and only when Postgres definitively rejected the account write.
    if (profileId && stage === 'account' && /^[0-9A-Z]{5}$/.test(err.code || '')) {
      const { error: cleanupError } = await supabase.from(table).delete().eq('id', profileId);
      if (cleanupError) console.error('[register] profile cleanup failed', cleanupError.code || 'unknown');
    }
    if (stage === 'account' && err.code === '23505') {
      return res.status(409).json({ error: 'Ce nom d’utilisateur est déjà pris.' });
    }
    console.error('[register]', stage, err.code || 'unavailable');
    return res.status(503).json({ error: 'Inscription momentanément indisponible. Vous pouvez continuer sans compte.' });
  }
});


// ── AUTH: LOGIN ───────────────────────────────────────────────
app.post('/api/auth/login', requireAccountService, async (req, res) => {
  const { username, password } = req.body || {};
  if (!username || !password) return res.status(400).json({ error: 'Identifiants requis.' });

  try {
    const { data: user, error } = await supabase.from('users').select('*').eq('username', username).maybeSingle();
    if (error) throw error;
    if (!user || !user.is_active) return res.status(401).json({ error: 'Identifiants invalides.' });

    if (isTeamRole(user.role)) {
      const owner = await supabase.from('users').select('id').eq('id', user.team_owner_id)
        .eq('is_active', true).eq('role', 'medecin').maybeSingle();
      if (owner.error) throw owner.error;
      if (!owner.data) return res.status(401).json({ error: 'Identifiants invalides.' });
    }
    const ok = await comparePassword(password, user.password_hash);
    if (!ok) return res.status(401).json({ error: 'Identifiants invalides.' });

    const publicUser = { id: user.id, username: user.username, email: user.email, role: user.role, nom: user.nom, prenom: user.prenom, telephone: user.telephone };
    const token = signToken(user);
    res.json({ token, user: publicUser });
  } catch (err) {
    console.error('[login]', err.code || 'unavailable');
    res.status(503).json({ error: 'Connexion momentanément indisponible. Vous pouvez continuer sans compte.' });
  }
});

app.post('/api/auth/recovery-code', requireAccountService, requireAuth, generateRecoveryCode);
app.post('/api/auth/reset-password', requireAccountService, resetPassword);
app.post('/api/auth/change-password', requireAccountService, requireAuth, changePassword);

function doctorTeamAction(handler) {
  return async (req, res) => {
    try {
      await handler(req, res);
    } catch {
      res.status(503).json({ error: 'Gestion de l’équipe momentanément indisponible.' });
    }
  };
}

app.post('/api/auth/team-accept', requireAccountService, termsAcceptance, doctorTeamAction(team.accept));
app.get('/api/team', evidenceNoCache, requireAuth, requireRole('medecin'), doctorTeamAction(team.list));
app.post('/api/team', evidenceNoCache, requireAuth, requireRole('medecin'), doctorTeamAction(team.invite));
app.patch('/api/team/:id', evidenceNoCache, requireAuth, requireRole('medecin'), doctorTeamAction(team.update));

// ── AUTH: ME ──────────────────────────────────────────────────
app.get('/api/auth/me', requireAuth, requireDatabase, async (req, res) => {
  const { data: user, error } = await supabase.from('users')
    .select('id, username, email, role, nom, prenom, telephone').eq('id', req.user.sub).eq('is_active', true).maybeSingle();
  if (error) return res.status(503).json({ error: 'Service des comptes momentanément indisponible.' });
  if (!user) return res.status(404).json({ error: 'Utilisateur introuvable.' });
  res.json({ user });
});

app.get('/api/assurances/queue', requireAuth, retiredCareRoute);

// ── ADMIN: PERMISSIONS MATRIX (Super Admin) ──────────────────
app.get('/api/admin/permissions', requireAuth, requireRole('super_admin'), requireDatabase, async (req, res) => {
  const { data, error } = await supabase.from('role_permissions').select('*').order('role');
  if (error) return res.status(500).json({ error: error.message });
  res.json(data);
});

app.put('/api/admin/permissions/:role', requireAuth, requireRole('super_admin'), requireDatabase, async (req, res) => {
  const { role } = req.params;
  const allowed = ['can_view_ordonnances', 'can_view_patients', 'can_view_pharmacies', 'can_view_laboratoires', 'can_view_assurances', 'can_view_transactions', 'can_manage_users'];
  const updates = {};
  for (const key of allowed) if (key in req.body) updates[key] = !!req.body[key];
  updates.updated_at = new Date().toISOString();

  const { data, error } = await supabase.from('role_permissions').update(updates).eq('role', role).select().single();
  if (error) return res.status(500).json({ error: error.message });
  res.json(data);
});

// ── ADMIN: USER LIST (Super Admin) ────────────────────────────
app.get('/api/admin/users', requireAuth, requireRole('super_admin'), requireDatabase, async (req, res) => {
  res.set('Cache-Control', 'private, no-store');
  const { data, error } = await supabase.from('users')
    .select('id, username, email, role, nom, prenom, telephone, is_active, care_authorized, created_at, team_owner_id, session_version')
    .is('deleted_at', null)
    .order('created_at', { ascending: false });
  if (error) return res.status(500).json({ error: error.message });
  res.json(data);
});

app.delete('/api/admin/users/:id', requireAuth, requireRole('super_admin'), requireDatabase, async (req, res) => {
  const { id } = req.params;
  const { username } = req.body || {};
  if (!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(id) ||
      typeof username !== 'string' || !username || Object.keys(req.body).length !== 1) {
    return res.status(400).json({ error: 'Confirmez l’identifiant du compte.' });
  }
  if (id.toLowerCase() === req.user.sub) return res.sendStatus(403);
  const { data, error } = await supabase.rpc('admin_remove_account', {
    p_actor: req.user.sub, p_target: id, p_username: username,
  });
  if (error) return res.status(503).json({ error: 'Suppression momentanément indisponible.' });
  if (data === 'removed') return res.sendStatus(204);
  if (data === 'forbidden') return res.status(403).json({ error: 'Compte super administrateur protégé.' });
  if (data === 'missing') return res.status(404).json({ error: 'Compte introuvable.' });
  if (data === 'team') return res.status(409).json({ error: 'Supprimez d’abord les comptes de l’équipe rattachée à ce médecin.' });
  return res.status(409).json({ error: 'Identifiant incorrect. Vérifiez le compte sélectionné.' });
});

const accountEdit = Joi.object({
  username: Joi.string().trim().max(255).pattern(/^[^\u0000-\u001f\u007f]+$/),
  email: Joi.string().trim().email({ tlds: { allow: false } }).max(254).allow(null),
  nom: Joi.string().trim().max(80).allow(null),
  prenom: Joi.string().trim().max(80).allow(null),
  telephone: Joi.string().trim().max(32).pattern(/^\+?[0-9 ()-]{6,32}$/).allow(null),
  role: Joi.string().valid(...PUBLIC_ROLES, 'assistant', 'infirmier', 'super_admin'),
  team_owner_id: Joi.string().guid().allow(null),
  establishment: Joi.string().trim().max(160),
  version: Joi.number().integer().min(0),
}).or('username','email','nom','prenom','telephone','role','team_owner_id');
const editErrors = {
  forbidden: 'Rôle super administrateur protégé.',
  missing: 'Compte introuvable.',
  stale: 'Ce compte a changé. Actualisez la liste avant de réessayer.',
  duplicate: 'Ce nom d’utilisateur est déjà pris.',
  email: 'Une adresse email est obligatoire pour ce rôle.',
  name: 'Le nom et le prénom du médecin sont obligatoires.',
  staff_name: 'Utilisez un identifiant d’équipe en minuscules de 3 à 32 caractères.',
  owner: 'Sélectionnez un médecin actif.',
  invitation: 'Le membre doit d’abord accepter son invitation.',
  team: 'Ce médecin a encore des membres dans son équipe.',
  pending: 'Terminez les rendez-vous, demandes ou abonnements en cours avant de changer le rôle.',
  establishment: 'Indiquez le nom de l’établissement.',
};
app.put('/api/admin/users/:id', requireAuth, requireRole('super_admin'), requireDatabase, async (req, res) => {
  if (Joi.string().guid().validate(req.params.id).error) return res.sendStatus(400);
  const { is_active, care_authorized } = req.body || {};
  if (is_active === undefined && care_authorized === undefined) {
    const { value, error } = accountEdit.validate(req.body, {convert:false});
    if (error || !value) return res.status(400).json({ error: 'Vérifiez les informations du compte.' });
    if (value.username?.toLowerCase() === SUPERADMIN_USERNAME.trim().toLowerCase() && req.user.sub !== req.params.id)
      return res.status(409).json({ error: editErrors.duplicate });
    const result = await supabase.rpc('admin_edit_account', {
      p_actor: req.user.sub, p_target: req.params.id, p_data: value,
    });
    if (result.data === 'saved' && !result.error) return res.json({saved:true});
    if (result.error || !Object.hasOwn(editErrors, result.data))
      return res.status(503).json({error:'Modification momentanément indisponible.'});
    const code = result.data === 'forbidden' ? 403 : result.data === 'missing' ? 404 : 409;
    return res.status(code).json({error:editErrors[result.data]});
  }
  const updates = req.body;
  if (Object.keys(updates).length !== 1 || typeof (is_active ?? care_authorized) !== 'boolean') return res.sendStatus(400);

  const { data, error } = await supabase.from('users').update(updates).eq('id', req.params.id)
    .is('deleted_at', null).neq('role', 'super_admin')
    .select('id, username, email, role, is_active, care_authorized').maybeSingle();
  if (error) return res.status(500).json({ error: error.message });
  if (!data) return res.status(404).json({ error: 'Compte introuvable.' });
  res.json(data);
});

// ── STATIC FALLBACK ───────────────────────────────────────────
app.get('*', (req, res) => {
  res.sendFile(path.join(__dirname, '../public/index.html'));
});

const PORT = process.env.PORT || 3000;
if (require.main === module) app.listen(PORT, () => {
  console.log('\n🏥 SantéConnect v3 — Powered by Vita Tech');
  console.log(`🌐 Domain  : https://vita-core.org`);
  console.log(`📡 API     : http://localhost:${PORT}/api`);
  console.log(`📦 Supabase: ${supabase ? '✅' : '⚠ Non configuré'}`);
  console.log(`💬 WhatsApp: ${process.env.TWILIO_ACCOUNT_SID ? '✅' : '⚠ Non configuré'}`);
  console.log(`💳 CMI     : ${process.env.CMI_CLIENT_ID ? '✅' : '⚠ Non configuré'}\n`);
});

module.exports = app;
