const express = require('express');
const { requireAuth, isTeamRole } = require('./auth');
const { supabase } = require('./supabase');

const router = express.Router();

function rows(table) {
  return supabase.from(table).select('id', { count: 'exact', head: true });
}

function cabinetDay() {
  const fields = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Africa/Casablanca', year: 'numeric', month: '2-digit', day: '2-digit',
  }).formatToParts(new Date());
  const { year, month, day } = Object.fromEntries(fields.map(({ type, value }) => [type, value]));
  return [year, month, day].join('-');
}

function counters(user) {
  const { role, sub } = user;
  const queries = {};
  if (role === 'patient') {
    queries.appointments = rows('appointment_slots').eq('patient_id', sub)
      .eq('status', 'booked').gt('ends_at', new Date().toISOString());
    queries.insurance = rows('mutual_submissions').eq('sender_id', sub).is('acknowledged_at', null);
    queries.affiliations = rows('employment_verifications').eq('patient_id', sub).eq('status', 'pending');
  }
  if (['medecin', 'labo'].includes(role) || isTeamRole(role)) {
    queries.appointments = rows('appointment_slots').eq('doctor_id', isTeamRole(role) ? user.teamOwnerId : sub)
      .eq('local_day', cabinetDay()).eq('status', 'booked');
  }
  if (role === 'patient' || (user.careAuthorized && ['medecin', 'pharmacie', 'labo'].includes(role))) {
    queries.notifications = rows('care_notifications').eq('recipient_id', sub).is('read_at', null);
  }
  if (user.careAuthorized && ['pharmacie', 'labo'].includes(role)) {
    queries.requests = rows('care_requests').eq('provider_id', sub).eq('kind', role).in('status', ['sent', 'reviewed']);
  }
  if (role === 'assurance' && user.careAuthorized) {
    queries.insurance = rows('mutual_submissions').eq('recipient_id', sub)
      .not('released_at', 'is', null).is('acknowledged_at', null);
  }
  if (role === 'rh' && user.employerId) {
    queries.affiliations = rows('employment_verifications').eq('employer_id', user.employerId).eq('status', 'pending');
    queries.insurance = rows('mutual_submissions').eq('employer_id', user.employerId).is('released_at', null);
  }
  return queries;
}

router.get('/', (req, res, next) => {
  res.set('Cache-Control', 'no-store');
  next();
}, requireAuth, async (req, res) => {
  const result = {};
  const queries = Object.entries(counters(req.user));
  const settled = await Promise.allSettled(queries.map(([, query]) => query));
  for (const [index, entry] of settled.entries()) {
    if (entry.status === 'fulfilled' && !entry.value.error && Number.isInteger(entry.value.count)) {
      result[queries[index][0]] = entry.value.count;
    }
  }
  return res.json({ counts: result, partial: Object.keys(result).length !== queries.length });
});

module.exports = router;
