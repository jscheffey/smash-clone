// Small pictures of the fighters' faces, for the score cards, the badge that points at whoever is
// off the screen, and the results. Each is taken once, from the fighter's own model, in the scene
// itself with only them and the lights in shot: so there is nothing new for the graphics card to
// build, and no picture files. Cosmetic only.

const SIZE = 192; // px, twice the largest they are shown
const ONLY = 1; // the layer that the camera for these sees
const FOV = 20;

// What of each is in the picture, as shares of their height: where its middle is, how tall it is,
// and how far round to the front the camera goes (radians).
const FACES = {
  brawler: { at: 0.83, tall: 0.34, round: 0.75 },
  kettle: { at: 0.66, tall: 0.64, round: 0.62 }, // (his face is on his body)
  slugger: { at: 0.83, tall: 0.38, round: 0.7 },
  napoleon: { at: 0.89, tall: 0.6, round: 0.7 },
  professor: { at: 0.8, tall: 0.44, round: 0.7 },
};
const ANYONE = { at: 0.7, tall: 0.7, round: 0.7 };

const name = (view) => view.key + (view.alt ? '*' : '');

const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const curve = (v) => clamp((v * (2.51 * v + 0.03)) / (v * (2.43 * v + 0.59) + 0.14), 0, 1);

/** The picture's light (linear r, g, b) as the page shows it, each 0..255: by the same curve as post.js's `toned`. */
export function shown(rgb) {
  const peak = Math.max(...rgb, 1e-4);
  const white = curve(peak);
  const pale = 0.75 * smooth(0.8, 1, white) * smooth(1, 8, peak);
  return rgb.map((v) => {
    const kept = (v / peak) * white * (1 - pale) + white * pale;
    const c = curve(v) * 0.4 + kept * 0.6;
    return Math.round(255 * (c <= 0.0031308 ? c * 12.92 : 1.055 * Math.pow(c, 1 / 2.4) - 0.055));
  });
}

export class Portraits {
  constructor(THREE, renderer, scene) {
    this.THREE = THREE;
    this.renderer = renderer;
    this.scene = scene;
    this.taken = new Map(); // who (and '*' in their other colours) → the picture, as a data: URL
    this.camera = new THREE.PerspectiveCamera(FOV, 1, 1, 3000);
    this.camera.layers.set(ONLY);
  }

  has(view) {
    return this.taken.has(name(view));
  }

  /** The face of a fighter drawn by `view` (fighters.js), stood on the stage with its pose applied. */
  of(view) {
    const who = name(view);
    if (!this.taken.has(who)) this.taken.set(who, view.model ? this.take(view) : '');
    return this.taken.get(who);
  }

  take(view) {
    const { THREE, renderer, scene, camera } = this;
    const { at, tall, round } = FACES[view.key] ?? ANYONE;
    const height = view.L.height;
    view.facing.traverse((o) => {
      if (!o.userData.hidden) o.layers.enable(ONLY);
    });
    const undo = this.light();
    const facing = view.facing.scale.x;
    view.facing.scale.x = 1;
    view.root.updateMatrixWorld(true);
    const { x, y, z } = view.root.position;
    const far = (height * tall) / 2 / Math.tan((FOV * Math.PI) / 360);
    camera.position.set(x + Math.sin(round) * far, y + height * (at + 0.06), z + Math.cos(round) * far);
    camera.lookAt(x, y + height * at, z);

    const target = new THREE.WebGLRenderTarget(SIZE, SIZE, { type: THREE.HalfFloatType, samples: 4 });
    const clear = renderer.getClearAlpha();
    const was = renderer.getRenderTarget();
    renderer.setClearAlpha(0);
    renderer.setRenderTarget(target);
    renderer.clear();
    renderer.render(scene, camera);
    // Read as whole floats: every WebGL 2 browser must allow that of such a target, half ones only some do.
    target.texture.type = THREE.FloatType;
    const raw = new Float32Array(SIZE * SIZE * 4);
    renderer.readRenderTargetPixels(target, 0, 0, SIZE, SIZE, raw);
    renderer.setRenderTarget(was);
    renderer.setClearAlpha(clear);
    target.dispose();
    view.facing.scale.x = facing;
    undo();
    return this.develop(raw);
  }

  /** Lit from the front for it, by the lamps there are. Returns what puts them back. */
  light() {
    const { scene } = this;
    const kept = [];
    const keep = (o, values) => {
      kept.push([o, Object.fromEntries(Object.keys(values).map((k) => [k, o[k]?.clone?.() ?? o[k]]))]);
      for (const [k, v] of Object.entries(values)) if (o[k]?.isVector3 || o[k]?.isColor) o[k].set(...[v].flat()); else o[k] = v;
    };
    let lamps = 0;
    scene.traverse((o) => {
      if (!o.isLight) return;
      o.layers.enable(ONLY);
      if (o.isHemisphereLight) keep(o, { intensity: 1.5, color: 0xdfe4ff, groundColor: 0x9a7a6c });
      else if (o.isDirectionalLight && !o.castShadow) keep(o, lamps++ ? { intensity: 2.2, color: 0xff9a5c, position: [-0.7, 0.35, -0.6] } : { intensity: 2.6, color: 0xfff0dc, position: [0.35, 0.65, 0.9] });
      else keep(o, { intensity: 0 }); // (the sun would bring everyone's shadows with it)
    });
    keep(scene, { environmentIntensity: 0.35 });
    return () => {
      for (const [o, values] of kept) for (const [k, v] of Object.entries(values)) if (v?.isVector3 || v?.isColor) o[k].copy(v); else o[k] = v;
    };
  }

  develop(raw) {
    const c = document.createElement('canvas');
    c.width = c.height = SIZE;
    const ctx = c.getContext('2d');
    const image = ctx.createImageData(SIZE, SIZE);
    for (let row = 0; row < SIZE; row++) {
      for (let i = 0; i < SIZE; i++) {
        const from = ((SIZE - 1 - row) * SIZE + i) * 4; // (it reads from the bottom up)
        const to = (row * SIZE + i) * 4;
        const a = Math.min(1, raw[from + 3]);
        if (a <= 0) continue;
        image.data.set([...shown([raw[from] / a, raw[from + 1] / a, raw[from + 2] / a]), Math.round(a * 255)], to);
      }
    }
    ctx.putImageData(image, 0, 0);
    return c.toDataURL();
  }
}
