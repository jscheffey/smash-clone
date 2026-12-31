// What is heard (docs/sound.md): the recordings and their index, the sound book, who may cry
// out when, and whole matches listened to on paper (tools/listen.js). Whether it sounds good only ears can
// tell; here, that whatever is asked for exists, comes on time, isn't too much, and never touches the match.
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import test from 'node:test';

import { airportGame } from '../js/airport/match.js';
import { Bank, COMMON, STAGE, lateness } from '../js/bank.js';
import { CHARACTERS, MATCH, ROSTER } from '../js/config.js';
import { SITE_ROSTER, siteGame } from '../js/demolition/match.js';
import { FighterSound } from '../js/fightersound.js';
import { FOLEY, GATE, RUIN, SITE, foley } from '../js/foley.js';
import { Game } from '../js/game.js';
import { ROOMS, impulse } from '../js/room.js';
import { encodeSnapshot } from '../js/snapshot.js';
import { SOUNDBOOK, beatsOf, cuesOf, pageOf } from '../js/soundbook.js';
import { Sound } from '../js/sound.js';
import { CRIES, ROOM, VoiceDirector } from '../js/voices.js';
import { BANK, Ear, listen, together } from '../tools/listen.js';
import { CRY, eventName, moveName } from '../tools/soundnames.js';

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url));
const FOLDER = 'assets/sound/';
const { files } = BANK;
const has = (name) => {
  const [file, kind] = name.split('/');
  return !!files[file]?.[kind];
};
/** Whether a fighter with that voice can be heard making `name` (FighterSound.find, on paper). */
const finds = (voice, name) => (name.includes('/') ? has(name) : [voice, COMMON, STAGE].some((file) => has(`${file}/${name}`)));

/** Seconds in an MP3, by counting its frames (all of them are 44.1 kHz: 1152 samples each). */
function secondsOf(bytes) {
  const RATES = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320];
  let n = 0;
  let i = 0;
  while (i + 4 <= bytes.length) {
    assert.ok(bytes[i] === 0xff && (bytes[i + 1] & 0xfe) === 0xfa && ((bytes[i + 2] >> 2) & 3) === 0, `an MP3 frame at ${i}`);
    i += Math.floor((144000 * RATES[bytes[i + 2] >> 4]) / 44100) + ((bytes[i + 2] >> 1) & 1);
    n++;
  }
  return (n * 1152) / 44100;
}

// ---- The recordings ----

test('the index and the files are the same recordings', () => {
  const there = readdirSync(new URL(`../${FOLDER}`, import.meta.url)).sort();
  assert.deepEqual(there, [...Object.keys(files).map((name) => `${name}.mp3`), 'bank.json'].sort());
  let all = 0;
  for (const [name, kinds] of Object.entries(files)) {
    const bytes = read(`${FOLDER}${name}.mp3`);
    all += bytes.length;
    assert.ok(bytes.length < 700e3, `${name}: ${bytes.length} bytes to fetch before it is heard`);
    const long = secondsOf(bytes);
    const takes = Object.entries(kinds).flatMap(([kind, list]) => list.map((take) => [kind, ...take])).sort((a, b) => a[1] - b[1]);
    let free = BANK.mark + 0.02; // (the click it is lined up by comes first)
    for (const [kind, at, dur, loudest = 0] of takes) {
      assert.ok(at >= free, `${name}/${kind} begins at ${at}, in the middle of the one before it (${free})`);
      assert.ok(dur > 0.04 && loudest >= 0 && loudest < dur, `${name}/${kind}: ${dur} s, loudest at ${loudest}`);
      free = at + dur;
    }
    assert.ok(free <= long, `${name}: ${long} s of sound, and the index goes on to ${free}`);
  }
  assert.ok(all < 6e6, `${all} bytes in all`);
});

test('whose recordings they are is written down', () => {
  const credits = read('CREDITS.md').toString();
  for (const name of Object.keys(files)) assert.ok(credits.includes(`\`${name}.mp3\``), `${name}.mp3 in CREDITS.md`);
});

