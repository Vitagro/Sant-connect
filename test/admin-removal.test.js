const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { PGlite } = require('@electric-sql/pglite');

test('Account removal preserves the clinical history and permanently revokes access', async t => {
  const db = new PGlite();
  t.after(() => db.close());
  const read = path => readFileSync('supabase/' + path, 'utf8');
  const schema = read('schema.sql').replaceAll('uuid_generate_v4()', 'gen_random_uuid()');
  const tables = ['users', 'pharmacies', 'laboratoires', 'assurances', 'medecins', 'audit_logs'];
  await db.exec('create role anon; create role authenticated; create role service_role;');
  for (const name of tables) {
    const start = schema.indexOf('CREATE TABLE IF NOT EXISTS ' + name + ' (');
    await db.exec(schema.slice(start, schema.indexOf(');', start) + 2));
  }
  const migration = name => read('migrations/' + name + '.sql');
  await db.exec(migration('20261127234140_doctor_team_accounts'));
  await db.exec(migration('20261128001329_connected_prescription_flow').split('create table')[0]);
  await db.exec(migration('20261129073000_provider_locations').split('create function')[0]);
  await db.exec(migration('20261129081500_provider_search_areas').split('create function')[0]);
  await db.exec('alter table users add column employer_id uuid;');
  await db.exec(migration('20261227220000_centre_workspace'));
  await db.exec(migration('20261228232000_admin_account_removal'));
  await db.exec(migration('20261227140201_professional_subscriptions'));
  await db.exec('create table appointment_slots(doctor_id uuid,patient_id uuid,status text,ends_at timestamptz); create table care_requests(provider_id uuid,status text);');
  await db.exec(migration('20261229002000_admin_account_edit'));
  const { rows } = await db.query(`insert into users(username,password_hash,role,nom,telephone,email,care_authorized)
    values ('admin','demo','super_admin','A','000','a@example.invalid',true),
    ('doctor','demo','medecin','B','000','b@example.invalid',true),
    ('patient','demo','patient','C','000','c@example.invalid',false) returning id,username`);
  const ids = Object.fromEntries(rows.map(row => [row.username, row.id]));
  const edit = async (actor, target, data) => {
    const result = await db.query('select admin_edit_account($1,$2,$3) as status', [ids[actor], ids[target], data]);
    return result.rows[0].status;
  };
  assert.equal(await edit('patient','admin',{nom:'Test'}),'forbidden');
  assert.equal(await edit('admin','admin',{role:'patient'}),'forbidden');
  assert.equal(await edit('admin','patient',{role:'super_admin'}),'forbidden');
  assert.equal(await edit('admin','patient',{username:'admin'}),'duplicate');
  assert.equal(await edit('admin','patient',{role:'assistant'}),'owner');
  assert.equal(await edit('admin','patient',{role:'assistant',team_owner_id:ids.doctor}),'saved');
  assert.equal(await edit('admin','patient',{version:0,role:'labo'}),'stale');
  assert.equal(await edit('admin','patient',{version:1,role:'labo',establishment:'Labo Test'}),'saved');
  const profile = await db.query('select u.role,u.team_owner_id,u.session_version,u.care_authorized,l.nom from users u join laboratoires l on l.id=u.profile_id where u.id=$1',[ids.patient]);
  assert.deepEqual(profile.rows[0],{role:'labo',team_owner_id:null,session_version:2,care_authorized:false,nom:'Labo Test'});
  assert.equal(await edit('admin','patient',{role:'patient'}),'saved');
  assert.equal(await edit('admin','patient',{nom:'Nouveau',telephone:'0600000000'}),'saved');
  const remove = async (actor, target, username = target) => {
    const result = await db.query('select admin_remove_account($1,$2,$3) as status', [ids[actor], ids[target], username]);
    return result.rows[0].status;
  };
  assert.equal(await remove('patient', 'doctor'), 'forbidden');
  assert.equal(await remove('admin', 'admin'), 'forbidden');
  assert.equal(await remove('admin', 'doctor', 'wrong'), 'mismatch');
  await db.query("insert into users(username,password_hash,role,team_owner_id) values('staff','demo','assistant',$1)", [ids.doctor]);
  assert.equal(await remove('admin', 'doctor'), 'team');
  const site = await db.query("insert into sc_centres(name,city,currency,created_by) values('Test','Rabat','MAD',$1) returning id", [ids.admin]);
  const centre = site.rows[0].id;
  await db.query("insert into sc_members values($1,$2,'care',true)", [centre, ids.patient]);
  await db.query("insert into sc_records(centre,id,kind,actor,patient_user,body) values($1,gen_random_uuid(),'visit',$2,$3,'{}')", [centre, ids.doctor, ids.patient]);
  await db.query("insert into sc_grants values($1,gen_random_uuid(),'follow',$2,null,now()+interval '1 month',false,null)", [centre, ids.patient]);
  assert.equal(await remove('admin', 'patient'), 'removed');
  assert.equal(await remove('admin', 'patient'), 'missing');
  const result = await db.query(`select is_active,email,telephone,nom,session_version,
    (select count(*)::int from sc_records where patient_user=$1) as history,
    (select count(*)::int from audit_logs where record_id=$1::text) as audits,
    (select revoked from sc_grants where subject=$1) as revoked,
    (select active from sc_members where actor=$1) as member from users where id=$1`, [ids.patient]);
  assert.deepEqual(result.rows[0], {is_active:false,email:null,telephone:null,nom:null,session_version:5,history:1,audits:5,revoked:true,member:false});
  await assert.rejects(db.query('update users set is_active=true where id=$1', [ids.patient]), /deleted_account_inactive/);
  await assert.rejects(db.exec("set role authenticated; select admin_remove_account(null,null,null)"), /permission denied/);
});
