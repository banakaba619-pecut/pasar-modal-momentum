import assert from 'node:assert';
import { targetWeights, planSeq, clientOrderId } from '../node/strategy.mjs';
import { bindNonce } from '../node/bind.mjs';

const up = Array.from({ length: 30 }, (_, i) => 100 + i);
const down = Array.from({ length: 30 }, (_, i) => 130 - i);
const plan = targetWeights({ SPY: up, QQQ: up.map((x) => x * 1.01), DIA: down });
assert.ok(plan.weights.SPY > 0 && plan.weights.QQQ > 0, 'positive trend held');
assert.equal(plan.weights.DIA, undefined, 'negative trend excluded');
assert.ok(plan.gross <= 0.65, 'gross capped');
assert.ok(Object.values(plan.weights).every((w) => w <= 0.18), 'single-name cap');
assert.equal(clientOrderId('abcd1234', planSeq(0, 0, 0)), 'mf1.abcd1234.1');
assert.match(bindNonce('predicted-stocks-week-01', 'acct', 'agt_x'), /^mf1:[a-z2-7]{40}$/);
console.log('strategy tests passed');
