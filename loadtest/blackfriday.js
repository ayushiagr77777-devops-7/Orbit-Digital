/* global __ENV */
// Orbit Digital Black Friday simulator (k6).
//
// Simulates the moment the sale opens: a crowd of shoppers hammering checkout on the
// doorbuster products, plus normal browsing traffic. At the end it prints how many
// checkouts succeeded and how many were rejected, then asks the reports service for
// saleSummary and checks that oversoldUnits is 0.
//
// Settings (all optional, passed with -e NAME=value):
//   BASE_URL     API address without /graphql. Default http://localhost:4000 (local stack).
//   ADMIN_TOKEN  Needed for the final oversell check and for RESET=1.
//   INTENSITY    smoke | small | medium | large. Default small. See PROFILES below.
//   RESET        1 = call resetDemo before the test so every run starts from full stock.
//
// See docs/loadtest.md for how to run it and what to watch.

import http from 'k6/http';
import { check, sleep } from 'k6';
import { Counter, Trend } from 'k6/metrics';
import exec from 'k6/execution';

const BASE_URL = (__ENV.BASE_URL || 'http://localhost:4000').replace(/\/$/, '');
const GRAPHQL = `${BASE_URL}/graphql`;
const ADMIN_TOKEN = __ENV.ADMIN_TOKEN || '';
const INTENSITY = __ENV.INTENSITY || 'small';

// Safe by default: "small" peaks at 30 checkouts a second for about 2 minutes.
// "large" is a real spike and will cost real money on AWS. Start small.
const PROFILES = {
  smoke: { checkoutRate: 5, browsers: 5, rampUp: '10s', hold: '20s' },
  small: { checkoutRate: 30, browsers: 20, rampUp: '30s', hold: '90s' },
  medium: { checkoutRate: 150, browsers: 100, rampUp: '1m', hold: '3m' },
  large: { checkoutRate: 500, browsers: 300, rampUp: '2m', hold: '5m' },
};
const P = PROFILES[INTENSITY];
if (!P) throw new Error(`INTENSITY must be one of ${Object.keys(PROFILES).join(', ')}`);

const confirmed = new Counter('checkout_confirmed');
const rejected = new Counter('checkout_rejected');
const REASONS = [
  'SOLD_OUT',
  'INSUFFICIENT_STOCK',
  'LIMIT_EXCEEDED',
  'SALE_NOT_LIVE',
  'INVALID_PRODUCT',
];
const byReason = Object.fromEntries(
  REASONS.map((r) => [r, new Counter(`rejected_${r.toLowerCase()}`)]),
);
const duplicateReplays = new Counter('checkout_duplicate_replays');
const checkoutTime = new Trend('checkout_duration', true);

export const options = {
  scenarios: {
    // The rush: new checkout attempts arrive at a fixed rate, whatever the response time.
    doorbuster_rush: {
      executor: 'ramping-arrival-rate',
      exec: 'rush',
      startRate: 1,
      timeUnit: '1s',
      preAllocatedVUs: Math.ceil(P.checkoutRate / 2),
      maxVUs: P.checkoutRate * 4,
      stages: [
        { duration: P.rampUp, target: P.checkoutRate },
        { duration: P.hold, target: P.checkoutRate },
        { duration: '10s', target: 0 },
      ],
    },
    // Everyone else: looking around, opening products, checking the countdown.
    browsing: {
      executor: 'ramping-vus',
      exec: 'browse',
      startVUs: 1,
      stages: [
        { duration: P.rampUp, target: P.browsers },
        { duration: P.hold, target: P.browsers },
        { duration: '10s', target: 0 },
      ],
    },
  },
  thresholds: {
    // Rejections are answers (HTTP 200), so any HTTP failure is a real problem.
    http_req_failed: ['rate<0.01'],
    checkout_duration: ['p(95)<1500'],
    'http_req_duration{op:Products}': ['p(95)<800'],
    checks: ['rate>0.99'],
  },
  summaryTrendStats: ['avg', 'p(50)', 'p(95)', 'p(99)', 'max'],
};

function gql(query, variables, operationName, headers = {}) {
  return http.post(GRAPHQL, JSON.stringify({ query, variables, operationName }), {
    headers: { 'content-type': 'application/json', ...headers },
    tags: { op: operationName },
    timeout: '15s',
  });
}

const PRODUCTS = `query Products { products { id name stock maxPerCustomer isDoorbuster isSoldOut } }`;
const PRODUCT = `query ProductDetail($id: ID!) { product(id: $id) { id name stock currentPrice isSoldOut } }`;
const SALE = `query CurrentSale { currentSale { status serverTime } }`;
// Named "Checkout" like the web app, so per-operation metrics and alarms see this traffic.
const CHECKOUT = `mutation Checkout($input: CheckoutInput!) {
  checkout(input: $input) { status order { id } failedLines { reason } }
}`;

