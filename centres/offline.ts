export type Body = Record<string, string | number>;
export interface Row {
  id: string;
  kind: string;
  parent?: string;
  actor: string;
  version: number;
  body: Body;
  created_at: string;
}
export interface Change {
  op: string;
  id: string;
  kind: string;
  body: Body;
  parent?: string;
  version?: number;
  reason?: string;
  error?: string;
}
export interface Snapshot {
  centre: string;
  actor: string;
  role: string;
  permission: string;
  currency: string;
  records: Row[];
  members: { actor: string; name: string; role: string }[];
  events: {
    actor: string;
    kind: string;
    reason: string;
    at: string;
    target: string;
    before_value: Body;
    after_value: Body;
  }[];
  links: { id: string; kind: string; expires: string; subject: string }[];
  checks: { subject: string; name: string; state: string; specialty: string }[];
}
export interface State {
  snapshot: Snapshot;
  queue: Change[];
  updated: number;
}
interface Cipher {
  salt: Uint8Array;
  iv: Uint8Array;
  bytes: ArrayBuffer;
}
const encode = new TextEncoder();
const random = (length: number) =>
  crypto.getRandomValues(new Uint8Array(length));
async function derive(password: string, salt: Uint8Array<ArrayBuffer>) {
  const material = await crypto.subtle.importKey(
    "raw",
    encode.encode(password),
    "PBKDF2",
    false,
    ["deriveKey"],
  );
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", salt, iterations: 600000, hash: "SHA-256" },
    material,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}
function storage(id: string, value?: Cipher): Promise<Cipher | undefined> {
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
        resolve(value ? undefined : request.result);
      };
      tx.onabort = () => {
        db.close();
        reject(tx.error);
      };
    };
  });
}
export async function unlock(id: string, password: string, initial?: Snapshot) {
  if (password.length < 12) throw Error("Utilisez au moins 12 caractères.");
  const existing = await storage(id);
  const salt = existing ? new Uint8Array(existing.salt) : random(16);
  const key = await derive(password, salt);
  const params = (iv: Uint8Array<ArrayBuffer>) => ({
    name: "AES-GCM",
    iv,
    additionalData: encode.encode(id),
  });
  let state: State;
  if (existing) {
    const bytes = await crypto.subtle.decrypt(
      params(new Uint8Array(existing.iv)),
      key,
      existing.bytes,
    );
    state = JSON.parse(new TextDecoder().decode(bytes));
  } else {
    if (!initial) throw Error("Première connexion requise sur cet appareil.");
    state = { snapshot: initial, queue: [], updated: Date.now() };
  }
  if (id !== state.snapshot.actor + ":" + state.snapshot.centre)
    throw Error("Compte incorrect.");
  async function save() {
    const iv = random(12);
    const bytes = await crypto.subtle.encrypt(
      params(iv),
      key,
      encode.encode(JSON.stringify(state)),
    );
    await storage(id, { salt, iv, bytes });
  }
  if (!existing) await save();
  return { state, save };
}
export function project(state: State): Row[] {
  const rows = structuredClone(state.snapshot.records);
  for (const item of state.queue) {
    if (item.error || item.kind === "report") continue;
    const existing = rows.find((r) => r.id === item.id);
    if (existing) {
      if (existing.version !== item.version) continue;
      existing.version++;
      if (item.kind === "out")
        existing.body.quantity =
          Number(existing.body.quantity) - Number(item.body.quantity);
      else Object.assign(existing.body, item.body);
      if (item.kind === "discharge") existing.body.status = "closed";
      if (item.kind === "schedule") existing.body.status = "accepted";
    } else if (!item.version) {
      rows.unshift({
        id: item.id,
        kind: item.kind,
        parent: item.parent,
        actor: state.snapshot.actor,
        body:
          item.kind === "stay" ? { ...item.body, status: "active" } : item.body,
        version: 1,
        created_at: new Date().toISOString(),
      });
    }
  }
  return rows;
}
export class Failure extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}
export async function replay(
  vault: Awaited<ReturnType<typeof unlock>>,
  send: (change: Change) => Promise<void>,
  refresh: () => Promise<Snapshot>,
) {
  const { state, save } = vault;
  for (const item of state.queue) {
    if (item.error) continue;
    if (
      state.queue.some(
        (other) =>
          other.error && (other.id === item.parent || other.id === item.id),
      )
    ) {
      item.error =
        "Dépendance en conflit. Vérifiez le dossier avant de ressaisir.";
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
  if (
    next.actor !== state.snapshot.actor ||
    next.centre !== state.snapshot.centre
  )
    throw Error("Session différente.");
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
