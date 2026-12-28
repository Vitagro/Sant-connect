"use strict";
var __create = Object.create;
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __getProtoOf = Object.getPrototypeOf;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key2 of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key2) && key2 !== except)
        __defProp(to, key2, { get: () => from[key2], enumerable: !(desc = __getOwnPropDesc(from, key2)) || desc.enumerable });
  }
  return to;
};
var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(
  // If the importer is in node compatibility mode or this is not an ESM
  // file that has been converted to a CommonJS file using a Babel-
  // compatible transform (i.e. "__esModule" has not been set), then set
  // "default" to the CommonJS "module.exports" for node compatibility.
  isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", { value: mod, enumerable: true }) : target,
  mod
));
var import_express = require("express");
var import_joi = __toESM(require("joi"));
var import_jsonwebtoken = __toESM(require("jsonwebtoken"));
var import_node_crypto = require("node:crypto");
const { requireAuth } = require("../lib/auth");
const db = require("../lib/supabase").supabase;
const router = (0, import_express.Router)();
const uuid = import_joi.default.string().guid({ version: "uuidv4" }).required();
const text = (max = 160) => import_joi.default.string().trim().max(max).required();
const count = import_joi.default.number().integer().min(0).max(1e6).required();
const phone = import_joi.default.string().pattern(/^\+?[0-9]{8,15}$/).required();
const visit = import_joi.default.object({
  diagnosis: text(3e3),
  prescription: text(5e3),
  exams: text(2e3),
  temperature: import_joi.default.number().min(25).max(45).precision(1).required(),
  pulse: import_joi.default.number().integer().min(10).max(300).required(),
  systolic: import_joi.default.number().integer().min(30).max(320).required(),
  diastolic: import_joi.default.number().integer().min(15).less(import_joi.default.ref("systolic")).required(),
  oxygen: import_joi.default.number().integer().min(1).max(100).required(),
  weight: import_joi.default.number().min(0.2).max(600).precision(2).required()
}).required();
const schemas = {
  list: import_joi.default.object({}),
  create: import_joi.default.object({
    name: text(),
    city: text(),
    currency: import_joi.default.string().valid(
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
    ).required()
  }),
  snapshot: import_joi.default.object({}),
  invite: import_joi.default.object({
    username: text(100),
    permission: import_joi.default.string().valid("manager", "care").required()
  }),
  remove: import_joi.default.object({ id: uuid }),
  request: import_joi.default.object({ doctor: uuid, reason: text(500), phone }),
  document: import_joi.default.object({ id: uuid }),
  review: import_joi.default.object({
    id: uuid,
    hash: import_joi.default.string().hex().length(64).required(),
    state: import_joi.default.string().valid("approved", "rejected").required()
  }),
  submit: import_joi.default.object({
    name: text(),
    specialty: text(),
    document: import_joi.default.string().base64().max(14e5).required()
  }),
  issue: import_joi.default.object({ id: uuid }),
  revoke: import_joi.default.object({ id: uuid }),
  accept: import_joi.default.object({ token: text(1200) }),
  follow: import_joi.default.object({ token: text(1200) })
};
const operations = {
  patient: import_joi.default.object({ name: text(), phone, number: text(48) }),
  bed: import_joi.default.object({ name: text(48), service: text() }),
  stay: import_joi.default.object({ bed: uuid }),
  discharge: import_joi.default.object({}),
  stock: import_joi.default.object({ name: text(), quantity: count, threshold: count }),
  adjust: import_joi.default.object({ quantity: count }),
  out: import_joi.default.object({ quantity: count.min(1) }),
  visit: visit.keys({ tele: uuid.optional() }),
  correct: visit,
  receipt: import_joi.default.object({
    amount: count.min(1).max(1e8),
    method: import_joi.default.string().valid("esp\xE8ces", "carte", "virement", "ch\xE8que").required(),
    label: text()
  }),
  invoice: import_joi.default.object({ amount: count.min(1).max(1e8), label: text() }),
  schedule: import_joi.default.object({
    slot: import_joi.default.string().isoDate().required(),
    channel: import_joi.default.string().valid("WhatsApp", "t\xE9l\xE9phone").required()
  }),
  report: import_joi.default.object({})
};
for (const [kind, body] of Object.entries(operations)) {
  schemas["sync:" + kind] = import_joi.default.object({
    op: uuid,
    id: uuid,
    kind: import_joi.default.valid(kind).required(),
    body: body.required(),
    ...["stay", "visit", "receipt", "invoice", "out"].includes(kind) ? { parent: uuid } : {},
    ...["correct", "adjust", "out", "discharge", "schedule"].includes(kind) ? { version: count.min(1) } : {},
    ...["adjust", "correct", "report"].includes(kind) ? { reason: text(500) } : {}
  });
}
function key() {
  return (0, import_node_crypto.createHmac)("sha256", process.env.JWT_SECRET).update("santeconnect/centre-links/v1").digest();
}
function sign(g) {
  return import_jsonwebtoken.default.sign(
    {
      id: g.id,
      centre: g.centre,
      exp: Math.floor(Date.parse(g.expires) / 1e3)
    },
    key(),
    {
      algorithm: "HS256",
      audience: g.kind,
      subject: g.subject,
      issuer: "santeconnect-centres"
    }
  );
}
function verify(token, actor, purpose) {
  const payload = import_jsonwebtoken.default.verify(token, key(), {
    algorithms: ["HS256"],
    issuer: "santeconnect-centres",
    audience: purpose,
    subject: actor
  });
  if (typeof payload === "string" || !payload.exp || uuid.validate(payload.centre).error || uuid.validate(payload.id).error)
    throw Error();
  return { centre: payload.centre, id: payload.id };
}
router.use((_req, res, next) => {
  res.set("Cache-Control", "private, no-store");
  next();
}, requireAuth);
router.post("/:action", async (req, res) => {
  const actor = req.user.sub;
  const action = req.params.action;
  const input = req.body;
  if (!input || typeof input !== "object" || Array.isArray(input))
    return res.status(400).json({ error: "Requ\xEAte incorrecte." });
  const { centre, ...fields } = input;
  const schemaKey = action === "sync" && typeof fields.kind === "string" ? "sync:" + fields.kind : action === "sync" ? "" : action;
  const schema = Object.hasOwn(schemas, schemaKey) ? schemas[schemaKey] : null;
  if (!schema || (["list", "create", "accept", "follow"].includes(action) ? centre !== void 0 : uuid.validate(centre).error))
    return res.status(400).json({ error: "Op\xE9ration ou centre invalide." });
  const { value, error } = schema.validate(fields, {
    convert: false,
    allowUnknown: false
  });
  if (error) {
    if (action === "sync" && db && !uuid.validate(fields.op).error && !uuid.validate(fields.id).error) {
      try {
        const recorded = await db.rpc("sc_workspace", {
          a: actor,
          c: centre,
          action: "invalid",
          d: { id: fields.id, op: fields.op }
        });
        if (recorded.error) throw Error();
      } catch {
        return res.status(503).json({ error: "Journal indisponible." });
      }
    }
    return res.status(400).json({ error: "Champ invalide \xB7 " + error.details[0].path.join(".") });
  }
  if (action === "submit" && !Buffer.from(value.document, "base64").subarray(0, 5).equals(Buffer.from("%PDF-")))
    return res.status(400).json({ error: "Document PDF requis." });
  if (action === "sync" && value.kind === "schedule") {
    const slot = Date.parse(value.body.slot);
    if (!Number.isFinite(slot) || slot % 18e5 !== 0)
      return res.status(400).json({ error: "Cr\xE9neau de 30 minutes requis." });
    value.body.slot = new Date(slot).toISOString();
  }
  let site = centre ?? null;
  let payload = value;
  if (action === "accept" || action === "follow") {
    try {
      const claims = verify(
        value.token,
        actor,
        action === "accept" ? "invite" : "follow"
      );
      site = claims.centre;
      payload = { id: claims.id };
    } catch {
      return res.status(403).json({ error: "Lien invalide, expir\xE9 ou destin\xE9 \xE0 un autre compte." });
    }
  }
  try {
    if (!db) throw Error();
    const result = await db.rpc("sc_workspace", {
      a: actor,
      c: site,
      action,
      d: payload
    });
    if (result.error || !result.data) throw Error();
    const data = result.data;
    if (data.error)
      return res.status(data.ok === false ? 409 : 403).json({ error: data.error });
    if (action === "issue" || action === "invite")
      return res.json({ token: sign(data), expires: data.expires });
    return res.json(data);
  } catch {
    return res.status(503).json({ error: "Le service Centre est momentan\xE9ment indisponible." });
  }
});
module.exports = router;