export function setup() {
  if (__ENV.RESET === '1') {
    if (!ADMIN_TOKEN) throw new Error('RESET=1 needs ADMIN_TOKEN');
    const r = gql('mutation ResetDemo { resetDemo }', {}, 'ResetDemo', {
      'x-admin-token': ADMIN_TOKEN,
    });
    check(r, { 'demo reset': (res) => res.json('data.resetDemo') === true });
  }
  const sale = gql(SALE, {}, 'CurrentSale').json('data.currentSale');
  if (!sale || sale.status !== 'LIVE') {
    console.warn(
      `Sale status is ${sale && sale.status}. Every checkout will be rejected with SALE_NOT_LIVE.`,
    );
  }
  const products = gql(PRODUCTS, {}, 'Products').json('data.products') || [];
  const doorbusters = products.filter((p) => p.isDoorbuster);
  if (doorbusters.length === 0) throw new Error(`No doorbuster products found at ${GRAPHQL}`);
  const startStock = doorbusters.reduce((n, p) => n + p.stock, 0);
  console.log(
    `Target ${GRAPHQL}, intensity ${INTENSITY}, ${doorbusters.length} doorbusters with ${startStock} units`,
  );
  return { doorbusters, all: products, startStock };
}

const pick = (list) => list[Math.floor(Math.random() * list.length)];

export function rush(data) {
  const iter = exec.scenario.iterationInTest;
  // About 1 in 10 shoppers are "bots" reusing an email, so the per-customer limit is hit.
  const email =
    iter % 10 === 0
      ? `bot${iter % 7}@example.com`
      : `shopper${iter}-${exec.vu.idInTest}@example.com`;
  const product = pick(data.doorbusters);
  const input = {
    email,
    idempotencyKey: `k6-${exec.vu.idInTest}-${iter}-${Date.now()}`,
    lines: [{ productId: product.id, quantity: 1 }],
  };

  const res = gql(CHECKOUT, { input }, 'Checkout');
  checkoutTime.add(res.timings.duration);
  const result = res.json('data.checkout');
  const ok = check(res, {
    'checkout answered': (r) => r.status === 200 && !!result,
  });
  if (!ok) return;
  if (result.status === 'CONFIRMED') confirmed.add(1);
  else {
    rejected.add(1);
    const reason = result.failedLines[0] && result.failedLines[0].reason;
    if (byReason[reason]) byReason[reason].add(1);
  }

  // Some shoppers double-click "Place order": same key again must return the SAME order.
  if (iter % 25 === 0 && result.status === 'CONFIRMED') {
    const again = gql(CHECKOUT, { input }, 'Checkout').json('data.checkout');
    check(again, {
      'duplicate returns the same order': (a) => a && a.order && a.order.id === result.order.id,
    });
    duplicateReplays.add(1);
  }
}

export function browse(data) {
  gql(PRODUCTS, {}, 'Products');
  sleep(Math.random() * 2 + 1);
  gql(PRODUCT, { id: pick(data.all).id }, 'ProductDetail');
  sleep(Math.random() * 2 + 1);
  gql(SALE, {}, 'CurrentSale');
  sleep(Math.random() * 3 + 2);
}

export function teardown(data) {
  if (!ADMIN_TOKEN) {
    console.warn('No ADMIN_TOKEN given, skipping the final oversell check.');
    return;
  }
  // Give the last writes a moment, then ask the reports service (Fargate in AWS).
  sleep(2);
  const s = gql(
    'query SaleSummary { saleSummary { totalOrders totalUnits soldOutProducts oversoldUnits } }',
    {},
    'SaleSummary',
    { 'x-admin-token': ADMIN_TOKEN },
  ).json('data.saleSummary');
  const products = gql(PRODUCTS, {}, 'Products').json('data.products') || [];
  const leftOnDoorbusters = products.filter((p) => p.isDoorbuster).reduce((n, p) => n + p.stock, 0);
  console.log(
    `\n==== Black Friday result ====\n` +
      `doorbuster units at start: ${data.startStock}, left now: ${leftOnDoorbusters}\n` +
      `saleSummary: ${JSON.stringify(s)}\n` +
      `oversoldUnits = ${s && s.oversoldUnits} ${s && s.oversoldUnits === 0 ? '(guarantee held)' : '(PROBLEM)'}\n`,
  );
  check(s, { 'oversoldUnits is 0': (x) => !!x && x.oversoldUnits === 0 });
  check(leftOnDoorbusters, { 'stock never negative': (n) => n >= 0 });
}

export function handleSummary(data) {
  const v = (name) => (data.metrics[name] ? data.metrics[name].values.count : 0);
  const p95 = data.metrics.checkout_duration
    ? Math.round(data.metrics.checkout_duration.values['p(95)'])
    : 0;
  const text =
    `\nCheckouts: ${v('checkout_confirmed')} confirmed, ${v('checkout_rejected')} rejected ` +
    `(sold out or limits, expected in a flash sale). Duplicate replays: ${v('checkout_duplicate_replays')}.\n` +
    `Rejections by reason: ${REASONS.map((r) => `${r} ${v(`rejected_${r.toLowerCase()}`)}`).join(', ')}.\n` +
    `Checkout p95: ${p95} ms. HTTP failure rate: ${(data.metrics.http_req_failed.values.rate * 100).toFixed(2)}%.\n`;
  return { stdout: text, 'loadtest/results/summary.json': JSON.stringify(data, null, 2) };
}
