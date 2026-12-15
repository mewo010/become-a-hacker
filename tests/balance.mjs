/* Balance check: can a player go from $0 to the final job without deadlocking?
   Run: node tests/balance.mjs */
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const D = require('../js/data.js');

const lvl = (s, id) => s.up[id] || 0;
const label = (id, n) => {
  const u = D.UPGRADES[id];
  return u.unit === 'Lv' ? `${u.name} Lv ${n}` : u.unit === 'Tier' ? `${u.name} Tier ${n}` : u.name;
};
function unlocked(s, t) {
  if (t.req.ALL) return D.UPGRADE_ORDER.every((id) => lvl(s, id) >= D.UPGRADES[id].max);
  return Object.keys(t.req).every((id) => lvl(s, id) >= t.req[id]);
}
function pay(s, t) {
  const full = Math.round(t.pay * (1 + 0.08 * lvl(s, 'cpu')));
  return s.done[t.id] ? Math.round(full * 0.35) : full;
}

const s = { money: 0, up: {}, done: {} };
const purchases = [];
const order = [];
let steps = 0;

function buyGreedy() {
  let bought = true;
  while (bought) {
    bought = false;
    for (const t of D.TARGETS) {
      if (s.done[t.id] || unlocked(s, t)) continue;
      const ids = t.req.ALL ? D.UPGRADE_ORDER : Object.keys(t.req);
      for (const id of ids) {
        const u = D.UPGRADES[id];
        const cur = lvl(s, id);
        if (cur >= u.max) continue;
        if (t.req.ALL ? false : cur >= t.req[id]) continue;
        while (lvl(s, id) < (t.req.ALL ? u.max : t.req[id])) {
          const c = u.costs[lvl(s, id)];
          if (s.money >= c) {
            s.money -= c;
            s.up[id] = lvl(s, id) + 1;
            purchases.push(`${label(id, s.up[id])} $${c}`);
            bought = true;
          } else break;
        }
      }
      if (unlocked(s, t)) break;
    }
  }
}

buyGreedy();
while (Object.keys(s.done).length < D.TARGETS.length) {
  steps++;
  if (steps > 500) { console.log('DEADLOCK at', JSON.stringify(s)); process.exit(1); }
  const open = D.TARGETS.filter((t) => !s.done[t.id] && unlocked(s, t));
  if (!open.length) {
    const before = purchases.length;
    buyGreedy();
    if (purchases.length === before) {
      console.log('DEADLOCK: no open jobs and nothing affordable.', JSON.stringify(s));
      process.exit(1);
    }
    continue;
  }
  open.sort((a, b) => pay(s, b) - pay(s, a));
  const t = open[0];
  const p = pay(s, t);
  s.money += p;
  const first = !s.done[t.id];
  s.done[t.id] = (s.done[t.id] || 0) + 1;
  order.push(`${t.name.padEnd(24)} $${String(p).padStart(6)} ${first ? '(first)' : '(repeat)'}  money=$${s.money}`);
  buyGreedy();
}

const totalCost = purchases.reduce((a, p) => a + Number(p.split('$')[1]), 0);
console.log(order.join('\n'));
console.log('\nPurchases:', purchases.length, 'upgrades, total $' + totalCost);
console.log(order.filter((l) => l.includes('(repeat)')).length, 'repeat jobs were needed.');
console.log('Final money: $' + s.money);
console.log('RESULT: winnable without deadlock. All', D.TARGETS.length, 'targets cleared.');
