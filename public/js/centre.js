"use strict";
(() => {
  // centres/offline.ts
  var encode = new TextEncoder();
  var random = (length) => crypto.getRandomValues(new Uint8Array(length));
  async function derive(password, salt) {
    const material = await crypto.subtle.importKey(
      "raw",
      encode.encode(password),
      "PBKDF2",
      false,
      ["deriveKey"]
    );
    return crypto.subtle.deriveKey(
      { name: "PBKDF2", salt, iterations: 6e5, hash: "SHA-256" },
      material,
      { name: "AES-GCM", length: 256 },
      false,
      ["encrypt", "decrypt"]
    );
  }
  function storage(id, value) {
    return new Promise((resolve, reject) => {
      const open = indexedDB.open("santeconnect-centres", 1);
      open.onupgradeneeded = () => open.result.createObjectStore("vaults");
      open.onerror = () => reject(open.error);
      open.onsuccess = () => {
        const db = open.result;
        const tx = db.transaction("vaults", value ? "readwrite" : "readonly");
        const table = tx.objectStore("vaults");
        const request = value ? table.put(value, id) : table.get(id);
        tx.oncomplete = () => {
          db.close();
          resolve(value ? void 0 : request.result);
        };
        tx.onabort = () => {
          db.close();
          reject(tx.error);
        };
      };
    });
  }
  async function unlock(id, password, initial) {
    if (password.length < 12) throw Error("Utilisez au moins 12 caract\xE8res.");
    const existing = await storage(id);
    const salt = existing ? new Uint8Array(existing.salt) : random(16);
    const key = await derive(password, salt);
    const params = (iv) => ({
      name: "AES-GCM",
      iv,
      additionalData: encode.encode(id)
    });
    let state;
    if (existing) {
      const bytes = await crypto.subtle.decrypt(
        params(new Uint8Array(existing.iv)),
        key,
        existing.bytes
      );
      state = JSON.parse(new TextDecoder().decode(bytes));
    } else {
      if (!initial) throw Error("Premi\xE8re connexion requise sur cet appareil.");
      state = { snapshot: initial, queue: [], updated: Date.now() };
    }
    if (id !== state.snapshot.actor + ":" + state.snapshot.centre)
      throw Error("Compte incorrect.");
    async function save() {
      const iv = random(12);
      const bytes = await crypto.subtle.encrypt(
        params(iv),
        key,
        encode.encode(JSON.stringify(state))
      );
      await storage(id, { salt, iv, bytes });
    }
    if (!existing) await save();
    return { state, save };
  }
  function project(state) {
    const rows2 = structuredClone(state.snapshot.records);
    for (const item of state.queue) {
      if (item.error || item.kind === "report") continue;
      const existing = rows2.find((r) => r.id === item.id);
      if (existing) {
        if (existing.version !== item.version) continue;
        existing.version++;
        if (item.kind === "out")
          existing.body.quantity = Number(existing.body.quantity) - Number(item.body.quantity);
        else Object.assign(existing.body, item.body);
        if (item.kind === "discharge") existing.body.status = "closed";
        if (item.kind === "schedule") existing.body.status = "accepted";
      } else if (!item.version) {
        rows2.unshift({
          id: item.id,
          kind: item.kind,
          parent: item.parent,
          actor: state.snapshot.actor,
          body: item.kind === "stay" ? { ...item.body, status: "active" } : item.body,
          version: 1,
          created_at: (/* @__PURE__ */ new Date()).toISOString()
        });
      }
    }
    return rows2;
  }
  var Failure = class extends Error {
    constructor(status, message2) {
      super(message2);
      this.status = status;
    }
  };
  async function replay(vault2, send, refresh) {
    const { state, save } = vault2;
    for (const item of state.queue) {
      if (item.error) continue;
      if (state.queue.some(
        (other) => other.error && (other.id === item.parent || other.id === item.id)
      )) {
        item.error = "D\xE9pendance en conflit. V\xE9rifiez le dossier avant de ressaisir.";
        await save();
        continue;
      }
      try {
        await send(item);
      } catch (error) {
        if (!(error instanceof Failure) || ![400, 409].includes(error.status))
          throw error;
        item.error = error.message;
        await save();
      }
    }
    const next = await refresh();
    if (next.actor !== state.snapshot.actor || next.centre !== state.snapshot.centre)
      throw Error("Session diff\xE9rente.");
    const previous = { ...state };
    state.snapshot = next;
    state.queue = state.queue.filter((item) => item.error);
    state.updated = Date.now();
    try {
      await save();
    } catch (error) {
      Object.assign(state, previous);
      throw error;
    }
  }

  // centres/client.ts
  var el = (id) => document.getElementById(id);
  var entry = el("entry");
  var view = el("view");
  var message = el("status");
  var tabs = el("tabs");
  var session = localStorage.getItem("sc_token");
  async function sessionHash() {
    const digest = await crypto.subtle.digest(
      "SHA-256",
      new TextEncoder().encode(session || "")
    );
    return btoa(String.fromCharCode(...new Uint8Array(digest)));
  }
  var urlToken = location.hash.slice(1) || sessionStorage.getItem("sc-centre-link") || "";
  var link = new URLSearchParams(urlToken);
  var purpose = link.has("follow") ? "follow" : link.has("accept") ? "accept" : "";
  var token = link.get(purpose);
  if (token) {
    history.replaceState(null, "", "/centre.html");
    if (!session) sessionStorage.setItem("sc-centre-link", urlToken);
    else sessionStorage.removeItem("sc-centre-link");
  }
  var account;
  var vault;
  var active = "Patients";
  var busy = false;
  var online = false;
  var release;
  var selected = "";
  var search = "";
  function node(tag, text = "", parent) {
    const e = document.createElement(tag);
    e.textContent = text;
    parent?.append(e);
    return e;
  }
  function notice(text) {
    message.textContent = text;
  }
  function button(parent, label, action) {
    const b = node("button", label, parent);
    b.type = "button";
    b.onclick = action;
    return b;
  }
  function field(form2, key, label, type = "text", value = "") {
    const wrapper = node("label", label, form2);
    const input = type === "textarea" ? node("textarea", "", wrapper) : node("input", "", wrapper);
    if (input instanceof HTMLInputElement) input.type = type;
    input.name = key;
    input.required = true;
    input.value = value;
    if (type === "number" && input instanceof HTMLInputElement)
      input.step = "any";
    return input;
  }
  function select(form2, key, label, choices) {
    const input = node("select", "", node("label", label, form2));
    input.name = key;
    input.required = true;
    input.add(new Option("Choisir\u2026", ""));
    for (const [value, name] of choices) input.add(new Option(name, value));
    return input;
  }
  function form(parent, label, submit) {
    const f = node("form", "", parent);
    const action = node("button", label, f);
    action.type = "submit";
    f.onsubmit = (e) => {
      e.preventDefault();
      const data = new FormData(f);
      void task(async () => {
        await submit(data);
        f.reset();
      });
    };
    return f;
  }
  function section(parent, title) {
    const d = node("details", "", parent);
    node("summary", title, d);
    return d;
  }
  async function api(endpoint, payload = {}) {
    if (!navigator.onLine) throw Error("Hors ligne");
    if (!session || localStorage.getItem("sc_token") !== session)
      throw new Failure(401, "Reconnectez-vous.");
    const result = await fetch("/api/centres/" + endpoint, {
      method: "POST",
      headers: {
        Authorization: "Bearer " + session,
        "Content-Type": "application/json"
      },
      body: JSON.stringify(payload),
      cache: "no-store",
      signal: AbortSignal.timeout(12e3)
    });
    const data = await result.json();
    if (!result.ok)
      throw new Failure(result.status, data.error || "Service indisponible.");
    return data;
  }
  async function task(action) {
    if (busy) return;
    busy = true;
    notice("");
    document.querySelectorAll("button").forEach((b) => b.disabled = true);
    try {
      await action();
    } catch (e) {
      if (e instanceof Failure && e.status === 401) {
        location.replace("/");
        return;
      }
      notice(
        e instanceof Failure ? e.message : e instanceof DOMException ? "Coffre inaccessible ou phrase incorrecte." : e instanceof Error ? e.message : "Op\xE9ration interrompue."
      );
    } finally {
      busy = false;
      document.querySelectorAll("button").forEach((b) => b.disabled = false);
      update();
    }
  }
  function update() {
    const pending = vault?.state.queue.filter((o) => !o.error).length || 0;
    const errors = vault?.state.queue.filter((o) => o.error).length || 0;
    el("network").textContent = (online ? "En ligne" : "Hors ligne") + (vault ? " \xB7 " + (pending ? pending + " en attente" : online ? "Synchronis\xE9" : "Copie locale") + (errors ? " \xB7 " + errors + " conflit(s)" : "") : "");
  }
  function lock() {
    release?.();
    location.replace("/centre.html");
  }
  function site() {
    return vault.state.snapshot.centre;
  }
  function snapshot() {
    return api("snapshot", { centre: site() });
  }
  async function sync() {
    try {
      await replay(
        vault,
        async (change) => {
          await api("sync", { centre: site(), ...change });
        },
        snapshot
      );
      online = true;
    } catch (e) {
      if (e instanceof Failure && (e.status === 401 || e.status === 403)) {
        lock();
        return;
      }
      online = false;
      notice(
        "Connexion interrompue. Les op\xE9rations restent dans le coffre local."
      );
    }
    render();
  }
  async function queue(kind, body, parent, row, reason) {
    const change = {
      kind,
      body,
      parent,
      version: kind === "report" ? void 0 : row?.version,
      id: row?.id || crypto.randomUUID(),
      op: crypto.randomUUID(),
      reason
    };
    vault.state.queue.push(change);
    try {
      await vault.save();
    } catch (e) {
      vault.state.queue.pop();
      throw e;
    }
    if (online && navigator.onLine) await sync();
    else render();
  }
  function showLink(data, kind) {
    const box = node("article", "", view);
    node("p", "Lien personnel \xB7 expire le " + date(data.expires), box);
    const input = node("input", "", box);
    input.readOnly = true;
    input.value = location.origin + "/centre.html#" + kind + "=" + data.token;
    button(
      box,
      "Copier le lien",
      () => void navigator.clipboard.writeText(input.value).then(() => notice("Lien copi\xE9."))
    );
  }
  var date = (s) => new Date(s).toLocaleString("fr-FR");
  var str = (v, name) => String(v.get(name) || "").trim();
  async function start() {
    entry.replaceChildren();
    if (!session) {
      node("p", "Premi\xE8re connexion requise sur cet appareil.", entry);
      const a = node("a", "Se connecter \xE0 Sant\xE9Connect", entry);
      a.href = "/";
      return;
    }
    try {
      account = await api("list");
      online = true;
    } catch (e) {
      if (e instanceof Failure && e.status === 401) {
        if (token) sessionStorage.setItem("sc-centre-link", urlToken);
        node("a", "Renouveler la session", entry).href = "/";
        return;
      }
      if (e instanceof Failure && e.status === 403) throw e;
      const saved = localStorage.getItem("sc-centre-index");
      if (!saved) {
        notice("Premi\xE8re connexion requise sur cet appareil.");
        return;
      }
      account = JSON.parse(saved);
      online = false;
      if (token) {
        notice("Une connexion est n\xE9cessaire pour ouvrir ce lien.");
        return;
      }
      if (account.sessionHash !== await sessionHash())
        throw Error("Premi\xE8re connexion requise pour ce compte.");
    }
    if (token && online) {
      if (purpose === "follow") {
        const report2 = await api("follow", { token });
        node("h2", report2.centre, entry);
        clinicalReport(entry, report2.report);
        node("p", "Accessible jusqu\u2019au " + date(report2.expires), entry);
        return;
      }
      await api("accept", { token });
      account = await api("list");
      notice("Invitation accept\xE9e.");
    }
    if (account.role === "super_admin" && online) {
      const f = form(section(entry, "Cr\xE9er un centre"), "Cr\xE9er", async (v) => {
        await api("create", {
          name: str(v, "name"),
          city: str(v, "city"),
          currency: str(v, "currency")
        });
        await start();
      });
      field(f, "name", "Nom du centre");
      field(f, "city", "Ville");
      select(
        f,
        "currency",
        "Devise",
        [
          "MAD",
          "EUR",
          "USD",
          "XOF",
          "XAF",
          "GBP",
          "DZD",
          "TND",
          "CAD",
          "CHF",
          "GNF",
          "CDF"
        ].map((c) => [c, c])
      );
    }
    if (account.centres.length) {
      if (online)
        localStorage.setItem(
          "sc-centre-index",
          JSON.stringify({
            actor: account.actor,
            role: account.role,
            centres: account.centres,
            directory: [],
            requests: [],
            sessionHash: await sessionHash()
          })
        );
      node(
        "p",
        "Sur cet appareil, choisissez une phrase secr\xE8te de 12 caract\xE8res minimum. Utilisez-la ensuite pour ouvrir le coffre du centre, m\xEAme hors ligne.",
        entry
      );
      const f = form(entry, "Ouvrir le centre", async (v) => {
        const centre = str(v, "centre"), id = account.actor + ":" + centre;
        if (!navigator.locks) throw Error("Un navigateur r\xE9cent est requis.");
        const locked = await new Promise((resolve) => {
          void navigator.locks.request(
            "sc-centre:" + id,
            { ifAvailable: true },
            (lock2) => {
              resolve(Boolean(lock2));
              if (lock2)
                return new Promise((done) => {
                  release = done;
                });
            }
          );
        });
        if (!locked)
          throw Error("Ce centre est d\xE9j\xE0 ouvert dans un autre onglet.");
        try {
          const initial = online ? await api("snapshot", { centre }) : void 0;
          vault = await unlock(id, str(v, "secret"), initial);
        } catch (e) {
          release?.();
          throw e;
        }
        entry.replaceChildren();
        el("workspace").hidden = false;
        el("lock").hidden = false;
        el("identity").textContent = account.centres.find((c) => c.id === centre)?.name + " \xB7 " + (vault.state.snapshot.permission === "manager" ? "Gestionnaire" : "Soignant");
        if (online) await sync();
        else render();
      });
      select(
        f,
        "centre",
        "Centre",
        account.centres.map((c) => [c.id, c.name + " \xB7 " + c.city])
      );
      field(f, "secret", "Phrase secr\xE8te", "password").minLength = 12;
    } else if (account.role !== "patient")
      node(
        "p",
        "Rejoignez un centre avec le lien envoy\xE9 par son gestionnaire.",
        entry
      );
    if (online) directory();
  }
  function directory() {
    node("h2", "Annuaire v\xE9rifi\xE9", entry);
    const query = node("input", "", entry);
    query.placeholder = "Nom, ville ou sp\xE9cialit\xE9";
    query.setAttribute("aria-label", query.placeholder);
    const list = node("div", "", entry);
    const redraw = () => {
      list.replaceChildren();
      for (const c of account.directory.filter(
        (c2) => [c2.name, c2.city, c2.doctor, c2.specialty].join(" ").toLowerCase().includes(query.value.toLowerCase())
      )) {
        const card = node("article", "", list);
        node("strong", c.name + " \xB7 " + c.city, card);
        if (c.subject === c.centre) continue;
        node("p", c.doctor + " \xB7 " + c.specialty, card);
        if (account.role === "patient") {
          const f = form(
            section(card, "Demander une t\xE9l\xE9consultation"),
            "Envoyer",
            async (v) => {
              await api("request", {
                centre: c.centre,
                doctor: c.subject,
                reason: str(v, "reason"),
                phone: str(v, "phone")
              });
              await start();
              notice("Demande envoy\xE9e.");
            }
          );
          field(f, "phone", "T\xE9l\xE9phone avec indicatif", "tel");
          field(f, "reason", "Motif");
        }
      }
      if (!list.childElementCount) node("p", "Aucun r\xE9sultat.", list);
    };
    redraw();
    query.oninput = redraw;
    for (const r of account.requests)
      node(
        "article",
        r.name + " \xB7 " + (r.body.status === "requested" ? "En attente" : r.body.status === "closed" ? "Termin\xE9e" : date(String(r.body.slot)) + " \xB7 " + r.body.channel),
        entry
      );
  }
  var labels = {
    temperature: "Temp\xE9rature \xB0C",
    pulse: "Pouls / min",
    systolic: "Systolique mmHg",
    diastolic: "Diastolique mmHg",
    oxygen: "SpO\u2082 %",
    weight: "Poids kg",
    diagnosis: "Diagnostic",
    exams: "Examens",
    prescription: "Ordonnance"
  };
  function clinicalReport(parent, body) {
    for (const key in labels) node("p", labels[key] + " \xB7 " + body[key], parent);
  }
  function visitForm(parent, patient, old) {
    const f = form(
      parent,
      old ? "Enregistrer la correction" : "Cl\xF4turer la consultation",
      async (v) => {
        const body = {};
        for (const key in labels)
          body[key] = ["diagnosis", "exams", "prescription"].includes(key) ? str(v, key) : Number(v.get(key));
        if (str(v, "tele")) body.tele = str(v, "tele");
        await queue(
          old ? "correct" : "visit",
          body,
          old ? void 0 : patient.id,
          old,
          old ? str(v, "reason") : void 0
        );
      }
    );
    for (const key in labels)
      field(
        f,
        key,
        labels[key],
        ["diagnosis", "exams", "prescription"].includes(key) ? "textarea" : "number",
        String(old?.body[key] ?? "")
      );
    if (old) field(f, "reason", "Motif de correction");
    else if (online) {
      const requests = rows("tele").filter(
        (t) => t.body.status === "accepted" && t.body.phone === patient.body.phone
      );
      if (requests.length)
        select(
          f,
          "tele",
          "T\xE9l\xE9consultation li\xE9e",
          requests.map((t) => [
            t.id,
            t.body.phone + " \xB7 " + date(String(t.body.slot))
          ])
        ).required = false;
    }
  }
  function rows(kind) {
    return project(vault.state).filter((r) => r.kind === kind);
  }
  function patients() {
    const f = form(
      section(view, "Cr\xE9er un patient"),
      "Enregistrer",
      async (v) => {
        await queue("patient", {
          name: str(v, "name"),
          number: str(v, "number"),
          phone: str(v, "phone")
        });
      }
    );
    field(f, "name", "Nom complet");
    field(f, "number", "Num\xE9ro de dossier");
    field(f, "phone", "T\xE9l\xE9phone", "tel");
    const query = node("input", "", view);
    query.placeholder = "Nom, t\xE9l\xE9phone ou num\xE9ro de dossier";
    query.setAttribute("aria-label", query.placeholder);
    query.value = search;
    const list = node("div", "", view);
    const draw = () => {
      list.replaceChildren();
      for (const patient of rows("patient").filter(
        (p) => Object.values(p.body).join(" ").toLowerCase().includes(search.toLowerCase())
      )) {
        const card = section(
          list,
          [patient.body.name, patient.body.number, patient.body.phone].join(
            " \xB7 "
          )
        );
        card.open = selected === patient.id;
        card.ontoggle = () => {
          if (card.open) selected = patient.id;
        };
        const s = vault.state.snapshot;
        if (s.role === "medecin")
          visitForm(section(card, "Nouvelle consultation"), patient);
        for (const v of rows("visit").filter((v2) => v2.parent === patient.id)) {
          const visit = section(
            card,
            date(v.created_at) + " \xB7 Consultation cl\xF4tur\xE9e \xB7 v" + v.version
          );
          if (s.role === "pharmacie") node("p", String(v.body.prescription), visit);
          else if (!["assistant", "labo"].includes(s.role)) clinicalReport(visit, v.body);
          if (s.role === "medecin" && s.actor === v.actor) {
            visitForm(section(visit, "Corriger avec historique"), patient, v);
            if (online && v.body.tele)
              button(
                visit,
                "Cr\xE9er un lien de suivi",
                () => void task(
                  async () => showLink(
                    await api("issue", { centre: site(), id: v.id }),
                    "follow"
                  )
                )
              );
          }
        }
      }
    };
    query.oninput = () => {
      search = query.value;
      draw();
    };
    draw();
  }
  function bedView() {
    const beds = rows("bed"), stays = rows("stay");
    if (vault.state.snapshot.permission === "manager") {
      const f = form(
        section(view, "Ajouter un lit"),
        "Cr\xE9er",
        async (v) => queue("bed", { service: str(v, "service"), name: str(v, "name") })
      );
      field(f, "service", "Service");
      field(f, "name", "Num\xE9ro de lit");
    }
    for (const b of beds) {
      const card = node(
        "article",
        b.body.service + " \xB7 Lit " + b.body.name,
        view
      );
      const stay = stays.find(
        (s) => s.body.bed === b.id && s.body.status === "active"
      );
      if (stay) {
        node(
          "p",
          "Occup\xE9 \xB7 " + patientName(stay.parent) + " \xB7 Depuis le " + date(stay.created_at),
          card
        );
        button(
          card,
          "Enregistrer la sortie",
          () => void task(() => queue("discharge", {}, void 0, stay))
        );
      } else {
        const f = form(
          card,
          "Admettre",
          (v) => queue("stay", { bed: b.id }, str(v, "patient"))
        );
        select(
          f,
          "patient",
          "Patient",
          rows("patient").map((p) => [p.id, String(p.body.name)])
        );
      }
      for (const old of stays.filter(
        (s) => s.body.bed === b.id && s.body.status === "closed"
      ))
        node(
          "p",
          patientName(old.parent) + " \xB7 " + date(old.created_at) + " \u2192 " + date(String(old.body.discharged)),
          card
        );
    }
  }
  function patientName(id) {
    return String(
      rows("patient").find((p) => p.id === id)?.body.name || "Dossier indisponible"
    );
  }
  function visits() {
    return rows("visit").map((v) => [
      v.id,
      patientName(v.parent) + " \xB7 " + date(v.created_at)
    ]);
  }
  function stock() {
    const s = vault.state.snapshot;
    if (s.permission === "manager" || s.role === "pharmacie") {
      const f = form(
        section(view, "Ajouter un produit"),
        "Enregistrer",
        (v) => queue("stock", {
          name: str(v, "name"),
          quantity: Number(v.get("quantity")),
          threshold: Number(v.get("threshold"))
        })
      );
      field(f, "name", "Produit");
      field(f, "quantity", "Quantit\xE9", "number");
      field(f, "threshold", "Seuil d\u2019alerte", "number");
    }
    for (const item of rows("stock")) {
      const b = item.body;
      const card = section(
        view,
        b.name + " \xB7 " + b.quantity + " unit\xE9s" + (Number(b.quantity) <= Number(b.threshold) ? " \xB7 " + (b.quantity === 0 ? "Rupture" : "Stock bas") : "")
      );
      const f = form(
        card,
        "Sortie de stock",
        (v) => queue(
          "out",
          { quantity: Number(v.get("quantity")) },
          str(v, "visit"),
          item
        )
      );
      select(f, "visit", "Visite", visits());
      field(f, "quantity", "Quantit\xE9", "number");
      if (s.permission === "manager" || s.role === "pharmacie") {
        const a = form(
          card,
          "Ajuster",
          (v) => queue(
            "adjust",
            { quantity: Number(v.get("quantity")) },
            void 0,
            item,
            str(v, "reason")
          )
        );
        field(a, "quantity", "Quantit\xE9 constat\xE9e", "number");
        field(a, "reason", "Motif de l\u2019\xE9cart");
      }
      const report2 = form(
        card,
        "Signaler au gestionnaire",
        (v) => queue("report", {}, void 0, item, str(v, "reason"))
      );
      field(report2, "reason", "\xC9cart constat\xE9 pour " + b.name);
    }
  }
  function money(amount) {
    const currency = vault.state.snapshot.currency;
    const format = new Intl.NumberFormat("fr-FR", {
      style: "currency",
      currency
    });
    return format.format(
      amount / 10 ** format.resolvedOptions().maximumFractionDigits
    );
  }
  function cash() {
    const s = vault.state.snapshot;
    const digits = new Intl.NumberFormat("fr-FR", {
      style: "currency",
      currency: s.currency
    }).resolvedOptions().maximumFractionDigits;
    for (const kind of ["receipt", "invoice"]) {
      const payment = kind === "receipt";
      const f = form(
        section(view, payment ? "Nouvel encaissement" : "Nouvelle facture"),
        payment ? "Enregistrer le r\xE8glement" : "\xC9mettre la facture",
        async (v) => {
          const total = Number(v.get("amount")) * 10 ** digits;
          if (Math.abs(total - Math.round(total)) > 1e-5 || total < 1)
            throw Error("Montant incorrect.");
          const body = {
            amount: Math.round(total),
            label: str(v, "label")
          };
          if (payment) body.method = str(v, "method");
          await queue(kind, body, str(v, "visit"));
        }
      );
      select(f, "visit", "Visite", visits());
      field(f, "label", "Prestation");
      field(f, "amount", "Montant en " + s.currency, "number");
      if (payment)
        select(
          f,
          "method",
          "Mode de r\xE8glement",
          ["esp\xE8ces", "carte", "ch\xE8que", "virement"].map((v) => [v, v])
        );
    }
    const receipts = rows("receipt");
    for (const item of [...rows("invoice"), ...receipts]) {
      const card = node("article", "", view);
      const r = item.body;
      const patient = patientName(
        rows("visit").find((v) => v.id === item.parent)?.parent
      );
      const invoice = item.kind === "invoice";
      const balance = Number(r.amount) - receipts.filter((v) => v.parent === item.parent).reduce((sum, v) => sum + Number(v.body.amount), 0);
      node(
        "h3",
        (invoice ? "Facture" : "Re\xE7u") + " \xB7 " + patient + " \xB7 " + money(Number(r.amount)),
        card
      );
      node(
        "p",
        r.label + " \xB7 " + (invoice ? "Solde " + money(balance) : r.method) + " \xB7 " + date(item.created_at),
        card
      );
      const pending = vault.state.queue.some((v) => v.id === item.id);
      if (pending) node("p", "Provisoire \xB7 En attente de synchronisation", card);
      else
        button(card, invoice ? "Imprimer la facture" : "Imprimer le re\xE7u", () => {
          const receipt = node("article", "", document.body);
          receipt.textContent = el("identity").textContent + "\n" + item.id + "\n" + card.querySelector("h3").textContent + "\n" + card.querySelector("p").textContent;
          document.querySelector("main").hidden = true;
          window.print();
          receipt.remove();
          document.querySelector("main").hidden = false;
        });
    }
  }
  function report() {
    const s = vault.state.snapshot;
    const all = s.records;
    const receipts = all.filter((r) => r.kind === "receipt");
    const total = receipts.reduce((sum, r) => sum + Number(r.body.amount), 0);
    node(
      "h2",
      "Activit\xE9 du centre \xB7 " + date(new Date(vault.state.updated).toISOString()),
      view
    );
    const stats = [
      ["Patients", all.filter((r) => r.kind === "patient").length],
      ["Consultations", all.filter((r) => r.kind === "visit").length],
      [
        "Lits occup\xE9s",
        all.filter((r) => r.kind === "stay" && r.body.status === "active").length
      ],
      ["Lits", all.filter((r) => r.kind === "bed").length],
      ["Encaissements", money(total)]
    ];
    for (const [label, n] of stats) node("article", label + " \xB7 " + n, view);
    button(view, "Exporter les r\xE8glements CSV", () => {
      const cells = [
        ["Re\xE7u", "Date", "Visite", "Prestation", "Mode", "Montant", "Devise"],
        ...receipts.map((r) => [
          r.id,
          r.created_at,
          r.parent,
          r.body.label,
          r.body.method,
          money(Number(r.body.amount)),
          s.currency
        ])
      ];
      const csv = cells.map(
        (row) => row.map(
          (v) => '"' + String(v).replace(/^[\s]*[=+@-]/, "'$&").replaceAll('"', '""') + '"'
        ).join(";")
      ).join("\r\n");
      const a = node("a");
      a.download = "caisse.csv";
      a.href = URL.createObjectURL(
        new Blob(["\uFEFF", csv], { type: "text/csv" })
      );
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 1e3);
    });
    node("h2", "Journal du centre", view);
    for (const e of s.events) {
      const d = section(view, date(e.at) + " \xB7 " + e.kind + " \xB7 " + e.reason);
      node("p", "Auteur " + e.actor + " \xB7 Dossier " + e.target, d);
      node(
        "pre",
        JSON.stringify({ avant: e.before_value, apr\u00E8s: e.after_value }, null, 2),
        d
      );
    }
  }
  function tele() {
    for (const r of rows("tele")) {
      const b = r.body;
      const card = node("article", b.phone + " \xB7 " + b.reason, view);
      if (b.status === "requested") {
        const f = form(
          card,
          "Valider le cr\xE9neau",
          (v) => queue(
            "schedule",
            {
              slot: new Date(str(v, "slot")).toISOString(),
              channel: str(v, "channel")
            },
            void 0,
            r
          )
        );
        const time = field(
          f,
          "slot",
          "Cr\xE9neau de 30 min",
          "datetime-local"
        );
        time.step = "1800";
        select(f, "channel", "Appel", [
          ["t\xE9l\xE9phone", "T\xE9l\xE9phone"],
          ["WhatsApp", "WhatsApp"]
        ]);
      } else if (b.status === "accepted") {
        node("p", date(String(b.slot)), card);
        const link2 = node("a", "Appeler via " + b.channel, card);
        link2.href = b.channel === "WhatsApp" ? "https://wa.me/" + String(b.phone).replace("+", "") : "tel:" + b.phone;
        link2.rel = "noreferrer";
        node(
          "p",
          "Dans Patients, ouvrez le dossier et associez cette demande \xE0 la consultation.",
          card
        );
      } else node("p", "Consultation termin\xE9e", card);
    }
  }
  function team() {
    const s = vault.state.snapshot;
    if (!online) {
      node("p", "Connexion requise pour administrer le centre.", view);
      return;
    }
    const manage = s.permission === "manager";
    if (manage) {
      const f = form(
        section(view, "Inviter un membre"),
        "Cr\xE9er le lien",
        async (v) => {
          showLink(
            await api("invite", {
              centre: site(),
              username: str(v, "username"),
              permission: str(v, "permission") || "care"
            }),
            "accept"
          );
        }
      );
      field(f, "username", "Identifiant Sant\xE9Connect");
      if (s.role === "super_admin")
        select(f, "permission", "Acc\xE8s", [
          ["care", "Soignant"],
          ["manager", "Gestionnaire \xB7 m\xE9decin"]
        ]);
    }
    for (const item of s.members) {
      const card = node("article", item.name + " \xB7 " + item.role, view);
      if (manage && item.actor !== s.actor)
        button(
          card,
          "Retirer l\u2019acc\xE8s",
          () => void task(async () => {
            if (!confirm("Retirer ce membre du centre ?")) return;
            await api("remove", { centre: site(), id: item.actor });
            await sync();
          })
        );
    }
    for (const l of s.links) {
      const card = node(
        "article",
        (l.kind === "invite" ? "Invitation" : "Suivi patient") + " \xB7 " + l.subject + " \xB7 " + date(l.expires),
        view
      );
      button(
        card,
        "R\xE9voquer",
        () => void task(async () => {
          await api("revoke", { centre: site(), id: l.id });
          await sync();
        })
      );
    }
    if (manage || s.role === "medecin") {
      for (const centreCheck of [true, false]) {
        if (centreCheck ? !manage : s.role !== "medecin") continue;
        const f = form(
          section(
            view,
            "Demander la v\xE9rification de " + (centreCheck ? "l\u2019\xE9tablissement" : "mon profil")
          ),
          "Soumettre",
          async (v) => {
            const file = v.get("document");
            if (file.size > 1048576) throw Error("Document trop volumineux.");
            const data = new Uint8Array(await file.arrayBuffer());
            const document2 = btoa(
              Array.from(data, (b) => String.fromCharCode(b)).join("")
            );
            await api("submit", {
              centre: site(),
              name: centreCheck ? "Centre" : str(v, "name"),
              specialty: centreCheck ? "Centre" : str(v, "specialty"),
              document: document2
            });
            await sync();
          }
        );
        if (!centreCheck) {
          field(f, "name", "Nom professionnel");
          field(f, "specialty", "Sp\xE9cialit\xE9");
        }
        field(
          f,
          "document",
          "Justificatif PDF \xB7 1 Mo maximum",
          "file"
        ).accept = "application/pdf";
      }
    }
    for (const item of s.checks) {
      const card = node(
        "article",
        item.name + " \xB7 " + { pending: "En attente", approved: "V\xE9rifi\xE9", rejected: "Refus\xE9" }[item.state],
        view
      );
      if (manage && s.role === "super_admin") {
        button(
          card,
          "T\xE9l\xE9charger le justificatif",
          () => void task(async () => {
            const d = await api("document", {
              centre: site(),
              id: item.subject
            });
            const file = new Blob(
              [Uint8Array.from(atob(d.file), (x) => x.charCodeAt(0))],
              { type: "application/octet-stream" }
            );
            const a = node("a");
            a.href = URL.createObjectURL(file);
            a.download = "justificatif.pdf";
            a.click();
            setTimeout(() => URL.revokeObjectURL(a.href), 1e3);
            for (const state of ["approved", "rejected"])
              button(
                card,
                state === "approved" ? "Valider apr\xE8s contr\xF4le" : "Refuser",
                () => void task(async () => {
                  await api("review", {
                    centre: site(),
                    id: item.subject,
                    hash: d.hash,
                    state
                  });
                  await sync();
                })
              );
          })
        );
      }
    }
  }
  function conflicts() {
    for (const item of vault.state.queue.filter((v) => v.error)) {
      const card = node("article", item.kind + " \xB7 " + item.error, view);
      node("pre", JSON.stringify(item.body, null, 2), card);
      const current = vault.state.snapshot.records.find((r) => r.id === item.id);
      if (current)
        node(
          "pre",
          "Version du centre\n" + JSON.stringify(current.body, null, 2),
          card
        );
      button(
        card,
        "Retirer apr\xE8s v\xE9rification",
        () => void task(async () => {
          if (!confirm(
            "Retirer cette op\xE9ration locale ? Le journal du centre reste disponible."
          ))
            return;
          vault.state.queue = vault.state.queue.filter((v) => v.op !== item.op);
          await vault.save();
          render();
        })
      );
    }
  }
  function render() {
    tabs.replaceChildren();
    view.replaceChildren();
    const s = vault.state.snapshot;
    const panels = { Patients: patients };
    const manager = s.permission === "manager";
    if (manager || ["medecin", "infirmier"].includes(s.role))
      panels["Lits"] = bedView;
    if (manager || ["medecin", "infirmier", "pharmacie"].includes(s.role))
      panels["Pharmacie"] = stock;
    if (manager || ["medecin", "assistant", "pharmacie"].includes(s.role))
      panels["Caisse"] = cash;
    if (s.role === "medecin") panels["T\xE9l\xE9consultation"] = tele;
    if (s.permission === "manager") panels["Rapports"] = report;
    panels["\xC9quipe"] = team;
    if (vault.state.queue.some((i) => i.error)) panels["Conflits"] = conflicts;
    if (!panels[active]) active = "Patients";
    for (const label of Object.keys(panels)) {
      const tab = button(tabs, label, () => {
        active = label;
        render();
      });
      if (active === label) tab.setAttribute("aria-current", "page");
    }
    panels[active]();
    update();
  }
  el("refresh").onclick = () => void task(sync);
  el("lock").onclick = lock;
  window.addEventListener("storage", (e) => {
    if (e.key === "sc_token") lock();
  });
  window.addEventListener("offline", () => {
    online = false;
    update();
  });
  window.addEventListener("online", () => void task(vault ? sync : start));
  window.addEventListener("pagehide", () => {
    release?.();
    view.replaceChildren();
    entry.replaceChildren();
  });
  window.addEventListener("pageshow", (e) => {
    if (e.persisted) lock();
  });
  var lastActivity = Date.now();
  for (const event of ["keydown", "pointerdown"])
    window.addEventListener(event, () => {
      lastActivity = Date.now();
    });
  setInterval(() => {
    if (vault && Date.now() - lastActivity > 3e5) lock();
    else if (vault && !online && navigator.onLine) void task(sync);
  }, 5e3);
  if ("serviceWorker" in navigator)
    void navigator.serviceWorker.register("/centre-sw.js", { scope: "/centre.html" }).catch(() => notice("Cache hors ligne indisponible."));
  void task(start);
})();
