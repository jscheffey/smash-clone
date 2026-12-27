// The title's two big pictures: one moment of a fight on each 3D stage, stopped, with the camera
// going round it. Each is a film of the game itself (assets/title/, made by tools/titlefilm.js) that
// comes up over its own first picture once it can play, so the title doesn't wait for it. Which of
// the two the pointer or the keyboard is on, and the little the pictures give as the pointer moves.
// Cosmetic only: without any of this they are two plain links.

const PUSH = [16, 9]; // px the pictures move, either way, as the pointer crosses the window
const EASE = 0.07; // of what is left to go, each frame

export function createTitle(menuEl) {
  const title = menuEl.querySelector('.title');
  const stages = [...title.querySelectorAll('.stage')];
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const roomy = matchMedia('(min-width: 900px)'); // on a phone the still pictures will do
  const films = new Map();
  let shown = false;
  let frame = 0;
  const to = [0, 0];
  const at = [0, 0];

  const lead = (i) => (title.dataset.lead = i);
  // Pointing at something chooses it as the keys do, so that there is one choice at a time and Enter starts that. (Moved
  // there, not merely resting there as the title comes up.)
  title.addEventListener('pointermove', (e) => {
    const el = e.target.closest?.('a, button');
    if (e.pointerType !== 'mouse' || !el || !(e.movementX || e.movementY)) return;
    if (document.activeElement !== el) el.focus({ preventScroll: true });
    if (stages.includes(el)) lead(stages.indexOf(el));
  });
  stages.forEach((el, i) => {
    // (Focus from nowhere is the title coming up, or the window: neither leads until somebody chooses.)
    el.addEventListener('focus', (e) => e.relatedTarget && lead(i));
    el.addEventListener('click', () => {
      lead(i);
      title.classList.add('go');
    });
  });
  // (Back from a stage.)
  addEventListener('pageshow', () => {
    title.classList.remove('go');
    if (shown) play();
  });

  const moving = () => !calm.matches && roomy.matches && !navigator.connection?.saveData;

  function play() {
    for (const el of stages) {
      let film = films.get(el);
      if (!moving()) {
        film?.classList.remove('on');
        film?.pause();
        continue;
      }
      if (!film) {
        film = document.createElement('video');
        Object.assign(film, { muted: true, loop: true, playsInline: true, src: el.dataset.film });
        film.addEventListener('playing', () => film.classList.add('on'));
        el.querySelector('.stage-scene').append(film);
        films.set(el, film);
      }
      film.play().catch(() => {}); // (a browser that won't: the picture stays)
    }
  }

  function drift() {
    frame = 0;
    let left = 0;
    for (const i of [0, 1]) {
      at[i] += (to[i] - at[i]) * EASE;
      left = Math.max(left, Math.abs(to[i] - at[i]));
    }
    title.style.setProperty('--x', `${(-at[0] * PUSH[0]).toFixed(2)}px`);
    title.style.setProperty('--y', `${(-at[1] * PUSH[1]).toFixed(2)}px`);
    if (shown && left > 0.002) frame = requestAnimationFrame(drift);
  }
  menuEl.addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse' || calm.matches) return;
    to[0] = (e.clientX / innerWidth) * 2 - 1;
    to[1] = (e.clientY / innerHeight) * 2 - 1;
    frame ||= requestAnimationFrame(drift);
  });

  for (const q of [calm, roomy]) q.addEventListener('change', () => shown && play());

  return {
    /** The title has come up, or gone. */
    show(on) {
      if (on === shown) return;
      shown = on;
      if (!on) return films.forEach((film) => film.pause());
      delete title.dataset.lead;
      play();
    },
  };
}
