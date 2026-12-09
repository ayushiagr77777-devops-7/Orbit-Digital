// Proves live updates work end to end against a running API (default: local stack).
//   node scripts/ws-check.mjs
import { createClient } from 'graphql-ws';
import WebSocket from 'ws';

const HTTP = process.env.API_URL ?? 'http://localhost:4000';
const WS = HTTP.replace(/^http/, 'ws') + '/graphql';
const TOKEN = process.env.ADMIN_TOKEN ?? 'local-admin-token-change-me';

const gql = async (query, variables) =>
  (
    await fetch(`${HTTP}/graphql`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ query, variables }),
    })
  ).json();

const collect = (client, query, n, ms = 8000) =>
  new Promise((resolve, reject) => {
    const got = [];
    const t = setTimeout(() => reject(new Error(`timeout, got ${JSON.stringify(got)}`)), ms);
    client.subscribe(
      { query },
      {
        next: (m) => {
          got.push(m);
          if (got.length >= n) {
            clearTimeout(t);
            resolve(got);
          }
        },
        error: (e) => {
          clearTimeout(t);
          reject(e);
        },
        complete: () => {},
      },
    );
  });

const shopper = createClient({ url: WS, webSocketImpl: WebSocket });
const admin = createClient({
  url: WS,
  webSocketImpl: WebSocket,
  connectionParams: { adminToken: TOKEN },
});

const products = (await gql('{ products(category: SMART_HOME) { id name stock } }')).data.products;
const p = products.find((x) => x.name.includes('LumaBulb'));
console.log(`before: ${p.name} stock=${p.stock}`);

const stockP = collect(
  shopper,
  'subscription { stockUpdated { name stock isSoldOut isLowStock } }',
  1,
);
const orderP = collect(
  admin,
  'subscription { orderPlaced { id email total lines { quantity product { name } } } }',
  1,
);
// A refused subscription arrives as one message holding only errors, with no data.
const unauthP = collect(shopper, 'subscription { orderPlaced { id } }', 1).then(
  ([m]) =>
    m.errors && !m.data ? `refused (${m.errors[0].extensions.code})` : 'UNEXPECTEDLY ALLOWED',
  (e) => `refused (${e?.message ?? 'closed'})`,
);
await new Promise((r) => setTimeout(r, 500));

const r = await gql('mutation($i:CheckoutInput!){checkout(input:$i){status}}', {
  i: {
    email: 'ws@example.com',
    idempotencyKey: `ws-check-${Date.now()}-0001`,
    lines: [{ productId: p.id, quantity: 1 }],
  },
});
console.log('checkout:', r.data.checkout.status);
console.log('shopper saw stockUpdated  :', JSON.stringify((await stockP)[0].data.stockUpdated));
console.log('admin saw orderPlaced     :', JSON.stringify((await orderP)[0].data.orderPlaced));
console.log('shopper orderPlaced attempt:', await unauthP);
shopper.dispose();
admin.dispose();
