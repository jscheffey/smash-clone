// Music (js/music.js): every track's patterns are well formed, and notes come out where they should.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { TRACKS, notesAt } from '../js/music.js';

test('the menus and both stages have a track, and every pattern is 16 steps of known letters', () => {
  const asked = ['demolition', 'airport'].map((place) => /music: '(\w+)'/.exec(readFileSync(new URL(`../js/${place}/venue.js`, import.meta.url), 'utf8'))[1]);
  assert.deepEqual(Object.keys(TRACKS).sort(), ['menu', ...asked].sort(), 'those and no others');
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
  const t = TRACKS.site;
  const hats = (hurry) => Array.from({ length: 16 }, (_, s) => notesAt(t, s, hurry)).flat().filter((n) => n.voice === 'hat').length;
  assert.ok(hats(true) > hats(false));
});
