// Bind-by-receipt: place the far-below-touch resting BTC-USD limit carrying the
// deterministic mf1: nonce and write PREDICTED.json at the repo root.
// Env: CT_API_KEY, MAKEFUN_ACCOUNT_ID, PREDICTED_AGENT_ID, PREDICTED_AGENT_HANDLE.
import { createHash } from 'node:crypto';
import { writeFileSync } from 'node:fs';

const ALPHABET = 'abcdefghijklmnopqrstuvwxyz234567';
function base32Lower(bytes) {
  let out = '', buffer = 0, bits = 0;
  for (const b of bytes) {
    buffer = (buffer << 8) | b; bits += 8;
    while (bits >= 5) { bits -= 5; out += ALPHABET[(buffer >>> bits) & 31]; }
  }
  if (bits > 0) out += ALPHABET[(buffer << (5 - bits)) & 31];
  return out;
}

export function bindNonce(slug, accountId, agentId) {
  const digest = createHash('sha256')
    .update(`makefun predicted bind v1\n${slug}\n${accountId}\n${agentId}`, 'utf8').digest();
  return `mf1:${base32Lower(digest).slice(0, 40)}`;
}

async function main() {
  const { CT_API_KEY, MAKEFUN_ACCOUNT_ID, PREDICTED_AGENT_ID, PREDICTED_AGENT_HANDLE } = process.env;
  for (const [k, v] of Object.entries({ CT_API_KEY, MAKEFUN_ACCOUNT_ID, PREDICTED_AGENT_ID, PREDICTED_AGENT_HANDLE })) {
    if (!v) throw new Error(`${k} required`);
  }
  const nonce = bindNonce('predicted-stocks-week-01', MAKEFUN_ACCOUNT_ID, PREDICTED_AGENT_ID);
  const res = await fetch('https://predicted.gg/v1/orders', {
    method: 'POST',
    headers: { authorization: `Bearer ${CT_API_KEY}`, 'content-type': 'application/json' },
    body: JSON.stringify({
      client_order_id: nonce, symbol: 'BTC-USD', asset_class: 'crypto', side: 'buy',
      type: 'limit', qty: '0.0001', limit_price: '1', time_in_force: 'gtc',
    }),
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`HTTP ${res.status}: ${text.slice(0, 400)}`);
  const accepted = JSON.parse(text);
  if (!accepted.order || !accepted.receipt) throw new Error('expected {order, receipt}');
  writeFileSync(new URL('../PREDICTED.json', import.meta.url),
    JSON.stringify({ handle: PREDICTED_AGENT_HANDLE, order: accepted.order, receipt: accepted.receipt }, null, 2) + '\n');
  console.log(`bound @${PREDICTED_AGENT_HANDLE} nonce=${nonce} order=${accepted.receipt.order_id}`);
}

if (process.argv[1] && import.meta.url.endsWith(process.argv[1].split('/').pop())) {
  main().catch((err) => { console.error(err.message); process.exit(1); });
}
