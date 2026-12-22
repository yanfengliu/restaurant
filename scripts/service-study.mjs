import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
// e.g. node scripts/service-study.mjs 64 960 --raw
// Run this same file against each checkout to compare paired seed records.
// The seed is set after starter creation, leaving the layout and roster fixed.
const count = Number(process.argv[2] ?? 64);
const horizon = Number(process.argv[3] ?? 450);
assert.ok(Number.isInteger(count) && count >= 2 && count <= 2048);
assert.ok(horizon >= 450 && horizon <= 86400 && Number.isInteger(horizon / 15));
const engineURL = new URL('../src/engine.js', import.meta.url);
const { createGame, tick, serialize, deserialize } = await import(engineURL);
const seeds = [0, 0xffffffff];
let x = 0x9e3779b9;
while (seeds.length < count) {
  x ^= x << 13; x ^= x >>> 17; x ^= x << 5;
  seeds.push(x >>> 0);
}
assert.equal(new Set(seeds).size, count);
function simulate(seed) {
  const initial = createGame();
  initial.seed = seed;
  const game = deserialize(serialize(initial));
  const units = new Map(initial.supplies.ware.map(unit => [unit.id, unit.type]));
  let firstPaid = 0, close = 0, exact = 0, walking = 0, station = 0, secondCleaning = 0, longest = 0;
  const pairs = new Map(), visits = new Map(), seenGuests = new Set();
  for (let i = 1; i <= horizon * 4; i++) {
    tick(game, 0.25);
    if (!firstPaid && game.stats.served) firstPaid = game.elapsed;
    for (const guest of game.guests) {
      if (!visits.has(guest.id)) {
        assert.ok(!seenGuests.has(guest.id), 'Guest ID was recycled');
        seenGuests.add(guest.id);
      }
    }
    visits.clear();
    for (const guest of game.guests) visits.set(guest.id, guest);
    if (game.staff.filter(w=>w.task==='cleaning'&&!w.blocked).length > 1) secondCleaning++;
    const people = [...game.staff, ...game.guests];
    for (let j=0; j<people.length; j++) for (let k=j+1; k<people.length; k++) {
      const a=people[j],b=people[k],delta = (a.x-b.x)**2+(a.z-b.z)**2;
      if (delta>=.48**2) continue;
      close++;
      if (delta<.001**2) exact++;
      if (a.path.length&&b.path.length) walking++;
      if (!a.path.length&&!b.path.length) station++;
      const key = a.id+'/'+b.id, old=pairs.get(key), n=old?.i===i-1?old.n+1:1; pairs.set(key,{i,n}); longest=Math.max(longest,n);
    }
    for(const item of game.supplies.ware) assert.equal(units.get(item.id),item.type);
    const broken = Object.values(game.supplies.wareLedger).reduce((n,u)=>n+u.broken,0);
    assert.equal(game.supplies.ware.length+broken,units.size);
    if (i % 60 === 0) {
      const saved=serialize(game);
      assert.equal(serialize(deserialize(saved)), saved);
    }
  }
  assert.equal(game.elapsed,horizon);
  assert.ok(game.stats.served <= seenGuests.size);
  return {seed,firstPaid,served:game.stats.served,lost:game.stats.lost,revenue:game.stats.revenue,cash:game.cash,
    arrived:seenGuests.size,broken:units.size-game.supplies.ware.length,close,exact,station,walking,secondCleaning,longest:longest*.25};
}
const results = seeds.map(simulate);
function distribution(rows) {
  const values = rows.slice().sort((a,b)=>a-b);
  const q=p=>values[Math.ceil(values.length*p)-1];
  return {min:values[0],p05:q(.05),p25:q(.25),p50:q(.5),p75:q(.75),p95:q(.95),max:values.at(-1),mean:+(values.reduce((a,b)=>a+b,0)/values.length).toFixed(3)};
}
const metrics = Object.fromEntries(Object.keys(results[0]).filter(s=>s!=='seed').map(key=>[key,distribution(results.map(r=>r[key]))]));
const details={count,horizon,engineSHA256:createHash('sha256').update(readFileSync(engineURL)).digest('hex'),metrics,
 slowest:results.find(r=>r.firstPaid===metrics.firstPaid.max),fewest:results.find(r=>r.served===metrics.served.min),longest:results.find(r=>r.longest===metrics.longest.max)};
console.log(JSON.stringify(details));
if(process.argv.includes('--raw'))console.log(JSON.stringify(results));
