// The film of simulated fire and smoke (assets/film/, made by tools/film.js; films.js says what is where):
// fetched along with the models, then sorted out on the graphics card into the textures that smoke.js and
// fire.js draw from. Each picture is grey and holds several things side by side, so that it stays small and
// none of them blurs another: which side the light favours (across, up), how much of it gets there, how
// thick it is. Cosmetic only.
import { PUFFS, SHEETS } from './films.js';

const NAMES = ['fire', 'heat', 'smoke'];
let pictures = null; // { fire, heat, smoke } once they are here

/** Fetch it. Without it there is plain round smoke (`plain`). */
export async function loadFootage() {
  try {
    const images = await Promise.all(NAMES.map(async (name) => {
      const image = new Image();
      image.src = new URL(`../../assets/film/${name}.webp`, import.meta.url);
      await image.decode();
      return image;
    }));
    pictures = Object.fromEntries(NAMES.map((name, i) => [name, images[i]]));
  } catch (error) {
    console.warn('The film of fire and smoke would not load:', error);
  }
}

const made = new WeakMap();

/** { fire, heat, smoke }: textures for `renderer`, made the first time. */
export function footage(THREE, renderer) {
  let textures = made.get(renderer);
  if (!textures) {
    textures = pictures ? sorted(THREE, renderer, pictures) : plain(THREE);
    made.set(renderer, textures);
    pictures = null;
  }
  return textures;
}

/** What is side by side in each picture, laid over each other: one thing to a colour channel. */
function sorted(THREE, renderer, images) {
  const share = matchMedia('(pointer: coarse)').matches ? 0.5 : 1; // (a phone's screen is small, and so is its memory)
  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
  scene.add(quad);
  const out = {};
  for (const name of NAMES) {
    const from = new THREE.Texture(images[name]);
    from.generateMipmaps = false;
    from.minFilter = THREE.LinearFilter;
    from.needsUpdate = true;
    const single = name === 'heat';
    const size = (images[name].width / (single ? 1 : 2)) * share;
    const target = new THREE.WebGLRenderTarget(size, (images[name].height / (single ? 1 : 2)) * share, {
      format: single ? THREE.RedFormat : THREE.RGBAFormat, type: THREE.UnsignedByteType, depthBuffer: false,
      generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter,
    });
    quad.material = new THREE.ShaderMaterial({
      uniforms: { from: { value: from } }, depthTest: false, depthWrite: false,
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: `uniform sampler2D from; varying vec2 vUv; void main() { ${single
        ? 'gl_FragColor = vec4(texture2D(from, vUv).r);'
        : 'vec2 at = vUv * 0.5; gl_FragColor = vec4(texture2D(from, at).r, texture2D(from, at + vec2(0.5, 0.0)).r, texture2D(from, at + vec2(0.0, 0.5)).r, texture2D(from, at + 0.5).r);'} }`,
    });
    renderer.setRenderTarget(target);
    renderer.render(scene, camera);
    from.dispose();
    quad.material.dispose();
    out[name] = target.texture;
  }
  renderer.setRenderTarget(null);
  quad.geometry.dispose();
  return out;
}

/** Stand-ins: the same round ball in every frame, thinner in each. */
function plain(THREE) {
  const sheet = (cols, rows, frames, heat) => {
    const N = 16;
    const [w, h] = [cols * N, rows * N];
    const data = new Uint8Array(w * h * 4);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const [dx, dy] = [((x % N) + 0.5) / N - 0.5, ((y % N) + 0.5) / N - 0.5].map((v) => v * 2.4);
        const ball = Math.max(0, 1 - dx * dx - dy * dy);
        const left = 1 - ((Math.floor(y / N) * cols + Math.floor(x / N)) % frames) / frames;
        data.set(heat ? [255 * ball * left * left, 0, 0, 255] : [128 + 100 * dx, 128 + 100 * dy, 200, 255 * Math.sqrt(ball) * (0.3 + 0.7 * left)], (y * w + x) * 4);
      }
    }
    const map = new THREE.DataTexture(data, w, h);
    map.magFilter = map.minFilter = THREE.LinearFilter;
    map.needsUpdate = true;
    return map;
  };
  const { fire, smoke } = SHEETS;
  return { fire: sheet(fire.cols, fire.rows, 44, false), heat: sheet(fire.cols, fire.rows, 44, true), smoke: sheet(smoke.cols, smoke.rows, PUFFS.frames, false) };
}
