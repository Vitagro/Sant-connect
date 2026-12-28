const { test } = require('node:test');
const assert = require('node:assert/strict');
const express = require('express');
const { once } = require('node:events');
const { randomUUID } = require('node:crypto');

test('Professional checkout verifies the server quote, merchant capture and account ownership', async t => {
  const user = randomUUID();
  const quote = { id:randomUUID(), user_id:user, role:'medecin', months:1, cents:2350, order_id:null, paid_at:null };
  const order = { id:'PAYPALTESTORDER', status:'PAYER_ACTION_REQUIRED',
    links:[{ rel:'payer-action', href:'https://www.paypal.com/checkoutnow?token=PAYPALTESTORDER' }] };
  let captures = 0;
  const trials = new Set();
  const realFetch = global.fetch;
  t.after(() => { global.fetch = realFetch; });
  Object.assign(process.env, { SUPABASE_URL:'https://database.invalid', SUPABASE_SERVICE_KEY:'test-only', JWT_SECRET:'test-only' });
  global.fetch = async (input, options) => {
    const url = new URL(input);
    const reply = body => Response.json(body);
    if (url.hostname === 'database.invalid') {
      const table = url.pathname.split('/').at(-1);
      if (table === 'users') return reply([{ role:'medecin', session_version:0 }]);
      if (table === 'professional_trials') {
        if (options.method === 'POST') {
          const entry = JSON.parse(options.body);
          assert.equal(entry.role, 'medecin');
          if (trials.has(entry.user_id)) return Response.json({code:'23505'}, {status:409});
          trials.add(entry.user_id);
          return new Response(null, {status:201});
        }
        return reply(trials.has(url.searchParams.get('user_id').slice(3)) ? [{completed_at:'2026-12-28'}] : []);
      }
      assert.equal(table, 'professional_subscriptions');
      const params = url.searchParams;
      if (params.has('user_id') && params.get('user_id') !== 'eq.' + user) return reply([]);
      if (options.method === 'PATCH') Object.assign(quote, JSON.parse(options.body));
      return reply([quote]);
    }
    assert.equal(url.hostname, 'api-m.paypal.com');
    if (url.pathname === '/v1/oauth2/token') return reply({ access_token:'test' });
    if (url.pathname.endsWith('/capture')) {
      captures++;
      assert.equal(options.headers['PayPal-Request-Id'], 'capture-' + quote.id);
      order.status = 'COMPLETED';
      order.purchase_units[0].payments = { captures:[{ id:'CAPTURE1', status:'COMPLETED',
        amount:{ currency_code:'EUR', value:'23.50' }, create_time:'2026-01-31T12:00:00Z' }] };
    } else if (options.method === 'POST') {
      assert.equal(options.headers['PayPal-Request-Id'], quote.id);
      order.purchase_units = JSON.parse(options.body).purchase_units;
      assert.deepEqual(order.purchase_units[0].amount, { currency_code:'EUR', value:'23.50' });
    }
    return reply(order);
  };
  const app = express();
  app.use(express.json());
  app.use(require('../lib/subscriptions'));
  const server = app.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  const { signToken } = require('../lib/auth');
  const post = (path, id = user, token = order.id) => realFetch('http://127.0.0.1:' + server.address().port + path, {
    method:'POST', headers:{ Authorization:'Bearer ' + signToken({id, role:'medecin'}), 'Content-Type':'application/json' },
    body:JSON.stringify({quoteId:quote.id, token, cents:1}),
  });
  assert.equal((await post('/checkout')).status, 503);
  const trial = (body, id = user) => realFetch('http://127.0.0.1:' + server.address().port + '/trial', {
    method:body ? 'POST' : 'GET',
    headers:{Authorization:'Bearer ' + signToken({id, role:'medecin'}), 'Content-Type':'application/json'},
    body:body && JSON.stringify(body),
  });
  assert.equal((await trial({role:'labo'})).status, 400);
  assert.equal((await (await trial()).json()).used, false);
  assert.equal((await trial({})).status, 201);
  assert.equal((await trial({})).status, 409);
  assert.equal((await (await trial()).json()).used, true);
  assert.equal((await (await trial(null, randomUUID())).json()).used, false);
  Object.assign(process.env, { PAYPAL_MODE:'live', PAYPAL_CLIENT_ID:'test', PAYPAL_CLIENT_SECRET:'test' });
  assert.equal((await post('/checkout', randomUUID())).status, 409);
  assert.equal((await post('/quotes')).status, 403);
  assert.equal((await (await post('/checkout')).json()).url, order.links[0].href);
  assert.equal((await post('/confirm', user, 'WRONGTOKEN')).status, 409);
  assert.equal((await post('/confirm')).status, 409);
  order.status = 'APPROVED';
  order.purchase_units[0].amount.value = '0.01';
  assert.equal((await post('/confirm')).status, 409);
  assert.equal(captures, 0);
  order.purchase_units[0].amount.value = '23.50';
  const result = await (await post('/confirm')).json();
  assert.equal(result.quote.expires_at, '2026-02-28T12:00:00.000Z');
  assert.equal((await post('/confirm')).status, 200);
  assert.equal(captures, 1);
});
