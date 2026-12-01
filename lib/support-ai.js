const express = require('express');
const rateLimit = require('express-rate-limit');

const router = express.Router();
const siteOrigins = new Set(['https://santeconnect-vita.vercel.app', 'https://sante.vita-core.org']);
const instructions = `You are the SantéConnect product support assistant. Carry on a natural conversation in the user's language and use earlier turns to understand follow-up questions. Use concise answers. If you do not know, say so and suggest support.
You can explain the website only. Never diagnose, interpret a medical result, suggest treatment or give individualized medical, insurance or legal advice. For medical questions, direct the user to their clinician, and for urgent concerns tell them to contact local emergency services. Never solicit any patient, payment, account or identification data. You cannot access accounts, records, tools, external websites or take actions.
Product facts: The live appointment booking, directory and insurance workflow are configured for Morocco. The International page provides country selection, support and a fictional demo elsewhere. A visitor can continue without an account. Private features require signing in. Users can select a language on the sign-in screen. Demo videos support French, English, Spanish, Portuguese, Italian, German, Arabic and Darija. Android APK is on the Install page, and iPhone users can add it to the Home Screen in Safari. Human support: contact@vita-agro.com, WhatsApp +212647333456. Use only these facts when stating capabilities and never claim availability of regulated services beyond Morocco.`;

router.use(rateLimit({ windowMs: 10 * 60 * 1000, limit: 10, standardHeaders: true, legacyHeaders: false }));

router.post('/', async (req, res) => {
  res.set('Cache-Control', 'no-store');
  const origin = req.get('origin');
  if (!siteOrigins.has(origin) && origin !== 'https://' + req.get('host') && origin !== 'http://' + req.get('host')) {
    return res.sendStatus(403);
  }
  const history = req.body?.messages;
  if (req.body?.consent !== true || !Array.isArray(history) || !history.length || history.length > 7) {
    return res.sendStatus(400);
  }
  if (!history.every((item, i) =>
    item?.role === (i % 2 === 0 ? 'user' : 'assistant') &&
    typeof item.content === 'string' && item.content.trim() &&
    item.content.length <= (item.role === 'user' ? 450 : 1800)
  ) || history.at(-1).role !== 'user') return res.sendStatus(400);

  const runtimeToken = process.env.VERCEL === '1' ? req.get('x-vercel-oidc-token') : undefined;
  const token = process.env.AI_GATEWAY_API_KEY || runtimeToken || process.env.VERCEL_OIDC_TOKEN;
  if (!token) return res.sendStatus(503);
  try {
    const response = await fetch('https://ai-gateway.vercel.sh/v1/chat/completions', {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
      body: JSON.stringify({
        model: process.env.SUPPORT_AI_MODEL || 'openai/gpt-4.1-mini',
        messages: [{ role: 'system', content: instructions }, ...history.map(({ role, content }) => ({ role, content }))],
        max_tokens: 250,
        store: false,
      }),
      signal: AbortSignal.timeout(14000),
    });
    if (!response.ok) {
      console.warn('Support AI gateway response:', response.status);
      return res.sendStatus(response.status === 429 ? 429 : 503);
    }
    const answer = (await response.json()).choices?.[0]?.message?.content?.trim();
    if (!answer) return res.sendStatus(503);
    return res.json({ answer: answer.slice(0, 1800) });
  } catch {
    return res.sendStatus(503);
  }
});

module.exports = router;
