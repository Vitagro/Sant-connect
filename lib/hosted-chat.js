const express = require('express');
const rateLimit = require('express-rate-limit');
const router = express.Router();

router.get('/', (req, res) => {
  res.set('Cache-Control', 'no-store');
  res.json({ available: Boolean(process.env.GROQ_API_KEY) });
});

router.post('/', rateLimit({windowMs: 600000, limit: 8, standardHeaders: true, legacyHeaders: false}), async (req, res) => {
  res.set('Cache-Control', 'no-store');
  const host = req.get('host');
  if (!['https://' + host, 'http://' + host].includes(req.get('origin'))) return res.sendStatus(403);
  if (!process.env.GROQ_API_KEY) return res.sendStatus(503);
  const history = req.body?.messages;
  if (req.body?.consent !== true || !Array.isArray(history) || history.length < 1 || history.length > 7 ||
      history.length % 2 !== 1 || !history.every((item, index) =>
        item?.role === (index % 2 ? 'assistant' : 'user') && typeof item.content === 'string' &&
        item.content.trim() && item.content.length <= (index % 2 ? 1600 : 450))) return res.sendStatus(400);

  try {
    const upstream = await fetch('https://api.groq.com/openai/v1/chat/completions', {
      method: 'POST',
      headers: {Authorization: 'Bearer ' + process.env.GROQ_API_KEY, 'Content-Type': 'application/json'},
      body: JSON.stringify({
        model: 'openai/gpt-oss-20b',
        max_completion_tokens: 450,
        reasoning_effort: 'low',
        messages: [{role: 'system', content: 'Answer general questions in the user’s language. Do not request personal information, diagnose, interpret personal medical results or recommend treatment. Direct individual medical questions to a healthcare professional. You cannot access private records. SantéConnect offers live appointments and insurance in Morocco, a fictional international demo and an Android APK on its Install page. Never invent product capabilities.'}, ...history.map(({role, content}) => ({role, content}))],
      }),
      signal: AbortSignal.timeout(15000),
    });
    if (!upstream.ok) return res.sendStatus(upstream.status === 429 ? 429 : 503);
    const answer = (await upstream.json()).choices?.[0]?.message?.content;
    if (typeof answer !== 'string' || !answer.trim()) return res.sendStatus(503);
    return res.json({answer: answer.trim().slice(0, 1600)});
  } catch {
    return res.sendStatus(503);
  }
});

module.exports = router;
