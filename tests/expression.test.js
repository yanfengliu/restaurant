import test from 'node:test';
import assert from 'node:assert/strict';
import { createGame, tick } from '../src/engine.js';
import { articulation } from '../src/characters.js';
import { exchange, servicePlan } from '../src/serviceMotion.js';

test('a waiter and diner speak in turns within the actual reservation', () => {
  const game = createGame();
  tick(game, 8.75);
  const find = id => game.objects.find(o => o.id === id);
  const guest = game.guests[0], server = game.staff.find(person => person.guestId === guest.id);
  const diner = servicePlan(game, guest, find), waiter = servicePlan(game, server, find);
  assert.equal(waiter.exchange, server);
  assert.equal(diner.exchange, server);
  assert.equal(waiter.look, guest);
  assert.equal(diner.waiter, server);
  let firstVoice = 0, secondVoice = 0;
  for (let i = 0; i < 180; i++) {
    const a = exchange(i / 120, true), b = exchange(i / 120, false);
    assert.equal(a.words * b.words, 0);
    assert.equal(articulation({ conversation: a }, 0, 1), a.words);
    if (a.words > 0.1) firstVoice++;
    if (b.words > 0.1) secondVoice++;
  }
  assert.ok(firstVoice > 24 && secondVoice > 40);
  tick(game, 1);
  assert.ok(!servicePlan(game, guest, find).exchange);
  assert.ok(!servicePlan(game, server, find).exchange);
});

test('opening to bite leads the chew and ends before the next reach', () => {
  for (const action of ['sandwich', 'eat']) {
    const service = { meal: { interval: 3.6 }, action };
    const a = t => articulation(service, t, 1);
    assert.equal(a(0.25), 0);
    assert.ok(a(0.45) > 0.7 && a(0.45) > a(0.57));
    assert.ok(a(0.6) > 0 && a(0.68) > 0 && a(0.6) !== a(0.68));
    assert.equal(a(0.98), 0);
    assert.equal(articulation(service, 0.45, 0), 0);
  }
});

test('attention tracks guests and jobs without changing the underlying assignments', () => {
  const game = createGame();
  tick(game, 6);
  const find = id => game.objects.find(o => o.id === id);
  const server = game.staff.find(person => person.name === 'Sam');
  const before = JSON.stringify(game);
  assert.equal(servicePlan(game, server, find).watch, game.guests[0]);
  assert.equal(JSON.stringify(game), before);
  // At 37 seconds the first diner is more than halfway through the
  // meal and is a more relevant cue than a nearby colleague.
  tick(game, 31);
  const porter = game.staff.find(person => person.name === 'Jordan');
  assert.equal(servicePlan(game, porter, find).watch, game.guests[0]);
});
