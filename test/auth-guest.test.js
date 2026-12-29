const { test } = require('node:test');
const assert = require('node:assert/strict');
const { createServer } = require('node:http');
const { once } = require('node:events');
const jwt = require('jsonwebtoken');

async function listen(t, server) {
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  return 'http://127.0.0.1:' + server.address().port;
}

test('sign-up creates a linked account, acts on database errors and denies anonymous private requests', async t => {
  let accountActive = true;
  let currentRole = 'medecin';
  let shared = false;
  let lastProfile;
  let user;
  let failLookup = false;
  let rejectAccount = false;
  let cleanup = 0;
  let calls = 0;
  const countQueries = new Map();
  const database = createServer(async (req, res) => {
    calls++;
    const url = new URL(req.url, 'http://localhost');
    const table = url.pathname.split('/').at(-1);
    res.setHeader('Content-Type', 'application/json');
    if (req.method === 'HEAD') {
      countQueries.set(table, url.searchParams);
      res.setHeader('Content-Range', '0-2/3');
      return res.end();
    }
    if (req.method === 'GET' && table === 'users') {
      if (failLookup) {
        res.statusCode = 401;
        return res.end(JSON.stringify({ code: '42501', message: 'test database rejection' }));
      }
      if (url.searchParams.get('id')) {
        if (url.searchParams.get('select') === 'profile_id') {
          return res.end(JSON.stringify([{ profile_id: user.profile_id }]));
        }
        return res.end(JSON.stringify(accountActive ? [{ role: currentRole, session_version: 0, care_authorized: true }] : []));
      }
      if (url.searchParams.has('care_patient_code')) return res.end(JSON.stringify([{ id: 'patient-test' }]));
      return res.end('[]');
    }
    if (table === 'appointment_slots' && req.method === 'GET') {
      assert.equal(url.searchParams.get('doctor_id'), 'eq.' + user.id);
      if (url.searchParams.get('select').startsWith('patient_id,')) {
        assert.equal(url.searchParams.get('status'), 'eq.booked');
        assert.equal(url.searchParams.get('patient.is_active'), 'eq.true');
        return res.end(JSON.stringify(url.searchParams.get('id').endsWith('01') ? [{ patient_id:'patient-test' }] : []));
      }
      if (url.searchParams.has('patient_id')) {
        assert.equal(url.searchParams.get('patient_id'), 'eq.patient-test');
        assert.equal(url.searchParams.get('status'), 'eq.booked');
        return res.end('[]');
      }
      return res.end(JSON.stringify([{ id:'slot', status:'booked', patient:{ nom:'Test', prenom:'Adil' } }]));
    }
    if (table === 'patient_private_profiles' && req.method === 'GET') {
      assert.equal(url.searchParams.get('select'), 'birth_date');
      assert.equal(url.searchParams.get('patient_id'), 'eq.patient-test');
      assert.equal(url.searchParams.get('share_birth_date'), 'eq.true');
      return res.end(JSON.stringify(shared ? [{ birth_date:'2000-01-01' }] : []));
    }
    if (req.method === 'DELETE' && table === 'medecins') {
      cleanup++;
      res.statusCode = 204;
      return res.end();
    }
    let text = '';
    for await (const chunk of req) text += chunk;
    const record = JSON.parse(text || '{}');
    if (table === 'admin_edit_account' && req.method === 'POST') {
      assert.equal(record.p_actor, user.id);
      assert.deepEqual(record.p_data, {nom:'Exemple',role:'patient',version:0});
      return res.end(JSON.stringify('saved'));
    }
    if (table === 'admin_remove_account' && req.method === 'POST') {
      assert.equal(record.p_actor, user.id);
      assert.equal(record.p_target, 'd0213c0f-2ffa-4551-b114-8b0698121234');
      assert.equal(record.p_username, 'test-account');
      return res.end(JSON.stringify('removed'));
    }
    if (table === 'medecins' && req.method === 'GET') {
      return res.end(JSON.stringify([lastProfile]));
    }
    if (table === 'medecins' && req.method === 'PATCH') {
      assert.equal(url.searchParams.get('id'), 'eq.' + user.profile_id);
      lastProfile = { ...lastProfile, ...record };
      return res.end(JSON.stringify([{ id: user.profile_id }]));
    }
    if (req.method === 'POST' && table === 'medecins') {
      lastProfile = record;
      res.statusCode = 201;
      return res.end(JSON.stringify({ id: 'test-profile' }));
    }
    if (req.method === 'POST' && table === 'users') {
      if (rejectAccount) {
        res.statusCode = 409;
        return res.end(JSON.stringify({ code: '23505', message: 'test duplicate' }));
      }
      user = record;
      const { password_hash, ...publicUser } = record;
      res.statusCode = 201;
      return res.end(JSON.stringify(publicUser));
    }
    res.statusCode = 500;
    res.end('{"message":"unexpected test request"}');
  });
  process.env.SUPABASE_URL = await listen(t, database);
  process.env.SUPABASE_SERVICE_KEY = 'test-only';
  process.env.JWT_SECRET = 'test-only-signing-secret';
  const app = require('../api/server');
  const base = await listen(t, createServer(app));
  const payload = { acceptTerms:true, termsVersion:'2026-11-29', username: 'doctor-test', role: 'medecin', password: 'test-password', nom: 'Test', prenom: 'Doctor', email: 'doctor@example.invalid', profile: { nom: 'Cabinet test', specialty: 'rhumatologie' } };
  const post = (body, route = '/api/auth/register') => fetch(base + route, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body),
  });
  const home = await (await fetch(base)).text();
  assert.match(home, /id="guest-continue"/);
  assert.match(home, /class="container hidden" id="app-root"/);
  for (const [method, route] of [
    ['GET', '/api/employment/inbox'], ['POST', '/api/employment/admin/assign'], ['GET', '/api/care/dashboard'], ['POST', '/api/care/prescriptions'], ['GET', '/api/appointments/doctors'], ['PUT', '/api/appointments/schedule'], ['GET', '/api/team'], ['POST', '/api/team'], ['PATCH', '/api/team/invalid'], ['GET', '/api/ordonnances'], ['GET', '/api/pharmacies'], ['GET', '/api/laboratoires'],
    ['GET', '/api/public-trust/visits'], ['GET', '/api/public-trust/privacy'], ['GET', '/api/lab-services'], ['PUT', '/api/lab-services'], ['GET', '/api/provider-location'], ['PUT', '/api/provider-location'], ['GET', '/api/workspace-summary'], ['GET', '/api/auth/me'], ['GET', '/api/evidence/topics'],
    ['GET', '/api/evidence?topic=diabetes&mode=standard'],
    ['POST', '/api/ordonnances'], ['POST', '/api/confirmations/pharmacie'],
    ['POST', '/api/confirmations/labo'], ['POST', '/api/paiements/initier'],
    ['POST', '/api/assurances/verifier'], ['POST', '/api/notify/test'], ['GET', '/api/assurances/queue'],
  ]) {
    assert.equal((await fetch(base + route, { method })).status, 401, route);
  }
  assert.equal(calls, 0);

  const bad = await post({ ...payload, prenom: '' });
  assert.equal(bad.status, 400);
  assert.equal(calls, 0);

  const saved = await post(payload);
  assert.equal(saved.status, 201);
  const result = await saved.json();
  assert.equal(jwt.verify(result.token, process.env.JWT_SECRET).sub, user.id);
  assert.equal(user.profile_id, 'test-profile');
  assert.equal(user.terms_version, '2026-11-29');
  assert.ok(user.terms_accepted_at);
  assert.equal(lastProfile.cabinet, 'Cabinet test');
  assert.equal(lastProfile.specialty, 'rhumatologie');
  assert.equal(lastProfile.titre, 'Rhumatologie');
  assert.ok(user.password_hash.startsWith('$2'));
  assert.equal(result.user.password_hash, undefined);

  const headers = { Authorization: 'Bearer ' + result.token };
  const specialtyUrl = base + '/api/appointments/specialty';
  const updateSpecialty = (other, auth = headers) => fetch(specialtyUrl, {
    method: 'PUT', headers: { ...auth, 'Content-Type': 'application/json' },
    body: JSON.stringify({ specialty: 'autre', other, profile_id: 'another-doctor' }),
  });
  for (const invalid of ['', '   ', '<script>', 'Autre', 'A'.repeat(81)]) {
    assert.equal((await updateSpecialty(invalid)).status, 400);
  }
  const custom = { specialty: 'autre', other: 'Médecine du sommeil' };
  const updated = await updateSpecialty('  Médecine   du sommeil ');
  assert.equal(updated.status, 200);
  assert.deepEqual(await updated.json(), custom);
  assert.deepEqual(await (await fetch(specialtyUrl, { headers })).json(), custom);
  assert.equal(lastProfile.titre, custom.other);
  const profileUrl = base + '/api/appointments/professional-profile';
  const profile = await fetch(profileUrl, { headers });
  assert.equal(profile.status, 200);
  const details = await profile.json();
  assert.equal(details.cabinet, 'Cabinet test');
  const saveDetails = await fetch(profileUrl, {
    method: 'PUT', headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify({ ...details, inpe:'', rpps:'', adresse:'', assurance:'', cabinet:'Cabinet modifié' }),
  });
  assert.equal(saveDetails.status, 200);
  assert.equal(lastProfile.cabinet, 'Cabinet modifié');
  const schedule = await fetch(base + '/api/appointments/schedule?day=2026-11-27', { headers });
  assert.equal(schedule.status, 200);
  assert.equal((await schedule.json())[0].patient_name, 'Adil Test');
  const birthUrl = base + '/api/appointments/consultation/00000000-0000-4000-8000-000000000001/birth-date';
  assert.deepEqual(await (await fetch(birthUrl, { headers })).json(), { birthDate:null });
  shared = true;
  assert.deepEqual(await (await fetch(birthUrl, { headers })).json(), { birthDate:'2000-01-01' });
  assert.equal((await fetch(birthUrl.replace('001/', '002/'), { headers })).status, 404);
  const mismatched = await fetch(base + '/api/care/prescriptions', {
    method:'POST', headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify({ patientCode:'00000000-0000-4000-8000-000000000001',
      slotId:'00000000-0000-4000-8000-000000000002', medications:[{ nom:'Test' }], analyses:[] }),
  });
  assert.equal(mismatched.status, 409);
  for (const [method, route] of [
    ['GET', '/api/assurances/queue'], ['POST', '/api/assurances/verifier'],
    ['POST', '/api/ordonnances'], ['POST', '/api/confirmations/pharmacie'],
    ['POST', '/api/confirmations/labo'], ['POST', '/api/notify/test'],
  ]) {
    const retired = await fetch(base + route, { headers, method });
    assert.equal(retired.status, 410, route);
    assert.equal(retired.headers.get('cache-control'), 'no-store', route);
    assert.deepEqual(Object.keys(await retired.json()), ['error'], route);
  }
  const doctorMenu = await fetch(base + '/api/evidence/topics', { headers });
  assert.equal(doctorMenu.status, 200);
  assert.equal((await doctorMenu.json()).role, 'medecin');
  assert.equal((await fetch(base + '/api/admin/users', { headers })).status, 403);
  currentRole = 'patient';
  assert.equal((await fetch(base + '/api/evidence/topics', { headers })).status, 401);
  const sessionHeaders = role => ({
    Authorization: 'Bearer ' + jwt.sign({ sub: user.id, role }, process.env.JWT_SECRET),
  });
  const patientHeaders = sessionHeaders('patient');
  assert.equal((await fetch(birthUrl, { headers:patientHeaders })).status, 403);
  assert.equal((await fetch(profileUrl, { headers:patientHeaders })).status, 403);
  assert.equal((await updateSpecialty('Médecine du sport', patientHeaders)).status, 403);
  assert.equal(lastProfile.titre, custom.other);
  assert.equal((await fetch(base + '/api/team', { headers: patientHeaders })).status, 403);
  assert.equal((await fetch(base + '/api/appointments/schedule?day=2026-11-27', { headers: patientHeaders })).status, 403);
  assert.equal((await fetch(base + '/api/appointments/doctors', { headers })).status, 401);
  assert.equal((await fetch(base + '/api/care/prescriptions', { method: 'POST', headers: patientHeaders })).status, 403);
  assert.equal((await fetch(base + '/api/employment/inbox', { headers: patientHeaders })).status, 403);
  const overview = await fetch(base + '/api/workspace-summary?patient_id=other', { headers: patientHeaders });
  assert.equal(overview.status, 200);
  assert.equal(overview.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await overview.json(), {
    counts: { appointments: 3, insurance: 3, affiliations: 3, notifications: 3 }, partial: false,
  });
  for (const [table, column] of [
    ['appointment_slots', 'patient_id'], ['mutual_submissions', 'sender_id'],
    ['employment_verifications', 'patient_id'], ['care_notifications', 'recipient_id'],
  ]) {
    assert.equal(countQueries.get(table).get(column), 'eq.' + user.id);
  }
  const patientMenu = await fetch(base + '/api/evidence/topics', { headers: patientHeaders });
  assert.equal(patientMenu.status, 200);
  assert.ok((await patientMenu.json()).questions.some(question => question.id === 'patient-sleep'));
  assert.equal((await fetch(base + '/api/evidence?topic=diabetes&mode=standard', { headers: patientHeaders })).status, 400);
  const adminHeaders = sessionHeaders('super_admin');
  const edit = (headers, data) => fetch(base + '/api/admin/users/' + user.id, {
    method:'PUT', headers:{...headers, 'Content-Type':'application/json'}, body:JSON.stringify(data),
  });
  assert.equal((await edit(patientHeaders,{role:'patient'})).status,403);
  const removal = (headers, target = user.id) => fetch(base + '/api/admin/users/' + target, {
    method: 'DELETE', headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: 'test-account' }),
  });
  assert.equal((await removal(patientHeaders)).status, 403);
  assert.equal((await fetch(base + '/api/admin/users', { headers: adminHeaders })).status, 401);
  currentRole = 'super_admin';
  assert.equal((await edit(adminHeaders,{role:'patient',password_hash:'bad'})).status,400);
  assert.equal((await edit(adminHeaders,{role:'patient',nom:'Exemple',version:0})).status,200);
  assert.equal((await removal(adminHeaders)).status, 403);
  assert.equal((await removal(adminHeaders, 'd0213c0f-2ffa-4551-b114-8b0698121234')).status, 204);
  assert.equal((await fetch(base + '/api/admin/users', { headers: adminHeaders })).status, 200);
  accountActive = false;
  assert.equal((await fetch(base + '/api/admin/users', { headers: adminHeaders })).status, 401);
  assert.equal((await fetch(base + '/api/evidence/topics', { headers: adminHeaders })).status, 401);

  failLookup = true;
  const unavailable = await post({ ...payload, username: 'outage-test' });
  assert.equal(unavailable.status, 503);
  assert.match((await unavailable.json()).error, /continuer sans compte/i);

  failLookup = false;
  rejectAccount = true;
  assert.equal((await post({ ...payload, username: 'duplicate-test' })).status, 409);
  assert.equal(cleanup, 1);

  const dbCalls = calls;
  delete process.env.JWT_SECRET;
  assert.equal((await post({ ...payload, username: 'missing-secret-test' })).status, 503);
  assert.equal(calls, dbCalls);
});


test('registration requires explicit acceptance of the current conditions', () => {
  const { TERMS_VERSION, termsAcceptance } = require('../lib/terms');
  for (const body of [{}, { acceptTerms:true, termsVersion:'old' }, { acceptTerms:false, termsVersion:TERMS_VERSION }]) {
    let status;
    const res = { status(value) { status=value; return this; }, json() {} };
    termsAcceptance({body},res,() => assert.fail('Unexpected acceptance'));
    assert.equal(status,400);
  }
  const request = { body:{ acceptTerms:true, termsVersion:TERMS_VERSION } };
  let accepted = false;
  termsAcceptance(request,{},() => { accepted=true; });
  assert.equal(accepted,true);
  assert.equal(request.termsAcceptance.terms_version,TERMS_VERSION);
  assert.ok(request.termsAcceptance.terms_accepted_at);
});
