import { Router, Request, Response } from "express";
import Joi from "joi";
import jwt from "jsonwebtoken";
import { createHmac } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";

const { requireAuth } = require("../lib/auth");
const db: SupabaseClient | null = require("../lib/supabase").supabase;
const router = Router();
const uuid = Joi.string().guid({ version: "uuidv4" }).required();
const text = (max = 160) => Joi.string().trim().max(max).required();
const count = Joi.number().integer().min(0).max(1000000).required();
const phone = Joi.string()
  .pattern(/^\+?[0-9]{8,15}$/)
  .required();
const visit = Joi.object({
  diagnosis: text(3000),
  prescription: text(5000),
  exams: text(2000),
  temperature: Joi.number().min(25).max(45).precision(1).required(),
  pulse: Joi.number().integer().min(10).max(300).required(),
  systolic: Joi.number().integer().min(30).max(320).required(),
  diastolic: Joi.number()
    .integer()
    .min(15)
    .less(Joi.ref("systolic"))
    .required(),
  oxygen: Joi.number().integer().min(1).max(100).required(),
  weight: Joi.number().min(0.2).max(600).precision(2).required(),
}).required();
const schemas: Record<string, Joi.Schema> = {
  list: Joi.object({}),
  create: Joi.object({
    name: text(),
    city: text(),
    currency: Joi.string()
      .valid(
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
      )
      .required(),
  }),
  snapshot: Joi.object({}),
  invite: Joi.object({
    username: text(100),
    permission: Joi.string().valid("manager", "care").required(),
  }),
  remove: Joi.object({ id: uuid }),
  request: Joi.object({ doctor: uuid, reason: text(500), phone }),
  document: Joi.object({ id: uuid }),
  review: Joi.object({
    id: uuid,
    hash: Joi.string().hex().length(64).required(),
    state: Joi.string().valid("approved", "rejected").required(),
  }),
  submit: Joi.object({
    name: text(),
    specialty: text(),
    document: Joi.string().base64().max(1400000).required(),
  }),
  issue: Joi.object({ id: uuid }),
  revoke: Joi.object({ id: uuid }),
  accept: Joi.object({ token: text(1200) }),
  follow: Joi.object({ token: text(1200) }),
};
const operations: Record<string, Joi.Schema> = {
  patient: Joi.object({ name: text(), phone, number: text(48) }),
  bed: Joi.object({ name: text(48), service: text() }),
  stay: Joi.object({ bed: uuid }),
  discharge: Joi.object({}),
  stock: Joi.object({ name: text(), quantity: count, threshold: count }),
  adjust: Joi.object({ quantity: count }),
  out: Joi.object({ quantity: count.min(1) }),
  visit: visit.keys({ tele: uuid.optional() }),
  correct: visit,
  receipt: Joi.object({
    amount: count.min(1).max(100000000),
    method: Joi.string()
      .valid("espèces", "carte", "virement", "chèque")
      .required(),
    label: text(),
  }),
  invoice: Joi.object({ amount: count.min(1).max(100000000), label: text() }),
  schedule: Joi.object({
    slot: Joi.string().isoDate().required(),
    channel: Joi.string().valid("WhatsApp", "téléphone").required(),
  }),
  report: Joi.object({}),
};
for (const [kind, body] of Object.entries(operations)) {
  schemas["sync:" + kind] = Joi.object({
    op: uuid,
    id: uuid,
    kind: Joi.valid(kind).required(),
    body: body.required(),
    ...(["stay", "visit", "receipt", "invoice", "out"].includes(kind)
      ? { parent: uuid }
      : {}),
    ...(["correct", "adjust", "out", "discharge", "schedule"].includes(kind)
      ? { version: count.min(1) }
      : {}),
    ...(["adjust", "correct", "report"].includes(kind)
      ? { reason: text(500) }
      : {}),
  });
}
interface AccountRequest extends Request {
  user: { sub: string };
}
interface Grant {
  id: string;
  centre: string;
  subject: string;
  expires: string;
  kind: string;
}
function key() {
  return createHmac("sha256", process.env.JWT_SECRET!)
    .update("santeconnect/centre-links/v1")
    .digest();
}
function sign(g: Grant) {
  return jwt.sign(
    {
      id: g.id,
      centre: g.centre,
      exp: Math.floor(Date.parse(g.expires) / 1000),
    },
    key(),
    {
      algorithm: "HS256",
      audience: g.kind,
      subject: g.subject,
      issuer: "santeconnect-centres",
    },
  );
}
function verify(token: string, actor: string, purpose: string) {
  const payload = jwt.verify(token, key(), {
    algorithms: ["HS256"],
    issuer: "santeconnect-centres",
    audience: purpose,
    subject: actor,
  });
  if (
    typeof payload === "string" ||
    !payload.exp ||
    uuid.validate(payload.centre).error ||
    uuid.validate(payload.id).error
  )
    throw Error();
  return { centre: payload.centre, id: payload.id };
}
router.use((_req, res, next) => {
  res.set("Cache-Control", "private, no-store");
  next();
}, requireAuth);
router.post("/:action", async (req: Request, res: Response) => {
  const actor = (req as AccountRequest).user.sub;
  const action = req.params.action;
  const input = req.body;
  if (!input || typeof input !== "object" || Array.isArray(input))
    return res.status(400).json({ error: "Requête incorrecte." });
  const { centre, ...fields } = input;
  const schemaKey =
    action === "sync" && typeof fields.kind === "string"
      ? "sync:" + fields.kind
      : action === "sync"
        ? ""
        : action;
  const schema = Object.hasOwn(schemas, schemaKey) ? schemas[schemaKey] : null;
  if (
    !schema ||
    (["list", "create", "accept", "follow"].includes(action)
      ? centre !== undefined
      : uuid.validate(centre).error)
  )
    return res.status(400).json({ error: "Opération ou centre invalide." });
  const { value, error } = schema.validate(fields, {
    convert: false,
    allowUnknown: false,
  });
  if (error) {
    if (
      action === "sync" &&
      db &&
      !uuid.validate(fields.op).error &&
      !uuid.validate(fields.id).error
    ) {
      try {
        const recorded = await db.rpc("sc_workspace", {
          a: actor,
          c: centre,
          action: "invalid",
          d: { id: fields.id, op: fields.op },
        });
        if (recorded.error) throw Error();
      } catch {
        return res.status(503).json({ error: "Journal indisponible." });
      }
    }
    return res
      .status(400)
      .json({ error: "Champ invalide · " + error.details[0].path.join(".") });
  }
  if (
    action === "submit" &&
    !Buffer.from(value.document, "base64")
      .subarray(0, 5)
      .equals(Buffer.from("%PDF-"))
  )
    return res.status(400).json({ error: "Document PDF requis." });
  if (action === "sync" && value.kind === "schedule") {
    const slot = Date.parse(value.body.slot);
    if (!Number.isFinite(slot) || slot % 1800000 !== 0)
      return res.status(400).json({ error: "Créneau de 30 minutes requis." });
    value.body.slot = new Date(slot).toISOString();
  }
  let site = centre ?? null;
  let payload = value;
  if (action === "accept" || action === "follow") {
    try {
      const claims = verify(
        value.token,
        actor,
        action === "accept" ? "invite" : "follow",
      );
      site = claims.centre;
      payload = { id: claims.id };
    } catch {
      return res
        .status(403)
        .json({ error: "Lien invalide, expiré ou destiné à un autre compte." });
    }
  }
  try {
    if (!db) throw Error();
    const result = await db.rpc("sc_workspace", {
      a: actor,
      c: site,
      action,
      d: payload,
    });
    if (result.error || !result.data) throw Error();
    const data = result.data;
    if (data.error)
      return res
        .status(data.ok === false ? 409 : 403)
        .json({ error: data.error });
    if (action === "issue" || action === "invite")
      return res.json({ token: sign(data), expires: data.expires });
    return res.json(data);
  } catch {
    return res
      .status(503)
      .json({ error: "Le service Centre est momentanément indisponible." });
  }
});
export = router;