test('every fighter has a voice of its own, with every cry a fight can ask of it', () => {
  const voices = ROSTER.map((key) => CHARACTERS[key].voice);
  assert.equal(new Set(voices).size, ROSTER.length, 'nobody shares one');
  for (const key of ROSTER) {
    const { voice, moves } = CHARACTERS[key];
    const asked = new Set(['jump', 'light', 'heavy', 'heave', 'hurt', 'pain', 'dazed', 'fly', 'ko', 'taunt', 'laugh', 'brag', 'pick']);
    if (moves.super) asked.add('super');
    for (const id of Object.keys(moves)) {
      const cry = [pageOf(voice, id)?.cry ?? []].flat()[0];
      if (cry) asked.add(cry);
    }
    for (const kind of asked) assert.ok(has(`${voice}/cry-${kind}`), `${voice} can ${kind}`);
    for (const kind of ['jump', 'light', 'heavy', 'hurt', 'pain']) assert.ok(files[voice][`cry-${kind}`].length >= 3, `${voice}: ${kind} in three ways at least`);
  }
  for (const [name, kinds] of Object.entries(files)) {
    for (const kind of Object.keys(kinds)) if (kind.startsWith('cry-')) assert.ok(CRIES[kind.slice(4)], `${name}/${kind} is a cry of voices.js's`);
  }
});

