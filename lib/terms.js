const TERMS_VERSION = '2026-11-29';

function termsAcceptance(req, res, next) {
  if (req.body?.acceptTerms !== true || req.body?.termsVersion !== TERMS_VERSION) {
    return res.status(400).json({ error: 'Veuillez lire et accepter la version actuelle des conditions d’utilisation.' });
  }
  req.termsAcceptance = { terms_version: TERMS_VERSION, terms_accepted_at: new Date().toISOString() };
  next();
}

module.exports = { TERMS_VERSION, termsAcceptance };
