import {
  unlock,
  replay,
  project,
  Failure,
  Body,
  Change,
  Row,
  Snapshot,
} from "./offline";

type Vault = Awaited<ReturnType<typeof unlock>>;
interface Site {
  id: string;
  name: string;
  city: string;
  permission: string;
}
interface Directory {
  centre: string;
  name: string;
  city: string;
  doctor: string;
  specialty: string;
  subject: string;
}
interface Account {
  actor: string;
  role: string;
  sessionHash?: string;
  centres: Site[];
  directory: Directory[];
  requests: { name: string; body: Body }[];
}
const el = <T extends HTMLElement = HTMLElement>(id: string) =>
  document.getElementById(id) as T;
const entry = el("entry"),
  view = el("view"),
  message = el("status"),
  tabs = el("tabs");
const session = localStorage.getItem("sc_token");
async function sessionHash() {
  const digest = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(session || ""),
  );
  return btoa(String.fromCharCode(...new Uint8Array(digest)));
}
const urlToken =
  location.hash.slice(1) || sessionStorage.getItem("sc-centre-link") || "";
const link = new URLSearchParams(urlToken);
const purpose = link.has("follow")
  ? "follow"
  : link.has("accept")
    ? "accept"
    : "";
const token = link.get(purpose);
if (token) {
  history.replaceState(null, "", "/centre.html");
  if (!session) sessionStorage.setItem("sc-centre-link", urlToken);
  else sessionStorage.removeItem("sc-centre-link");
}
let account: Account,
  vault: Vault,
  active = "Patients",
  busy = false,
  online = false;
let release: (() => void) | undefined;
let selected = "",
  search = "";