test('whatever anything asks for by name has been recorded', () => {
  for (const [voice, page] of Object.entries(SOUNDBOOK)) {
    const names = [page.back, 'step', 'land', 'jump', ...(page.gone ?? []).map(([, name]) => name)];
    for (const id of new Set([...Object.keys(page.moves), ...Object.keys(page.acted ?? {}), ...Object.keys(CHARACTERS[voice].moves)])) {
      for (const move of [pageOf(voice, id), pageOf(voice, id, true)]) names.push(...[move.swing, move.lands, move.floor, move.while].flat(), ...(move.cues ?? []).map(([, name]) => name));
    }
    for (const name of names) if (name) assert.ok(finds(voice, name), `${voice} asks for ${name}`);
  }
  for (const [title, page] of Object.entries({ FOLEY, RUIN, SITE, GATE })) {
    for (const [key, list] of Object.entries(page)) for (const [name] of list) assert.ok(has(name), `${title} ${key} asks for ${name}`);
  }
  // Named in the code: sample('file', 'kind'), and the fighters' own (…, 'kind', …) for what happens to them.
  let found = 0;
  for (const path of ['js/sound.js', 'js/supersound.js', 'js/demolition/audio.js', 'js/airport/audio.js']) {
    for (const [, file, kind] of read(path).toString().matchAll(/(?:sample|bank\.has|bank\.take)\('(\w+)', '(\w+)'/g)) {
      found++;
      assert.ok(has(`${file}/${kind}`), `${path} asks for ${file}/${kind}`);
    }
  }
  const own = read('js/fightersound.js').toString();
  for (const [, name] of own.matchAll(/(?:own|a\.play|this\.play|a\.find)\((?:[^()']|\([^()]*\))*?'(\w+)'/g)) {
    found++;
    assert.ok(Object.keys(SOUNDBOOK).some((voice) => finds(voice, name)), `fightersound.js asks for ${name}`);
  }
  assert.ok(found > 60, `${found} names found in the code: is it still written the way this looks for?`);
});

// ---- The book ----

test('every move of every fighter sounds like something, on its own timing at either pace', () => {
  const games = [
    new Game({ lineup: ROSTER.slice(0, 4).map((character) => ({ kind: 'cpu', character: CHARACTERS[character] })) }),
    new Game({ lineup: ROSTER.slice(4).map((character) => ({ kind: 'cpu', character: CHARACTERS[character] })) }),
    siteGame({ pace: 'slower', seed: 1, lineup: SITE_ROSTER.slice(0, 4).map((character) => ({ kind: 'cpu', character: CHARACTERS[character] })) }),
    siteGame({ pace: 'slower', seed: 1, lineup: SITE_ROSTER.slice(1).map((character) => ({ kind: 'cpu', character: CHARACTERS[character] })) }),
  ];
  let retimed = 0;
  for (const game of games) {
    for (const f of game.fighters) {
      for (const [id, move] of Object.entries(f.moves)) {
        const what = `${f.p.voice} ${id}`;
        if (move.was) retimed++;
        if (/^(lift|setdown|hurl)/.test(id)) continue; // (what is carried there is heard by its events: foley.js)
        for (const acted of [false, true]) {
          const cues = cuesOf(f.p.voice, id, move, acted);
          assert.ok(cues.length > 0 || pageOf(f.p.voice, id, acted)?.lands, `${what} is silent`);
          const beats = beatsOf(move);
          for (const c of cues) {
            assert.ok(c.at >= 0 && c.at <= move.frames, `${what}: ${c.sound ?? c.cry} at ${c.at}, and the move is over by ${move.frames}`);
            assert.ok(c.moment === null || c.moment >= c.at, `${what}: ${c.sound ?? c.cry} is loudest before it begins`);
            if (c.sound) assert.ok(c.gain > 0 && c.gain < 3 && c.pitch > 0.3 && c.pitch < 3, `${what}: ${c.sound}`);
          }
          const swings = cues.filter((c) => c.sound && c.moment !== null);
          assert.ok(swings.every((c) => beats.includes(c.moment)), `${what}: a swing is loudest as it hits`);
          assert.deepEqual(cues, [...cues].sort((a, b) => a.at - b.at), `${what}: in order`);
        }
      }
    }
  }
  assert.ok(retimed > 50, 'the slower pace was looked at too');
});

test('what only their 3D models act out is heard only where those are what is seen', () => {
  const heard = (character, id, acted, juiced = false) => {
    const ear = new Ear();
    const fighters = new FighterSound(ear, () => 0);
    fighters.acted = acted;
    const game = siteGame({ pace: 'slower', seed: 1, countdownFrames: 0, lineup: [character, 'brawler'].map((c) => ({ kind: 'player', character: CHARACTERS[c] })) });
    const [f] = game.fighters;
    Object.assign(f, { y: f.y - 260, prevY: f.y - 260, groundId: null, state: 'air', vy: -8, juiceFrames: juiced ? 400 : 0 });
    f.startMove(id);
    for (let i = 0; f.moveId === id && i < 90; i++) {
      game.step([]);
      ear.ctx.currentTime += 1 / 60;
      fighters.step(game);
    }
    return new Set(ear.heard.map((h) => h.kind));
  };
  for (const [character, id, own] of [['kettle', 'uair', 'burst'], ['slugger', 'bair', 'gum'], ['napoleon', 'bair', 'neigh'], ['professor', 'bair', 'zap']]) {
    assert.ok(heard(character, id, true).has(own), `${character}: ${own}`);
    assert.ok(!heard(character, id, false).has(own), `${character}: no ${own} in the Classic game`);
  }
  assert.ok(!heard('slugger', 'bair', true, true).has('gum'), 'nor any gum through gritted teeth');
});

// ---- Who cries out ----

test('one mouth each: what matters more cuts in, what matters less waits', () => {
  const d = new VoiceDirector();
  assert.ok(d.may('a', 'light', 0, 0));
  d.said('a', 'light', 0, 0.5);
  assert.ok(!d.may('a', 'jump', 0.2, 0), 'not a hop in the middle of a shout');
  assert.ok(!d.may('a', 'light', 0.6, 0), 'out of breath');
  assert.ok(d.may('a', 'pain', 0.2, 0), 'a blow cuts it off');
  d.said('a', 'pain', 0.2, 0.6);
  assert.ok(!d.may('a', 'heavy', 0.5, 0) && !d.may('a', 'hurt', 0.5, 0), 'still busy with that');
  assert.ok(d.may('a', 'fly', 0.5, 0) && d.may('a', 'ko', 0.5, 0));
  assert.equal(d.busy('a', 0.5), CRIES.pain.rank);
  assert.equal(d.busy('a', 0.9), 0);
  assert.ok(d.may('a', 'light', 0.2 + CRIES.pain.rest + 0.7, 0));
  assert.ok(!d.may('a', 'light', 9, 0.99), 'not every time');
  d.said('a', 'fly', 10, 2);
  d.hush('a', 10.5);
  assert.equal(d.busy('a', 10.6), 0, 'cut short');
});

test('a fight has room for so many voices, and always for a scream', () => {
  const d = new VoiceDirector();
  for (let i = 0; i < ROOM.knocked; i++) d.said(`o${i}`, 'pain', 0, 1);
  for (const [kind, { rank }] of Object.entries(CRIES)) assert.equal(d.may('a', kind, 0.5, 0), rank >= CRIES.fly.rank, `${kind} with ${ROOM.knocked} others at it`);
  const one = new VoiceDirector();
  one.said('o', 'pain', 0, 1);
  assert.ok(!one.may('a', 'heavy', 0.5, 0) && one.may('a', 'hurt', 0.5, 0), 'what is knocked out of somebody needs less room');
  assert.ok(one.may('a', 'heavy', 1.1, 0), 'quiet again');
});

// ---- Fetching and choosing ----

test('files are lined up by their click, wherever a browser puts it', () => {
  const rate = 44100;
  const click = (at, loud = 0.8) => {
    const s = new Float32Array(rate / 2);
    for (let i = 0; i < 12; i++) s[Math.round(at * rate) + i] = loud * Math.sin((i + 1) / 2);
    s[Math.round(0.4 * rate)] = 1; // (a sound: nothing to do with it)
    return s;
  };
  for (const late of [0, 0.0251, 0.0506]) assert.ok(Math.abs(lateness(click(BANK.mark + late), rate, BANK.mark) - late) < 2e-4, `${late} s late`);
  assert.equal(lateness(click(BANK.mark, 0.05), rate, BANK.mark), 0, 'no click: as written');
  assert.equal(lateness(new Float32Array(10), rate, BANK.mark), 0);
});

test('never the same take twice running, and every one gets its turn', () => {
  const bank = new Bank();
  bank.index = { mark: 0.05, files: { x: { one: [[1, 0.5]], three: [[2, 0.5, 0.1], [3, 0.5, 0.2], [4, 0.5]] } } };
  assert.equal(bank.take('x', 'one', 0), null, 'not here yet');
  bank.files.set('x', { buffer: 'b', late: 0.025 });
  assert.deepEqual(bank.take('x', 'three', 0), { buffer: 'b', at: 2.025, dur: 0.5, loudest: 0.1 });
  let last = 2.025;
  const seen = new Set();
  for (let i = 0; i < 60; i++) {
    const { at } = bank.take('x', 'three', (i * 0.618) % 1);
    assert.notEqual(at, last);
    seen.add((last = at));
  }
  assert.equal(seen.size, 3);
  for (const dice of [0, 0.999]) assert.equal(bank.take('x', 'one', dice).at, 1.025, 'the only one there is');
  assert.equal(bank.take('x', 'none', 0), null);
  assert.equal(bank.take('y', 'one', 0), null);
});

test('what doesn\'t arrive stays silent, holds nothing else up, and is asked for again', async () => {
  const bank = new Bank();
  const asked = [];
  let broken = true;
  bank.fetch = async (name) => {
    asked.push(name);
    if (name === 'b' && broken) throw new Error('404');
    bank.files.set(name, {});
  };
  const done = [];
  await bank.load(['a', 'b', 'c'], (name) => done.push(name));
  assert.deepEqual([asked, done, [...bank.files.keys()]], [['a', 'b', 'c'], ['a', 'b', 'c'], ['a', 'c']]);
  broken = false;
  await Promise.all([bank.load(['a', 'b']), bank.load(['b', 'c'])]);
  assert.deepEqual([asked, [...bank.files.keys()]], [['a', 'b', 'c', 'b'], ['a', 'c', 'b']], 'once each, however many ask');
});

test('every place answers as loudly as every other, and dies away', () => {
  for (const [name, room] of Object.entries(ROOMS)) {
    const sides = impulse(room, 44100);
    const energy = sides.map((side) => side.reduce((sum, v) => sum + v * v, 0));
    assert.ok(sides.every((side) => side.every(Number.isFinite)), name);
    assert.ok(Math.abs((energy[0] + energy[1]) / 2 - 1) < 1e-3, `${name}: ${energy}`);
    assert.ok(Math.abs(energy[0] - energy[1]) < 0.5, `${name}: neither side has it all`);
    const end = sides[0].slice(-Math.round(sides[0].length / 10));
    assert.ok(Math.max(...end.map(Math.abs)) < 0.01 * Math.max(...sides[0].map(Math.abs)), `${name} dies away`);
    assert.deepEqual(impulse(room, 8000)[0], impulse(room, 8000)[0], 'the same every time');
  }
});

// ---- Playing ----

/** A Sound on an AudioContext that only writes down what it is told: made = [{ kind, ...what was set }]. */
function played() {
  const made = [];
  const param = (node, name) => {
    const log = (node[name] = { value: 0 });
    for (const how of ['setValueAtTime', 'linearRampToValueAtTime', 'exponentialRampToValueAtTime', 'cancelScheduledValues']) {
      log[how] = (...args) => {
        assert.ok(args.every((v) => Number.isFinite(v) && (how === 'setValueAtTime' || v >= 0)), `${node.kind}.${name}.${how}(${args})`);
        (log.calls ??= []).push([how, ...args]);
      };
    }
  };
  const node = (kind, ...params) => {
    const n = { kind, connect: (to) => to, start: (...args) => (n.started = args), stop: (at) => (n.stopped = at) };
    for (const p of params) param(n, p);
    made.push(n);
    return n;
  };
  const s = new Sound();
  Object.defineProperty(s, 'ready', { value: true });
  s.ctx = {
    currentTime: 5,
    createGain: () => node('gain', 'gain'),
    createBufferSource: () => node('source', 'playbackRate'),
    createBiquadFilter: () => node('filter', 'frequency', 'Q'),
    createStereoPanner: () => node('pan', 'pan'),
  };
  s.out = node('out');
  s.wet = node('wet');
  s.bank.index = BANK;
  for (const name of Object.keys(files)) s.bank.files.set(name, { buffer: name, late: 0.02 });
  made.length = 0;
  return { s, made };
}

test('a recording is loudest when it is meant to be', () => {
  const { s, made } = played();
  const moment = 0.1;
  for (let i = 0; i < 40; i++) {
    made.length = 0;
    const said = s.sample('slugger', 'big', { moment, vary: 0 });
    const src = made.find((n) => n.kind === 'source');
    const [start, from, dur] = src.started;
    const take = files.slugger.big.find(([at, d]) => from >= at + 0.02 - 1e-9 && from < at + 0.02 + d);
    const peak = start + (take[0] + 0.02 + take[2] - from);
    assert.ok(Math.abs(peak - (5 + moment)) < 1e-6 || from > take[0] + 0.02 + take[1] * 0.59, `loudest at ${peak}`);
    assert.ok(Math.abs(said.ends - (start + dur)) < 1e-9 && start >= 5);
    s.playing = [];
  }
});

test('left is left, and nothing broken gets through to the loudspeaker', () => {
  const { s, made } = played();
  s.look({ x: 100, w: 1000 });
  for (const [x, side] of [[-300, -1], [100, 0], [500, 1], [9e9, 1], [null, 0]]) {
    made.length = 0;
    assert.ok(s.sample('common', 'punch', { x }));
    assert.equal(Math.sign(made.find((n) => n.kind === 'pan')?.pan.value ?? 0), side, `x ${x}`);
    assert.ok(Math.abs(s.side(x)) < 0.7, 'and still to be heard in the other ear');
  }
  for (const gain of [0, -1, NaN, undefined * 2]) assert.equal(s.sample('common', 'punch', { gain }), null, `gain ${gain}`);
  assert.equal(s.sample('common', 'nothing of the kind'), null);
  assert.equal(s.sample('nobody', 'punch'), null);
});

test('one that goes round is over when it was asked to be, however it is bent', () => {
  const { s, made } = played();
  const said = s.sample('gate', 'jet', { long: 2.3, swell: 2, pitch: 0.4, glide: 2.4, vary: 0 });
  const src = made.find((n) => n.kind === 'source');
  assert.ok(src.loop && src.loopEnd > src.loopStart);
  assert.equal(said.ends, 7.3);
  assert.equal(src.stopped, 7.3);
  said.fade(0.2, { after: 0.1 });
  assert.ok(Math.abs(src.stopped - 5.31) < 1e-9, 'or sooner');
});

test('in a crowd the quiet ones are left out, not the loud ones', () => {
  const { s } = played();
  let quiet = 0;
  while (s.sample('common', 'scuff', { gain: 0.3 }) && quiet < 100) quiet++;
  assert.ok(quiet >= 20 && quiet < 60, `${quiet} at once`);
  assert.ok(s.sample('common', 'punch', { gain: 0.9 }));
  s.ctx.currentTime = 60;
  assert.ok(s.sample('common', 'scuff', { gain: 0.3 }), 'and it all comes back');
});

test('while nothing has arrived, and with a dummy, it leaves everything to the synthesised sounds', () => {
  const ear = new Ear();
  const fighters = new FighterSound(ear, ear.dice);
  const game = new Game({ characters: ['brawler', 'kettle'] });
  assert.ok(game.fighters[1].kind === 'dummy' || game.fighters[1].slot === 1);
  const here = ear.bank.files;
  ear.bank.files = new Map();
  fighters.step(game);
  const [a, b] = game.fighters;
  const events = [{ type: 'hit', id: b.id, by: a.id, x: 0, y: 0, strength: 25, damage: 14, pause: 8 }, { type: 'jump', id: a.id }, { type: 'land', id: a.id, speed: 9 }, { type: 'ko', id: b.id, x: 900, y: 0 }];
  for (const e of events) assert.equal(fighters.event(e), undefined, `${e.type} is sound.js's`);
  assert.equal(foley(ear, SITE, { type: 'break', kind: 'wall', x: 0 }), false);
  assert.equal(ear.heard.length, 0);
  ear.bank.files = here;
  b.kind = 'dummy';
  for (const e of events) fighters.event(e);
  assert.ok(ear.heard.length > 3, 'now they are');
  assert.ok(!ear.heard.some((h) => h.file === 'kettle' && h.kind.startsWith('cry-')), 'a dummy says nothing');
});

test('online play going over a step again is not heard again, nor is a knockout\'s bell in its replay', () => {
  const ear = new Ear();
  const fighters = new FighterSound(ear, () => 0);
  const game = new Game({ characters: ['slugger', 'brawler'] });
  while (game.phase === 'countdown') game.step([]);
  for (let i = 0; i < 25; i++) {
    game.step([{ attack: i === 0, attackHeld: false, dirX: 1, right: true }]);
    ear.ctx.currentTime += 1 / 60;
    fighters.step(game);
  }
  assert.ok(ear.heard.length > 0);
  const n = ear.heard.length;
  for (let i = 0; i < 5; i++) fighters.step(game);
  assert.equal(ear.heard.length, n);
  const bells = () => ear.heard.filter((h) => h.kind === 'bells').length;
  fighters.event({ type: 'gameover', winner: 'p1' });
  assert.equal(bells(), 1);
  fighters.step(Object.assign(Object.create(game), { fighters: game.fighters, frame: game.frame - 60, phase: 'play' })); // (as render.js shows it)
  fighters.event({ type: 'gameover', winner: 'p1' });
  assert.equal(bells(), 1);
});

// ---- Whole matches ----

const MATCHES = [
  ['classic', ['brawler', 'kettle'], 3],
  ['classic', ['pip', 'looks', 'slugger', 'napoleon'], 6],
  ['site', ['professor', 'slugger', 'napoleon', 'kettle'], 2],
  ['airport', ['brawler', 'professor', 'kettle', 'slugger'], 5],
];

for (const [place, characters, seed] of MATCHES) {
  test(`${place}, ${characters.join(' ')}: everybody is heard, and nobody too much`, () => {
    const { game, ear, seconds } = listen(place, characters, seed);
    assert.equal(game.phase, 'over', 'it was a whole match');
    const cries = ear.heard.filter((h) => h.kind.startsWith('cry-'));
    for (const voice of characters) {
      const n = cries.filter((h) => h.file === voice).length;
      const a = (60 * n) / seconds;
      assert.ok(n >= 3 && a < 32, `${voice} cries out ${a.toFixed(1)} times a minute`);
      assert.ok(ear.heard.filter((h) => h.file === voice && !h.kind.startsWith('cry-')).length > 5, `${voice} has things of its own`);
    }
    const [some, two = 0, three = 0] = together(cries, seconds);
    assert.ok(some > 0.25 && some < 0.75, `somebody is crying out ${Math.round(100 * some)}% of the time`);
    assert.ok(two < 0.3 && three < 0.05, `two at once ${Math.round(100 * two)}%, three ${Math.round(100 * three)}%`);
    for (const { file, kind, at, ends, how } of ear.heard) {
      assert.ok(at >= 0 && ends > at - 1e-9 && ends < at + 14, `${file}/${kind} from ${at} to ${ends}`);
      assert.ok(how.gain > 0 && how.gain < 4, `${file}/${kind}: gain ${how.gain}`);
    }
    // Not one after another out of the same mouth, either.
    for (const voice of characters) {
      const own = cries.filter((h) => h.file === voice).sort((p, q) => p.at - q.at);
      for (let i = 1; i < own.length; i++) assert.ok(own[i].at > own[i - 1].ends - 0.25, `${voice}: ${own[i].kind} over his own ${own[i - 1].kind}`);
    }
  });
}

test('listening never changes the match', () => {
  const options = (characters, seed) => ({ seed, lineup: characters.map((character) => ({ kind: 'cpu', character: CHARACTERS[character], level: 'normal' })) });
  const make = [
    () => siteGame({ pace: 'slower', ...options(['napoleon', 'professor', 'slugger'], 4) }),
    () => airportGame({ pace: 'slower', ...options(['kettle', 'brawler', 'professor'], 4) }),
    () => new Game({ ...MATCH, lineup: options(['looks', 'pip', 'napoleon'], 4).lineup, cpuSeed: 4, itemSeed: 4, items: true, stage: 'construction' }),
  ];
  for (const game of make) {
    const [heard, silent] = [game(), game()];
    const ear = new Ear();
    const fighters = new FighterSound(ear, ear.dice);
    for (let i = 0; i < 60 * 25; i++) {
      heard.step([]);
      silent.step([]);
      const before = i % 20 ? null : encodeSnapshot(heard.snapshot());
      ear.ctx.currentTime = i / 60;
      fighters.step(heard);
      ear.playEvents(heard.events);
      for (const e of heard.events) for (const page of [FOLEY, SITE, GATE]) foley(ear, page, e);
      if (before) assert.equal(encodeSnapshot(heard.snapshot()), before, `step ${i}`);
    }
    assert.ok(ear.heard.length > 50);
    assert.equal(encodeSnapshot(heard.snapshot()), encodeSnapshot(silent.snapshot()));
  }
});

test('the page with every sound on a button (tools/sounds.html) leaves nothing out', () => {
  for (const kind of Object.keys(CRIES)) assert.ok(CRY[kind], `cry-${kind}`);
  const events = [FOLEY, RUIN, SITE, GATE].flatMap(Object.keys);
  for (const key of events) assert.ok(eventName(key), key);
  // What a move turns into halfway is heard with the move itself.
  const later = new Set(['dspecialLand', 'superLand', 'stamps', 'headbutt', 'riposte']);
  for (const key of ROSTER) for (const id of Object.keys(CHARACTERS[key].moves)) assert.ok(moveName(key, id) || later.has(id), `${key} ${id}`);
});
