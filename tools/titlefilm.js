// Shoots the title's two pictures out of the game itself: one moment of a fight on each 3D stage, stopped, with the
// camera going round it. Run it again when the stages or the fighters change their looks.
//
//   python3 -m http.server 8000 &      (in the repo's root)
//   node tools/titlefilm.js [demolition|airport] [film|stills|cards] [quick]
//
// film: assets/title/<stage>.mp4, there and back again as a loop, and <stage>.jpg, its first picture. Ten minutes each
// without a graphics card. stills: <stage>-wide.jpg for the loading screen and assets/shots/preview-<stage>.jpg for
// shared links. cards: assets/shots/preview.jpg, the title itself. quick: small and jerky, for a look at the camera.
// Needs ffmpeg, and Playwright with its Chromium (NODE_PATH, if it is installed globally). Not part of the game.
import { spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const { chromium } = createRequire(import.meta.url)('playwright');
const SITE = process.env.SITE ?? 'http://127.0.0.1:8000';
const ASSETS = fileURLToPath(new URL('../assets/', import.meta.url));
const args = process.argv.slice(2);
const quick = args.includes('quick');
const LOOK = quick ? { size: [640, 540], steps: 45, fps: 10 } : { size: [1440, 1216], steps: 300, fps: 60 };

// `frame` of the match four CPUs play with `seed`. The camera swings round `pivot` [x, z] from `from` to `to`, each
// [x, y, z, what it looks at: x, y, z, degrees high]; `wide` is the same for the stills. `rubble`: which way the bits fly.
// `stage`: what is put right for the picture, run in the page with (view, game).
const MOMENTS = {
  demolition: {
    seed: 17,
    frame: 3283, // a drum has just gone up under three of them, with the Slugger's swing behind it
    rubble: 5,
    pivot: [195, 0],
    from: [-10, 16, 410, 186, 104, 0, 58],
    to: [235, 66, 420, 200, 108, 0, 58],
    wide: [40, 22, 415, 120, 96, 0, 52],
    stage(view, game) {
      // What hangs in front of it goes; whoever flew highest comes down into the picture, clear of the bits.
      for (const g of [view.pieces.load, view.pieces.sling]) g.traverse((o) => o.layers.set(9));
      view.pendant.draw = () => view.pendant.hide();
      const high = view.fighters.of(game.fighters[0], game);
      const draw = high.draw.bind(high);
      high.draw = (...a) => {
        draw(...a);
        high.root.position.x += 62;
        high.root.position.y -= 78;
      };
      // Lightning over the city, at its brightest.
      view.storm.flash({ side: 0.12, power: 0.46, seed: 23, from: [760, 3300, -4200], to: [480, 120, -4200], broad: 0.022 });
      view.storm.age = 1;
      view.draw(game, 1);
      const { x, y } = high.root.position;
      for (const b of view.debris.bodies) if (b.size && (b.now[0] - x) ** 2 + (b.now[1] - y) ** 2 < 62 * 62) Object.assign(b, { size: [0, 0, 0], drawn: false });
    },
  },
  airport: {
    seed: 3,
    frame: 4266, // over the clouds: one swing off the tail engine catches the other three
    rubble: 1,
    pivot: [20, 0],
    from: [-95, 100, 330, 12, 157, 0, 56],
    to: [195, 34, 312, -2, 160, 0, 60],
    wide: [30, 66, 380, -40, 160, 0, 52],
    stage() {},
  },
};

/** The page with that moment stopped in it. `window.shoot(camera)` draws it from there. */
async function open(browser, name, [width, height]) {
  const m = MOMENTS[name];
  const page = await browser.newPage({ viewport: { width, height } });
  page.on('pageerror', (e) => console.error(name, e.message));
  await page.goto(`${SITE}/${name}.html?mode=watch&seed=${m.seed}&mute&quality=high`);
  await page.waitForFunction(() => window.__demo, null, { timeout: 280000 });
  await page.addStyleTag({ content: 'body > *:not(canvas) { display: none !important; }' });
  await page.evaluate(({ frame, rubble, stage }) => {
    const demo = window.__demo;
    const { view } = demo;
    demo.loop.stop();
    let s = rubble; // bits fly the same way every time
    Math.random = () => {
      s = (s + 0x6d2b79f5) | 0;
      let t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    // Getting there needs no pictures.
    const gl = view.renderer.getContext();
    const draws = ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced'];
    for (const d of draws) gl[d] = () => {};
    while (demo.game.frame < frame) {
      demo.advance(1);
      if (demo.game.frame % 4 === 0 || demo.game.frame > frame - 6) demo.draw(1);
    }
    for (const d of draws) delete gl[d];
    // No rings under the fighters' feet, and none of them seen through what is in front.
    for (const v of view.fighters.views.values()) v.ring.material.visible = false;
    view.scene.traverse((o) => o.userData.hidden && (o.visible = false));
    new Function(`return ({ ${stage} }).stage`)()(view, demo.game);
    let at;
    view.placeCamera = function placeCamera() {
      const [x, y, z, tx, ty, tz, high] = at;
      this.camera.fov = high;
      this.camera.updateProjectionMatrix();
      this.camera.position.set(x, y, z);
      this.camera.lookAt(tx, ty, tz);
      this.camera.updateMatrixWorld();
      [this.scene.fog.near, this.scene.fog.far] = this.fog;
      this.world.look?.(0.8, 0.8);
      this.post.composite.uniforms.focus.value = Math.sqrt((x - tx) ** 2 + (y - ty) ** 2 + (z - tz) ** 2);
    };
    window.shoot = (camera) => {
      at = camera;
      demo.draw(1);
    };
  }, { frame: m.frame, rubble: m.rubble, stage: m.stage.toString() });
  return page;
}

/** Where the camera is, `u` of the way round. */
function swing({ from, to, pivot: [px, pz] }, u) {
  const mix = (a, b) => a + (b - a) * u;
  const polar = (c) => [Math.atan2(c[0] - px, c[2] - pz), Math.hypot(c[0] - px, c[2] - pz)];
  const [[a0, r0], [a1, r1]] = [polar(from), polar(to)];
  const [a, r] = [mix(a0, a1), mix(r0, r1)];
  return [px + Math.sin(a) * r, mix(from[1], to[1]), pz + Math.cos(a) * r, ...[3, 4, 5, 6].map((i) => mix(from[i], to[i]))];
}

const run = (...cmd) => {
  const made = spawnSync('ffmpeg', ['-y', '-loglevel', 'error', ...cmd], { stdio: 'inherit' });
  if (made.status) throw new Error('ffmpeg failed');
};

async function film(browser, name) {
  const { size, steps, fps } = LOOK;
  const page = await open(browser, name, size);
  const dir = mkdtempSync(join(tmpdir(), 'title-'));
  for (let k = 0; k <= steps; k++) {
    // It sets off gently and comes to rest at either end, so neither the turn nor the join of the loop shows.
    await page.evaluate((c) => window.shoot(c), swing(MOMENTS[name], (1 - Math.cos((Math.PI * k) / steps)) / 2));
    await page.screenshot({ path: join(dir, `${k}.jpg`), type: 'jpeg', quality: 95 });
    if (k % 30 === 0) console.log(name, k, 'of', steps);
  }
  await page.close();
  const order = [...Array(steps + 1).keys(), ...[...Array(steps - 1).keys()].map((k) => steps - 1 - k)];
  const list = join(dir, 'list.txt');
  writeFileSync(list, order.map((k) => `file '${join(dir, `${k}.jpg`)}'\nduration ${1 / fps}\n`).join(''));
  run('-f', 'concat', '-safe', '0', '-i', list,
    '-vf', `fps=${fps},scale=in_color_matrix=bt601:in_range=pc:out_color_matrix=bt709:out_range=tv,format=yuv420p`,
    '-c:v', 'libx264', '-preset', 'veryslow', '-crf', '26', '-profile:v', 'high',
    '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709',
    '-movflags', '+faststart', '-an', join(ASSETS, `title/${name}.mp4`));
  run('-i', join(dir, '0.jpg'), '-q:v', '4', join(ASSETS, `title/${name}.jpg`));
  rmSync(dir, { recursive: true });
}

async function stills(browser, name) {
  for (const [size, path] of [[[1920, 1080], `title/${name}-wide.jpg`], [[1200, 630], `shots/preview-${name}.jpg`]]) {
    const page = await open(browser, name, size);
    await page.evaluate((c) => window.shoot(c), MOMENTS[name].wide);
    await page.screenshot({ path: join(ASSETS, path), type: 'jpeg', quality: 82 });
    await page.close();
  }
}

/** The title itself, without its buttons. */
async function cards(browser) {
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
  await page.emulateMedia({ reducedMotion: 'reduce' }); // (the pictures, not the films)
  await page.goto(`${SITE}/index.html?mute`);
  await page.addStyleTag({ content: '.title { --bar: 0px; } .title-bar, .stage-name { display: none !important; } #menu .logo { top: 8vh; }' });
  await page.waitForTimeout(800);
  await page.screenshot({ path: join(ASSETS, 'shots/preview.jpg'), type: 'jpeg', quality: 84 });
}

mkdirSync(join(ASSETS, 'title'), { recursive: true });
const what = ['film', 'stills', 'cards'].filter((w) => args.includes(w));
const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
for (const w of what.length ? what : ['film', 'stills', 'cards']) {
  if (w === 'cards') await cards(browser);
  else for (const name of Object.keys(MOMENTS)) if (!args.some((a) => MOMENTS[a]) || args.includes(name)) await { film, stills }[w](browser, name);
}
await browser.close();
