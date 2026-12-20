// Music (js/music.js): every track's patterns are well formed, notes come out where they should,
// the right track plays on each screen, and the loop speeds up through overtime.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { TRACKS, MUSIC, notesAt, trackFor, musicPace } from '../js/music.js';
import { Game } from '../js/game.js';
import { STAGE_KEYS } from '../js/stage.js';

test('every stage has a track, and every pattern is 16 steps of known letters', () => {
  for (const key of STAGE_KEYS) assert.ok(TRACKS[key], `no track for ${key}`);
  for (const [name, t] of Object.entries(TRACKS)) {
    assert.ok(t.bpm >= 80 && t.bpm <= 180, name);
    assert.ok(t.chords.length >= 1);
    for (const [root, chord] of t.chords) {
      assert.ok(Number.isInteger(root) && root >= 36 && root <= 60, `${name} root ${root}`);
      assert.equal(chord.length, 4);
    }
    const letters = { bass: /^[xo5.]{16}$/, arp: /^[0-7.]{16}$/, kick: /^[x.]{16}$/, snare: /^[x.]{16}$/, hat: /^[xo.]{16}$/ };
    for (const [voice, re] of Object.entries(letters)) {
      assert.ok(t[voice].length >= 1, `${name}.${voice}`);
      for (const p of t[voice]) assert.match(p, re, `${name}.${voice}`);
    }
  }
});

test('notesAt plays the bar\'s chord: bass on the root, arp tones above it', () => {
  const t = TRACKS.menu;
  const first = notesAt(t, 0);
  assert.deepEqual(first.find((n) => n.voice === 'bass'), { voice: 'bass', midi: t.chords[0][0] });
  assert.ok(first.some((n) => n.voice === 'kick'));
  // Bar 2's bass follows its own chord root.
  assert.equal(notesAt(t, 16).find((n) => n.voice === 'bass').midi, t.chords[1][0]);
  // Every pitched note stays in a sane range over a whole loop of every track.
  for (const tr of Object.values(TRACKS)) {
    for (let s = 0; s < 16 * tr.chords.length * 2; s++) {
      for (const n of notesAt(tr, s)) if (n.midi !== undefined) assert.ok(n.midi >= 36 && n.midi <= 96, `${n.voice} ${n.midi}`);
    }
  }
});

test('overtime fills the gaps with hats', () => {
  const t = TRACKS.arena;
  const hats = (hurry) => Array.from({ length: 16 }, (_, s) => notesAt(t, s, hurry)).flat().filter((n) => n.voice === 'hat').length;
  assert.ok(hats(true) > hats(false));
});

test('the stage track plays in a match, none over the KO replay or after GAME!, the menu track elsewhere', () => {
  const game = new Game({ stage: 'construction' });
  assert.equal(trackFor('match', game), 'construction');
  assert.equal(trackFor('match', new Game()), 'arena');
  assert.equal(trackFor('match', game, true), null);
  for (const screen of ['menu', 'select', 'results', 'online', 'gauntlet']) assert.equal(trackFor(screen, game), 'menu');
  game.phase = 'over';
  assert.equal(trackFor('match', game), null);
});

test('the loop speeds up when overtime starts and keeps speeding up as the zone closes', () => {
  const game = new Game({ stocks: 2, squeezeStart: 60, squeezeFrames: 120, squeezeMin: { left: -300, right: 300, top: -300, bottom: 300 } });
  game.clock = 30;
  assert.equal(musicPace(game), 1);
  game.clock = 60;
  assert.equal(musicPace(game), MUSIC.overtime);
  game.clock = 120;
  const mid = musicPace(game);
  assert.ok(mid > MUSIC.overtime && mid < MUSIC.overtimeMax);
  game.clock = 400;
  assert.equal(musicPace(game), MUSIC.overtimeMax);
  assert.equal(musicPace(null), 1);
});