function node<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  text = "",
  parent?: HTMLElement,
) {
  const e = document.createElement(tag);
  e.textContent = text;
  parent?.append(e);
  return e;
}
function notice(text: string) {
  message.textContent = text;
}
function button(parent: HTMLElement, label: string, action: () => void) {
  const b = node("button", label, parent);
  b.type = "button";
  b.onclick = action;
  return b;
}
function field(
  form: HTMLFormElement,
  key: string,
  label: string,
  type = "text",
  value = "",
) {
  const wrapper = node("label", label, form);
  const input =
    type === "textarea"
      ? node("textarea", "", wrapper)
      : node("input", "", wrapper);
  if (input instanceof HTMLInputElement) input.type = type;
  input.name = key;
  input.required = true;
  input.value = value;
  if (type === "number" && input instanceof HTMLInputElement)
    input.step = "any";
  return input;
}
function select(
  form: HTMLFormElement,
  key: string,
  label: string,
  choices: [string, string][],
) {
  const input = node("select", "", node("label", label, form));
  input.name = key;
  input.required = true;
  input.add(new Option("Choisir…", ""));
  for (const [value, name] of choices) input.add(new Option(name, value));
  return input;
}
function form(
  parent: HTMLElement,
  label: string,
  submit: (values: FormData) => Promise<void>,
) {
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
function section(parent: HTMLElement, title: string) {
  const d = node("details", "", parent);
  node("summary", title, d);
  return d;
}
async function api<T>(endpoint: string, payload: object = {}): Promise<T> {
  if (!navigator.onLine) throw Error("Hors ligne");
  if (!session || localStorage.getItem("sc_token") !== session)
    throw new Failure(401, "Reconnectez-vous.");
  const result = await fetch("/api/centres/" + endpoint, {
    method: "POST",
    headers: {
      Authorization: "Bearer " + session,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
    cache: "no-store",
    signal: AbortSignal.timeout(12000),
  });
  const data = await result.json();
  if (!result.ok)
    throw new Failure(result.status, data.error || "Service indisponible.");
  return data;
}
async function task(action: () => Promise<void>) {
  if (busy) return;
  busy = true;
  notice("");
  document.querySelectorAll("button").forEach((b) => (b.disabled = true));
  try {
    await action();
  } catch (e) {
    if (e instanceof Failure && e.status === 401) {
      location.replace("/");
      return;
    }
    notice(
      e instanceof Failure
        ? e.message
        : e instanceof DOMException
          ? "Coffre inaccessible ou phrase incorrecte."
          : e instanceof Error
            ? e.message
            : "Opération interrompue.",
    );
  } finally {
    busy = false;
    document.querySelectorAll("button").forEach((b) => (b.disabled = false));
    update();
  }
}
function update() {
  const pending = vault?.state.queue.filter((o) => !o.error).length || 0;
  const errors = vault?.state.queue.filter((o) => o.error).length || 0;
  el("network").textContent =
    (online ? "En ligne" : "Hors ligne") +
    (vault
      ? " · " +
        (pending
          ? pending + " en attente"
          : online
            ? "Synchronisé"
            : "Copie locale") +
        (errors ? " · " + errors + " conflit(s)" : "")
      : "");
}
function lock() {
  release?.();
  location.replace("/centre.html");
}
function site() {
  return vault.state.snapshot.centre;
}
function snapshot() {
  return api<Snapshot>("snapshot", { centre: site() });
}
async function sync() {
  try {
    await replay(
      vault,
      async (change) => {
        await api("sync", { centre: site(), ...change });
      },
      snapshot,
    );
    online = true;
  } catch (e) {
    if (e instanceof Failure && (e.status === 401 || e.status === 403)) {
      lock();
      return;
    }
    online = false;
    notice(
      "Connexion interrompue. Les opérations restent dans le coffre local.",
    );
  }
  render();
}
async function queue(
  kind: string,
  body: Body,
  parent?: string,
  row?: Row,
  reason?: string,
) {
  const change: Change = {
    kind,
    body,
    parent,
    version: kind === "report" ? undefined : row?.version,
    id: row?.id || crypto.randomUUID(),
    op: crypto.randomUUID(),
    reason,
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
function showLink(data: { token: string; expires: string }, kind: string) {
  const box = node("article", "", view);
  node("p", "Lien personnel · expire le " + date(data.expires), box);
  const input = node("input", "", box);
  input.readOnly = true;
  input.value = location.origin + "/centre.html#" + kind + "=" + data.token;
  button(
    box,
    "Copier le lien",
    () =>
      void navigator.clipboard
        .writeText(input.value)
        .then(() => notice("Lien copié.")),
  );
}
const date = (s: string) => new Date(s).toLocaleString("fr-FR");
const str = (v: FormData, name: string) => String(v.get(name) || "").trim();
async function start() {
  entry.replaceChildren();
  if (!session) {
    node("p", "Première connexion requise sur cet appareil.", entry);
    const a = node("a", "Se connecter à SantéConnect", entry);
    a.href = "/";
    return;
  }
  try {
    account = await api<Account>("list");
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
      notice("Première connexion requise sur cet appareil.");
      return;
    }
    account = JSON.parse(saved);
    online = false;
    if (token) {
      notice("Une connexion est nécessaire pour ouvrir ce lien.");
      return;
    }
    if (account.sessionHash !== (await sessionHash()))
      throw Error("Première connexion requise pour ce compte.");
  }
  if (token && online) {
    if (purpose === "follow") {
      const report = await api<{
        report: Body;
        centre: string;
        expires: string;
      }>("follow", { token });
      node("h2", report.centre, entry);
      clinicalReport(entry, report.report);
      node("p", "Accessible jusqu’au " + date(report.expires), entry);
      return;
    }
    await api("accept", { token });
    account = await api<Account>("list");
    notice("Invitation acceptée.");
  }
  if (account.role === "super_admin" && online) {
    const f = form(section(entry, "Créer un centre"), "Créer", async (v) => {
      await api("create", {
        name: str(v, "name"),
        city: str(v, "city"),
        currency: str(v, "currency"),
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
        "CDF",
      ].map((c) => [c, c]),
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
          sessionHash: await sessionHash(),
        }),
      );
    node(
      "p",
      "Sur cet appareil, choisissez une phrase secrète de 12 caractères minimum. Utilisez-la ensuite pour ouvrir le coffre du centre, même hors ligne.",
      entry,
    );
    const f = form(entry, "Ouvrir le centre", async (v) => {
      const centre = str(v, "centre"),
        id = account.actor + ":" + centre;
      if (!navigator.locks) throw Error("Un navigateur récent est requis.");
      const locked = await new Promise<boolean>((resolve) => {
        void navigator.locks.request(
          "sc-centre:" + id,
          { ifAvailable: true },
          (lock) => {
            resolve(Boolean(lock));
            if (lock)
              return new Promise<void>((done) => {
                release = done;
              });
          },
        );
      });
      if (!locked)
        throw Error("Ce centre est déjà ouvert dans un autre onglet.");
      try {
        const initial = online
          ? await api<Snapshot>("snapshot", { centre })
          : undefined;
        vault = await unlock(id, str(v, "secret"), initial);
      } catch (e) {
        release?.();
        throw e;
      }
      entry.replaceChildren();
      el("workspace").hidden = false;
      el("lock").hidden = false;
      el("identity").textContent =
        account.centres.find((c) => c.id === centre)?.name +
        " · " +
        (vault.state.snapshot.permission === "manager"
          ? "Gestionnaire"
          : "Soignant");
      if (online) await sync();
      else render();
    });
    select(
      f,
      "centre",
      "Centre",
      account.centres.map((c) => [c.id, c.name + " · " + c.city]),
    );
    field(f, "secret", "Phrase secrète", "password").minLength = 12;
  } else if (account.role !== "patient")
    node(
      "p",
      "Rejoignez un centre avec le lien envoyé par son gestionnaire.",
      entry,
    );
  if (online) directory();
}
function directory() {
  node("h2", "Annuaire vérifié", entry);
  const query = node("input", "", entry);
  query.placeholder = "Nom, ville ou spécialité";
  query.setAttribute("aria-label", query.placeholder);
  const list = node("div", "", entry);
  const redraw = () => {
    list.replaceChildren();
    for (const c of account.directory.filter((c) =>
      [c.name, c.city, c.doctor, c.specialty]
        .join(" ")
        .toLowerCase()
        .includes(query.value.toLowerCase()),
    )) {
      const card = node("article", "", list);
      node("strong", c.name + " · " + c.city, card);
      if (c.subject === c.centre) continue;
      node("p", c.doctor + " · " + c.specialty, card);
      if (account.role === "patient") {
        const f = form(
          section(card, "Demander une téléconsultation"),
          "Envoyer",
          async (v) => {
            await api("request", {
              centre: c.centre,
              doctor: c.subject,
              reason: str(v, "reason"),
              phone: str(v, "phone"),
            });
            await start();
            notice("Demande envoyée.");
          },
        );
        field(f, "phone", "Téléphone avec indicatif", "tel");
        field(f, "reason", "Motif");
      }
    }
    if (!list.childElementCount) node("p", "Aucun résultat.", list);
  };
  redraw();
  query.oninput = redraw;
  for (const r of account.requests)
    node(
      "article",
      r.name +
        " · " +
        (r.body.status === "requested"
          ? "En attente"
          : r.body.status === "closed"
            ? "Terminée"
            : date(String(r.body.slot)) + " · " + r.body.channel),
      entry,
    );
}
const labels: Record<string, string> = {
  temperature: "Température °C",
  pulse: "Pouls / min",
  systolic: "Systolique mmHg",
  diastolic: "Diastolique mmHg",
  oxygen: "SpO₂ %",
  weight: "Poids kg",
  diagnosis: "Diagnostic",
  exams: "Examens",
  prescription: "Ordonnance",
};
function clinicalReport(parent: HTMLElement, body: Body) {
  for (const key in labels) node("p", labels[key] + " · " + body[key], parent);
}
function visitForm(parent: HTMLElement, patient: Row, old?: Row) {
  const f = form(
    parent,
    old ? "Enregistrer la correction" : "Clôturer la consultation",
    async (v) => {
      const body: Body = {};
      for (const key in labels)
        body[key] = ["diagnosis", "exams", "prescription"].includes(key)
          ? str(v, key)
          : Number(v.get(key));
      if (str(v, "tele")) body.tele = str(v, "tele");
      await queue(
        old ? "correct" : "visit",
        body,
        old ? undefined : patient.id,
        old,
        old ? str(v, "reason") : undefined,
      );
    },
  );
  for (const key in labels)
    field(
      f,
      key,
      labels[key],
      ["diagnosis", "exams", "prescription"].includes(key)
        ? "textarea"
        : "number",
      String(old?.body[key] ?? ""),
    );
  if (old) field(f, "reason", "Motif de correction");
  else if (online) {
    const requests = rows("tele").filter(
      (t) => t.body.status === "accepted" && t.body.phone === patient.body.phone,
    );
    if (requests.length)
      select(
        f,
        "tele",
        "Téléconsultation liée",
        requests.map((t) => [
          t.id,
          t.body.phone + " · " + date(String(t.body.slot)),
        ]),
      ).required = false;
  }
}
function rows(kind: string) {
  return project(vault.state).filter((r) => r.kind === kind);
}
function patients() {
  const f = form(
    section(view, "Créer un patient"),
    "Enregistrer",
    async (v) => {
      await queue("patient", {
        name: str(v, "name"),
        number: str(v, "number"),
        phone: str(v, "phone"),
      });
    },
  );
  field(f, "name", "Nom complet");
  field(f, "number", "Numéro de dossier");
  field(f, "phone", "Téléphone", "tel");
  const query = node("input", "", view);
  query.placeholder = "Nom, téléphone ou numéro de dossier";
  query.setAttribute("aria-label", query.placeholder);
  query.value = search;
  const list = node("div", "", view);
  const draw = () => {
    list.replaceChildren();
    for (const patient of rows("patient").filter((p) =>
      Object.values(p.body)
        .join(" ")
        .toLowerCase()
        .includes(search.toLowerCase()),
    )) {
      const card = section(
        list,
        [patient.body.name, patient.body.number, patient.body.phone].join(
          " · ",
        ),
      );
      card.open = selected === patient.id;
      card.ontoggle = () => {
        if (card.open) selected = patient.id;
      };
      const s = vault.state.snapshot;
      if (s.role === "medecin")
        visitForm(section(card, "Nouvelle consultation"), patient);
      for (const v of rows("visit").filter((v) => v.parent === patient.id)) {
        const visit = section(
          card,
          date(v.created_at) + " · Consultation clôturée · v" + v.version,
        );
        if (s.role === "pharmacie") node("p", String(v.body.prescription), visit);
        else if (!["assistant", "labo"].includes(s.role)) clinicalReport(visit, v.body);
        if (s.role === "medecin" && s.actor === v.actor) {
          visitForm(section(visit, "Corriger avec historique"), patient, v);
          if (online && v.body.tele)
            button(
              visit,
              "Créer un lien de suivi",
              () =>
                void task(async () =>
                  showLink(
                    await api("issue", { centre: site(), id: v.id }),
                    "follow",
                  ),
                ),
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
  const beds = rows("bed"),
    stays = rows("stay");
  if (vault.state.snapshot.permission === "manager") {
    const f = form(section(view, "Ajouter un lit"), "Créer", async (v) =>
      queue("bed", { service: str(v, "service"), name: str(v, "name") }),
    );
    field(f, "service", "Service");
    field(f, "name", "Numéro de lit");
  }
  for (const b of beds) {
    const card = node(
      "article",
      b.body.service + " · Lit " + b.body.name,
      view,
    );
    const stay = stays.find(
      (s) => s.body.bed === b.id && s.body.status === "active",
    );
    if (stay) {
      node(
        "p",
        "Occupé · " +
          patientName(stay.parent) +
          " · Depuis le " +
          date(stay.created_at),
        card,
      );
      button(
        card,
        "Enregistrer la sortie",
        () => void task(() => queue("discharge", {}, undefined, stay)),
      );
    } else {
      const f = form(card, "Admettre", (v) =>
        queue("stay", { bed: b.id }, str(v, "patient")),
      );
      select(
        f,
        "patient",
        "Patient",
        rows("patient").map((p) => [p.id, String(p.body.name)]),
      );
    }
    for (const old of stays.filter(
      (s) => s.body.bed === b.id && s.body.status === "closed",
    ))
      node(
        "p",
        patientName(old.parent) +
          " · " +
          date(old.created_at) +
          " → " +
          date(String(old.body.discharged)),
        card,
      );
  }
}
function patientName(id?: string) {
  return String(
    rows("patient").find((p) => p.id === id)?.body.name ||
      "Dossier indisponible",
  );
}
function visits(): [string, string][] {
  return rows("visit").map((v) => [
    v.id,
    patientName(v.parent) + " · " + date(v.created_at),
  ]);
}
function stock() {
  const s = vault.state.snapshot;
  if (s.permission === "manager" || s.role === "pharmacie") {
    const f = form(section(view, "Ajouter un produit"), "Enregistrer", (v) =>
      queue("stock", {
        name: str(v, "name"),
        quantity: Number(v.get("quantity")),
        threshold: Number(v.get("threshold")),
      }),
    );
    field(f, "name", "Produit");
    field(f, "quantity", "Quantité", "number");
    field(f, "threshold", "Seuil d’alerte", "number");
  }
  for (const item of rows("stock")) {
    const b = item.body;
    const card = section(
      view,
      b.name +
        " · " +
        b.quantity +
        " unités" +
        (Number(b.quantity) <= Number(b.threshold)
          ? " · " + (b.quantity === 0 ? "Rupture" : "Stock bas")
          : ""),
    );
    const f = form(card, "Sortie de stock", (v) =>
      queue(
        "out",
        { quantity: Number(v.get("quantity")) },
        str(v, "visit"),
        item,
      ),
    );
    select(f, "visit", "Visite", visits());
    field(f, "quantity", "Quantité", "number");
    if (s.permission === "manager" || s.role === "pharmacie") {
      const a = form(card, "Ajuster", (v) =>
        queue(
          "adjust",
          { quantity: Number(v.get("quantity")) },
          undefined,
          item,
          str(v, "reason"),
        ),
      );
      field(a, "quantity", "Quantité constatée", "number");
      field(a, "reason", "Motif de l’écart");
    }
    const report = form(card, "Signaler au gestionnaire", (v) =>
      queue("report", {}, undefined, item, str(v, "reason")),
    );
    field(report, "reason", "Écart constaté pour " + b.name);
  }
}

function money(amount: number) {
  const currency = vault.state.snapshot.currency;
  const format = new Intl.NumberFormat("fr-FR", {
    style: "currency",
    currency,
  });
  return format.format(
    amount / 10 ** format.resolvedOptions().maximumFractionDigits!,
  );
}
function cash() {
  const s = vault.state.snapshot;
  const digits = new Intl.NumberFormat("fr-FR", {
    style: "currency",
    currency: s.currency,
  }).resolvedOptions().maximumFractionDigits!;
  for (const kind of ["receipt", "invoice"]) {
    const payment = kind === "receipt";
    const f = form(
      section(view, payment ? "Nouvel encaissement" : "Nouvelle facture"),
      payment ? "Enregistrer le règlement" : "Émettre la facture",
      async (v) => {
        const total = Number(v.get("amount")) * 10 ** digits;
        if (Math.abs(total - Math.round(total)) > 0.00001 || total < 1)
          throw Error("Montant incorrect.");
        const body: Body = {
          amount: Math.round(total),
          label: str(v, "label"),
        };
        if (payment) body.method = str(v, "method");
        await queue(kind, body, str(v, "visit"));
      },
    );
    select(f, "visit", "Visite", visits());
    field(f, "label", "Prestation");
    field(f, "amount", "Montant en " + s.currency, "number");
    if (payment)
      select(
        f,
        "method",
        "Mode de règlement",
        ["espèces", "carte", "chèque", "virement"].map((v) => [v, v]),
      );
  }
  const receipts = rows("receipt");
  for (const item of [...rows("invoice"), ...receipts]) {
    const card = node("article", "", view);
    const r = item.body;
    const patient = patientName(
      rows("visit").find((v) => v.id === item.parent)?.parent,
    );
    const invoice = item.kind === "invoice";
    const balance =
      Number(r.amount) -
      receipts
        .filter((v) => v.parent === item.parent)
        .reduce((sum, v) => sum + Number(v.body.amount), 0);
    node(
      "h3",
      (invoice ? "Facture" : "Reçu") +
        " · " +
        patient +
        " · " +
        money(Number(r.amount)),
      card,
    );
    node(
      "p",
      r.label +
        " · " +
        (invoice ? "Solde " + money(balance) : r.method) +
        " · " +
        date(item.created_at),
      card,
    );
    const pending = vault.state.queue.some((v) => v.id === item.id);
    if (pending) node("p", "Provisoire · En attente de synchronisation", card);
    else
      button(card, invoice ? "Imprimer la facture" : "Imprimer le reçu", () => {
        const receipt = node("article", "", document.body);
        receipt.textContent =
          el("identity").textContent +
          "\n" +
          item.id +
          "\n" +
          card.querySelector("h3")!.textContent +
          "\n" +
          card.querySelector("p")!.textContent;
        document.querySelector("main")!.hidden = true;
        window.print();
        receipt.remove();
        document.querySelector("main")!.hidden = false;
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
    "Activité du centre · " + date(new Date(vault.state.updated).toISOString()),
    view,
  );
  const stats = [
    ["Patients", all.filter((r) => r.kind === "patient").length],
    ["Consultations", all.filter((r) => r.kind === "visit").length],
    [
      "Lits occupés",
      all.filter((r) => r.kind === "stay" && r.body.status === "active").length,
    ],
    ["Lits", all.filter((r) => r.kind === "bed").length],
    ["Encaissements", money(total)],
  ];
  for (const [label, n] of stats) node("article", label + " · " + n, view);
  button(view, "Exporter les règlements CSV", () => {
    const cells = [
      ["Reçu", "Date", "Visite", "Prestation", "Mode", "Montant", "Devise"],
      ...receipts.map((r) => [
        r.id,
        r.created_at,
        r.parent,
        r.body.label,
        r.body.method,
        money(Number(r.body.amount)),
        s.currency,
      ]),
    ];
    const csv = cells
      .map((row) =>
        row
          .map(
            (v) =>
              '"' +
              String(v)
                .replace(/^[\s]*[=+@-]/, "'$&")
                .replaceAll('"', '""') +
              '"',
          )
          .join(";"),
      )
      .join("\r\n");
    const a = node("a");
    a.download = "caisse.csv";
    a.href = URL.createObjectURL(
      new Blob(["\ufeff", csv], { type: "text/csv" }),
    );
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  });
  node("h2", "Journal du centre", view);
  for (const e of s.events) {
    const d = section(view, date(e.at) + " · " + e.kind + " · " + e.reason);
    node("p", "Auteur " + e.actor + " · Dossier " + e.target, d);
    node(
      "pre",
      JSON.stringify({ avant: e.before_value, après: e.after_value }, null, 2),
      d,
    );
  }
}
function tele() {
  for (const r of rows("tele")) {
    const b = r.body;
    const card = node("article", b.phone + " · " + b.reason, view);
    if (b.status === "requested") {
      const f = form(card, "Valider le créneau", (v) =>
        queue(
          "schedule",
          {
            slot: new Date(str(v, "slot")).toISOString(),
            channel: str(v, "channel"),
          },
          undefined,
          r,
        ),
      );
      const time = field(
        f,
        "slot",
        "Créneau de 30 min",
        "datetime-local",
      ) as HTMLInputElement;
      time.step = "1800";
      select(f, "channel", "Appel", [
        ["téléphone", "Téléphone"],
        ["WhatsApp", "WhatsApp"],
      ]);
    } else if (b.status === "accepted") {
      node("p", date(String(b.slot)), card);
      const link = node("a", "Appeler via " + b.channel, card);
      link.href =
        b.channel === "WhatsApp"
          ? "https://wa.me/" + String(b.phone).replace("+", "")
          : "tel:" + b.phone;
      link.rel = "noreferrer";
      node(
        "p",
        "Dans Patients, ouvrez le dossier et associez cette demande à la consultation.",
        card,
      );
    } else node("p", "Consultation terminée", card);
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
      "Créer le lien",
      async (v) => {
        showLink(
          await api("invite", {
            centre: site(),
            username: str(v, "username"),
            permission: str(v, "permission") || "care",
          }),
          "accept",
        );
      },
    );
    field(f, "username", "Identifiant SantéConnect");
    if (s.role === "super_admin")
      select(f, "permission", "Accès", [
        ["care", "Soignant"],
        ["manager", "Gestionnaire · médecin"],
      ]);
  }
  for (const item of s.members) {
    const card = node("article", item.name + " · " + item.role, view);
    if (manage && item.actor !== s.actor)
      button(
        card,
        "Retirer l’accès",
        () =>
          void task(async () => {
            if (!confirm("Retirer ce membre du centre ?")) return;
            await api("remove", { centre: site(), id: item.actor });
            await sync();
          }),
      );
  }
  for (const l of s.links) {
    const card = node(
      "article",
      (l.kind === "invite" ? "Invitation" : "Suivi patient") +
        " · " +
        l.subject +
        " · " +
        date(l.expires),
      view,
    );
    button(
      card,
      "Révoquer",
      () =>
        void task(async () => {
          await api("revoke", { centre: site(), id: l.id });
          await sync();
        }),
    );
  }
  if (manage || s.role === "medecin") {
    for (const centreCheck of [true, false]) {
      if (centreCheck ? !manage : s.role !== "medecin") continue;
      const f = form(
        section(
          view,
          "Demander la vérification de " +
            (centreCheck ? "l’établissement" : "mon profil"),
        ),
        "Soumettre",
        async (v) => {
          const file = v.get("document") as File;
          if (file.size > 1048576) throw Error("Document trop volumineux.");
          const data = new Uint8Array(await file.arrayBuffer());
          const document = btoa(
            Array.from(data, (b) => String.fromCharCode(b)).join(""),
          );
          await api("submit", {
            centre: site(),
            name: centreCheck ? "Centre" : str(v, "name"),
            specialty: centreCheck ? "Centre" : str(v, "specialty"),
            document,
          });
          await sync();
        },
      );
      if (!centreCheck) {
        field(f, "name", "Nom professionnel");
        field(f, "specialty", "Spécialité");
      }
      (
        field(
          f,
          "document",
          "Justificatif PDF · 1 Mo maximum",
          "file",
        ) as HTMLInputElement
      ).accept = "application/pdf";
    }
  }
  for (const item of s.checks) {
    const card = node(
      "article",
      item.name +
        " · " +
        { pending: "En attente", approved: "Vérifié", rejected: "Refusé" }[
          item.state
        ],
      view,
    );
    if (manage && s.role === "super_admin") {
      button(
        card,
        "Télécharger le justificatif",
        () =>
          void task(async () => {
            const d = await api<{ file: string; hash: string }>("document", {
              centre: site(),
              id: item.subject,
            });
            const file = new Blob(
              [Uint8Array.from(atob(d.file), (x) => x.charCodeAt(0))],
              { type: "application/octet-stream" },
            );
            const a = node("a");
            a.href = URL.createObjectURL(file);
            a.download = "justificatif.pdf";
            a.click();
            setTimeout(() => URL.revokeObjectURL(a.href), 1000);
            for (const state of ["approved", "rejected"])
              button(
                card,
                state === "approved" ? "Valider après contrôle" : "Refuser",
                () =>
                  void task(async () => {
                    await api("review", {
                      centre: site(),
                      id: item.subject,
                      hash: d.hash,
                      state,
                    });
                    await sync();
                  }),
              );
          }),
      );
    }
  }
}
function conflicts() {
  for (const item of vault.state.queue.filter((v) => v.error)) {
    const card = node("article", item.kind + " · " + item.error, view);
    node("pre", JSON.stringify(item.body, null, 2), card);
    const current = vault.state.snapshot.records.find((r) => r.id === item.id);
    if (current)
      node(
        "pre",
        "Version du centre\n" + JSON.stringify(current.body, null, 2),
        card,
      );
    button(
      card,
      "Retirer après vérification",
      () =>
        void task(async () => {
          if (
            !confirm(
              "Retirer cette opération locale ? Le journal du centre reste disponible.",
            )
          )
            return;
          vault.state.queue = vault.state.queue.filter((v) => v.op !== item.op);
          await vault.save();
          render();
        }),
    );
  }
}
function render() {
  tabs.replaceChildren();
  view.replaceChildren();
  const s = vault.state.snapshot;
  const panels: Record<string, () => void> = { Patients: patients };
  const manager = s.permission === "manager";
  if (manager || ["medecin", "infirmier"].includes(s.role))
    panels["Lits"] = bedView;
  if (manager || ["medecin", "infirmier", "pharmacie"].includes(s.role))
    panels["Pharmacie"] = stock;
  if (manager || ["medecin", "assistant", "pharmacie"].includes(s.role))
    panels["Caisse"] = cash;
  if (s.role === "medecin") panels["Téléconsultation"] = tele;
  if (s.permission === "manager") panels["Rapports"] = report;
  panels["Équipe"] = team;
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
let lastActivity = Date.now();
for (const event of ["keydown", "pointerdown"])
  window.addEventListener(event, () => {
    lastActivity = Date.now();
  });
setInterval(() => {
  if (vault && Date.now() - lastActivity > 300000) lock();
  else if (vault && !online && navigator.onLine) void task(sync);
}, 5000);
if ("serviceWorker" in navigator)
  void navigator.serviceWorker
    .register("/centre-sw.js", { scope: "/centre.html" })
    .catch(() => notice("Cache hors ligne indisponible."));
void task(start);
