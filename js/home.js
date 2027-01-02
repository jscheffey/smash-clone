// The front page (index.html). It is a page of plain links and works without any of this, which adds the films
// (title.js), the arrow keys and the pads, the sound, and a word at the door if this browser can't show the game.
import { UI_KEYS } from './config.js';
import { ARROWS, moveFocus, padWay } from './focus.js';
import { Gamepads } from './gamepad.js';
import { InputState } from './input.js';
import { Music } from './music.js';
import { Sound, menuSounds } from './sound.js';
import { createTitle } from './title.js';
import { TROUBLE, hasGraphics } from './trouble.js';

const title = document.querySelector('.title');
createTitle(title);

// ---- Getting about -------------------------------------------------------------------------------

const links = () => [...title.querySelectorAll('a')].filter((a) => a.offsetParent);
/** Both stages fill the window, one over the other: what tells them apart is where their names are. */
const middle = (a) => {
  const r = (a.querySelector('.stage-name') ?? a).getBoundingClientRect();
  return [r.left + r.width / 2, r.top + r.height / 2];
};
const go = (way) => moveFocus(links(), ...way, middle);

const sound = new Sound();
sound.attach();
menuSounds(sound);
addEventListener('load', () => sound.bank.load(['common']));
const music = new Music(sound);

addEventListener('keydown', (e) => {
  if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
  if (ARROWS[e.code]) go(ARROWS[e.code]);
  else if (e.code === 'Space' || e.code === 'KeyJ') document.activeElement.click(); // (Enter does by itself)
  else if (UI_KEYS.mute.includes(e.code)) sound.setMuted(!sound.muted);
  else if (UI_KEYS.music.includes(e.code)) music.setEnabled(!music.enabled);
  else return;
  e.preventDefault();
});

const pads = new Gamepads([new InputState(), new InputState()]);
(function every() {
  requestAnimationFrame(every);
  for (const e of pads.poll()) {
    const way = padWay(e);
    if (way) go(way);
    else if (e.attack || e.start) document.activeElement.click();
  }
  music.update('menu'); // (it starts once there has been a key or a click: no browser lets it before)
})();

// Enter starts the first of them, until something else is chosen. (A phone has no use for it, and would show it.)
if (!matchMedia('(pointer: coarse)').matches) links()[0]?.focus({ preventScroll: true });

// ---- Whether there is any point ------------------------------------------------------------------

setTimeout(() => {
  if (hasGraphics()) return;
  const note = title.querySelector('.title-note');
  note.textContent = TROUBLE.graphics;
  note.hidden = false;
  title.classList.add('cannot');
}, 400); // (the pictures first)
