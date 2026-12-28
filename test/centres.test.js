const { test } = require("node:test");
const assert = require("node:assert/strict");
const { randomUUID } = require("node:crypto");
const { readFileSync } = require("node:fs");
const { PGlite } = require("@electric-sql/pglite");
const express = require("express");
const { once } = require("node:events");
const jwt = require("jsonwebtoken");
const { buildSync } = require("esbuild");
const { indexedDB } = require("fake-indexeddb");
const migration = readFileSync(
  "supabase/migrations/20261227220000_centre_workspace.sql",
  "utf8",
);
const visit = {
  diagnosis: "Exemple",
  exams: "Aucun",
  prescription: "Exemple",
  temperature: 37,
  weight: 70,
  oxygen: 98,
  pulse: 71,
  systolic: 120,
  diastolic: 70,
};
test("Centre · accès, corrections, caisse, stocks, lits, annuaire et suivi", async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  await db.exec(readFileSync("test/fixtures/centres.sql", "utf8") + migration);
  const accounts = (await db.query("select id, username, role from users")).rows;
  const ids = Object.fromEntries(accounts.map(u => [u.username, u.id]));
  const roles = Object.fromEntries(accounts.map(u => [u.username, u.role]));
  process.env.JWT_SECRET = randomUUID();
  require("../lib/supabase").supabase = {
    from: () => ({
      select() {
        return this;
      },
      eq(k, v) {
        if (k === "id") this.id = v;
        return this;
      },
      async maybeSingle() {
        return {
          data: {
            role: roles[Object.keys(ids).find((n) => ids[n] === this.id)],
            session_version: 0,
          },
        };
      },
    }),
    async rpc(_fn, { a, c, action, d }) {
      const result = await db.query(
        "select sc_workspace($1,$2,$3,$4) as result",
        [a, c, action, d],
      );
      return { data: result.rows[0].result };
    },
  };
  const app = express();
  app.use(express.json(), require("../lib/centres"));
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  t.after(() => server.close());
  async function call(user, route, data = {}, code = 200) {
    const token = jwt.sign(
      { sub: ids[user], role: roles[user] },
      process.env.JWT_SECRET,
    );
    const response = await fetch(
      "http://127.0.0.1:" + server.address().port + "/" + route,
      {
        headers: {
          "Content-Type": "application/json",
          Authorization: "Bearer " + token,
        },
        body: JSON.stringify(data),
        method: "POST",
      },
    );
    const result = await response.json();
    assert.equal(response.status, code, route + " " + JSON.stringify(result));
    return result;
  }
  const centre = (
    await call("admin", "create", { name: "A", city: "Rabat", currency: "MAD" })
  ).id;
  const other = (
    await call("admin", "create", { name: "B", city: "Fès", currency: "XOF" })
  ).id;
  const invite = await call("admin", "invite", {
    centre,
    username: "doctor",
    permission: "care",
  });
  await call("other", "accept", { token: invite.token }, 403);
  await call("doctor", "accept", { token: invite.token });
  await call("doctor", "accept", { token: invite.token }, 403);
  await call("doctor", "snapshot", { centre: other }, 403);
  await db.query("update users set care_authorized=false where id=$1",[ids.doctor]);
  await call("doctor", "snapshot", { centre }, 403);
  await db.query("update users set care_authorized=true where id=$1",[ids.doctor]);
  const manager = await call("admin", "invite", {
    centre: other,
    username: "other",
    permission: "manager",
  });
  await call("other", "accept", { token: manager.token });
  assert.equal(
    (await call("other", "snapshot", { centre: other })).permission,
    "manager",
  );
  await call("other", "snapshot", { centre }, 403);
  const change = (kind, body, extra = {}) => ({
    centre,
    op: randomUUID(),
    id: randomUUID(),
    kind,
    body,
    ...extra,
  });
  const patient = change("patient", {
    name: "A",
    number: "A1",
    phone: "0600000000",
  });
  await call("doctor", "sync", patient);
  await call("doctor", "sync", patient);
  await call("doctor", "sync", { ...patient, actorId: ids.admin }, 400);
  await call(
    "admin",
    "sync",
    change(
      "stay",
      { bed: randomUUID() },
      { centre: other, parent: patient.id },
    ),
    409,
  );
  const bed = change("bed", { name: "B1", service: "Service" });
  await call("admin", "sync", bed);
  const stay = change("stay", { bed: bed.id }, { parent: patient.id });
  await call("doctor", "sync", stay);
  await call(
    "doctor",
    "sync",
    { ...stay, op: randomUUID(), id: randomUUID() },
    409,
  );
  await call(
    "doctor",
    "sync",
    change("discharge", {}, { id: stay.id, version: 1 }),
  );
  const record = change("visit", visit, { parent: patient.id });
  await call("doctor", "sync", record);
  const correction = change(
    "correct",
    { ...visit, diagnosis: "Révisé" },
    { id: record.id, version: 1, reason: "Erreur de saisie" },
  );
  await call("doctor", "sync", correction);
  await call("doctor", "sync", { ...correction, op: randomUUID() }, 409);
  const receipt = change(
    "receipt",
    { label: "Visite", amount: 20000, method: "espèces" },
    { parent: record.id },
  );
  await call(
    "doctor",
    "sync",
    change(
      "invoice",
      { label: "Visite", amount: 20000 },
      { parent: record.id },
    ),
  );
  await call("doctor", "sync", receipt);
  await call("doctor", "sync", receipt);
  await call(
    "doctor",
    "sync",
    { ...receipt, op: randomUUID(), id: randomUUID() },
    409,
  );
  const product = change("stock", {
    name: "Produit",
    quantity: 2,
    threshold: 1,
  });
  await call("admin", "sync", product);
  const out = change(
    "out",
    { quantity: 2 },
    { id: product.id, version: 1, parent: record.id },
  );
  await call("doctor", "sync", out);
  await call("doctor", "sync", out);
  await call("doctor", "sync", { ...out, version: 2, op: randomUUID() }, 409);
  await call(
    "admin",
    "sync",
    change(
      "adjust",
      { quantity: 4 },
      { id: product.id, version: 2, reason: "Inventaire" },
    ),
  );
  await call(
    "doctor",
    "sync",
    change("report", {}, { id: product.id, reason: "Écart" }),
  );
  const s = await call("admin", "snapshot", { centre });
  assert.equal(s.records.filter((r) => r.kind === "receipt").length, 1);
  assert.equal(s.records.filter((r) => r.kind === "patient").length, 1);
  assert.equal(s.events.filter((e) => e.kind === "out").length, 1);
  assert.equal(s.records.find((r) => r.id === product.id).body.quantity, 4);
  const event = s.events.find((e) => e.kind === "correct");
  assert.equal(event.before_value.diagnosis, "Exemple");
  assert.equal(event.after_value.diagnosis, "Révisé");
  assert.equal(event.actor, ids.doctor);
  assert.ok(event.at);
  assert.equal(event.reason, "Erreur de saisie");
  assert.ok(s.events.some((e) => e.kind === "conflict"));
  assert.ok(s.events.some((e) => e.kind === "report"));
  assert.equal(
    (await call("admin", "snapshot", { centre: other })).records.length,
    0,
  );
  await assert.rejects(db.exec("delete from sc_events"), /immutable/);
  await assert.rejects(
    db.exec("set role authenticated;select * from sc_records"),
    /permission denied/,
  );
  await db.exec("reset role");
  for (const actor of ["admin", "doctor"]) {
    const id = actor === "admin" ? centre : ids.doctor;
    await call(actor, "submit", {
      centre,
      name: actor === "admin" ? "Centre" : "Test",
      specialty: actor === "admin" ? "Centre" : "Médecine",
      document: Buffer.from("%PDF-1.4").toString("base64"),
    });
    const { hash } = await call("admin", "document", { centre, id });
    await call("admin", "review", { centre, id, state: "approved", hash });
  }
  assert.equal((await call("patient", "list")).directory.length, 2);
  await call("patient", "request", {
    centre,
    doctor: ids.doctor,
    phone: "0600000000",
    reason: "Suivi",
  });
  const request = (await call("doctor", "snapshot", { centre })).records.find(
    (r) => r.kind === "tele",
  );
  await call(
    "doctor",
    "sync",
    change(
      "schedule",
      { slot: "2099-01-01T12:00:00Z", channel: "téléphone" },
      { id: request.id, version: 1 },
    ),
  );
  const remote = change(
    "visit",
    { ...visit, tele: request.id },
    { parent: patient.id },
  );
  const unrelated=change("patient",{name:"B",number:"B2",phone:"0600000001"});
  await call("doctor","sync",unrelated);
  await call("doctor","sync",{...remote,op:randomUUID(),id:randomUUID(),parent:unrelated.id},409);
  await call("doctor", "sync", remote);
  const link = await call("doctor", "issue", { centre, id: remote.id });
  await call("patient", "follow", { token: link.token + "X" }, 403);
  assert.ok(Date.parse(link.expires) > Date.now() + 150 * 86400000);
  await call("guest", "follow", { token: link.token }, 403);
  const result = await call("patient", "follow", { token: link.token });
  assert.equal(result.report.diagnosis, visit.diagnosis);
  await call("doctor", "revoke", { centre, id: jwt.decode(link.token).id });
  await call("patient", "follow", { token: link.token }, 403);
  await call("admin", "remove", { centre, id: ids.doctor });
  await call("doctor", "snapshot", { centre }, 403);
});
test("Hors ligne · coffre chiffré, interruption et reprise sans double écriture", async () => {
  global.indexedDB = indexedDB;
  const js = buildSync({
    entryPoints: ["centres/offline.ts"],
    bundle: true,
    format: "cjs",
    write: false,
  }).outputFiles[0].text;
  const mod = { exports: {} };
  new Function("module", "exports", js)(mod, mod.exports);
  const { replay, unlock, Failure, project } = mod.exports;
  const initial = { actor: randomUUID(), centre: randomUUID(), records: [] };
  const id = initial.actor + ":" + initial.centre;
  const secret = "essai hors réseau";
  await assert.rejects(unlock(id, secret), /Première connexion/);
  let v = await unlock(id, secret, initial);
  const first = {
    kind: "patient",
    op: randomUUID(),
    id: randomUUID(),
    body: { name: "Patient fictif" },
  };
  v.state.queue.push(first, {
    kind: "visit",
    op: randomUUID(),
    id: randomUUID(),
    parent: first.id,
    body: visit,
  });
  await v.save();
  assert.equal(project(v.state).length, 2);
  await assert.rejects(unlock(id, "mauvaise phrase"));
  const committed = new Set();
  await assert.rejects(
    replay(
      v,
      async (item) => {
        committed.add(item.op);
        throw Error("Réseau");
      },
      async () => initial,
    ),
  );
  v = await unlock(id, secret);
  assert.equal(v.state.queue.length, 2);
  await replay(
    v,
    async (item) => {
      if (item.kind === "visit") throw new Failure(409, "Conflit");
      committed.add(item.op);
    },
    async () => initial,
  );
  assert.equal(committed.size, 1);
  assert.equal(v.state.queue.length, 1);
  assert.equal(v.state.queue[0].error, "Conflit");
});
