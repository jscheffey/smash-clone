// KO clips (js/clip.js): the container pick and the clip size. Recording itself needs a browser.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CLIP, pickMime, clipSize } from '../js/clip.js';

test('pickMime prefers WebM, falls back to MP4 (Safari), else none', () => {
  assert.equal(pickMime(() => true), 'video/webm;codecs=vp9,opus');
  assert.equal(pickMime((m) => m.startsWith('video/mp4')), 'video/mp4;codecs=avc1,mp4a');
  assert.equal(pickMime(() => false), null);
});

test('clips are at most CLIP.width wide, keep the screen shape and have even sides', () => {
  const big = clipSize(2880, 1800);
  assert.equal(big.w, CLIP.width);
  assert.equal(big.h, 800);
  const small = clipSize(1001, 563);
  assert.deepEqual(small, { w: 1002, h: 564 });
  const odd = clipSize(3001, 1687);
  assert.ok(odd.w <= CLIP.width && odd.w % 2 === 0 && odd.h % 2 === 0);
});
