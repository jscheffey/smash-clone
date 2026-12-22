// The ?render=3d sky, backdrop and lighting, one theme per stage: the Hover Deck floats above a
// sea of clouds at sunset, the Construction Site stands over a dusk skyline. Everything is painted
// on canvases here (no image assets). Cosmetic only; loaded by render3d.js.

// Sky gradient stops are [v, colour] with v = 0.5 + elevation / 180°. The fighting camera sees
// roughly v 0.36 (bottom of the screen) to 0.58 (top), with the horizon at 0.5.
export const THEMES = {
  arena: {
    sky: [[0, '#1f2250'], [0.33, '#46488a'], [0.42, '#7d68ab'], [0.47, '#cf8aa8'], [0.498, '#ffd9a0'], [0.515, '#ff9f7a'], [0.545, '#9d86c4'], [0.585, '#4a6cc0'], [0.7, '#27438f'], [1, '#121a4a']],
    haze: '#a9789f',
    hemi: ['#c3d8ff', '#6f5480', 0.95],
    key: ['#ffe4c0', 2.1],
    rim: ['#ff9d70', 2.1],
    sun: { dir: [-0.36, 0.035, -0.93], core: '#fff3d0', glow: '#ff9a5c' },
    dust: '#f4ece4',
  },
  construction: {
    sky: [[0, '#1d1228'], [0.4, '#4d2950'], [0.47, '#a85068'], [0.498, '#ffc06a'], [0.515, '#f2805a'], [0.545, '#a8487a'], [0.6, '#5b2e70'], [0.72, '#34205c'], [1, '#160f30']],
    haze: '#8a4660',
    hemi: ['#ffc2a0', '#3a2544', 0.9],
    key: ['#ffd6a4', 2.0],
    rim: ['#ff7a3d', 2.3],
    sun: { dir: [0.34, 0.012, -0.94], core: '#ffe2a8', glow: '#ff6a3c' },
    dust: '#e8d3b8',
  },
};

/** A small repeatable random stream, so the backdrop is the same every visit. */
function seeded(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function canvasTexture(THREE, w, h, paint) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  paint(c.getContext('2d'), w, h);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

/** A soft round glow, white fading out: tint it with the material's colour. */
export function glowTexture(THREE) {
  return canvasTexture(THREE, 128, 128, (ctx) => {
    const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.35, 'rgba(255,255,255,0.45)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
  });
}

function skyTexture(THREE, stops) {
  return canvasTexture(THREE, 4, 2048, (ctx, w, h) => {
    const g = ctx.createLinearGradient(0, h, 0, 0); // v runs up the dome, canvas y runs down
    for (const [v, c] of stops) g.addColorStop(v, c);
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  });
}

/** Tileable patches of cloud top for the sea below the deck: lit from above, shaded under. */
function cloudSeaTexture(THREE, seed, body, lit) {
  const R = seeded(seed);
  return canvasTexture(THREE, 512, 512, (ctx, w, h) => {
    const blob = (x, y, r, color, alpha) => {
      for (const ox of [-w, 0, w]) {
        for (const oy of [-h, 0, h]) {
          const g = ctx.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, r);
          g.addColorStop(0, `rgba(${color},${alpha})`);
          g.addColorStop(0.65, `rgba(${color},${alpha * 0.6})`);
          g.addColorStop(1, `rgba(${color},0)`);
          ctx.fillStyle = g;
          ctx.fillRect(x + ox - r, y + oy - r, r * 2, r * 2);
        }
      }
    };
    for (let i = 0; i < 46; i++) {
      const x = R() * w;
      const y = R() * h;
      const r = 26 + R() * 54;
      for (let j = 0; j < 4; j++) {
        const px = x + (R() - 0.5) * r * 1.6;
        const py = y + (R() - 0.5) * r * 0.9;
        blob(px, py + r * 0.18, r * 0.62, body, 0.75);
        blob(px, py - r * 0.1, r * 0.46, lit, 0.7);
      }
    }
  });
}

/** Floating rock islands with little towers: the Hover Deck's neighbours, far off. */
function islandsTexture(THREE, seed, rock, edge, lamp, islands) {
  const R = seeded(seed);
  return canvasTexture(THREE, 2048, 640, (ctx) => {
    for (const [cx, cy, width] of islands) {
      const half = width / 2;
      // The rock: a flat top and a ragged spike underneath.
      ctx.fillStyle = rock;
      ctx.beginPath();
      ctx.moveTo(cx - half, cy);
      ctx.lineTo(cx + half, cy);
      for (let i = 0; i <= 8; i++) {
        const k = 1 - i / 4; // 1 → −1 across
        const depth = (1 - Math.abs(k)) * width * 0.55 + 8;
        ctx.lineTo(cx + k * half * 0.94, cy + depth * (0.65 + R() * 0.5));
      }
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = edge;
      ctx.fillRect(cx - half - 3, cy - 4, width + 6, 6);
      // Towers and domes on top, with a few lit windows.
      for (let x = cx - half + 8; x < cx + half - 20; x += 14 + R() * 30) {
        const w = 10 + R() * 22;
        const h = 14 + R() * width * 0.3;
        ctx.fillStyle = rock;
        ctx.fillRect(x, cy - h, w, h);
        if (R() < 0.45) {
          ctx.beginPath();
          ctx.arc(x + w / 2, cy - h, w / 2, Math.PI, 0);
          ctx.fill();
        } else if (R() < 0.4) ctx.fillRect(x + w / 2 - 1, cy - h - 16, 2, 16);
        ctx.fillStyle = lamp;
        for (let wy = cy - h + 6; wy < cy - 6; wy += 9) {
          if (R() < 0.3) ctx.fillRect(x + 3 + R() * (w - 8), wy, 3, 3);
        }
      }
    }
  });
}

/** A row of city blocks, some still bare steel, with cranes: the Construction Site's skyline. */
function skylineTexture(THREE, seed, { body, lamp, roofMin, roofMax, cranes }) {
  const R = seeded(seed);
  return canvasTexture(THREE, 2048, 768, (ctx, w, h) => {
    ctx.fillStyle = body;
    ctx.strokeStyle = body;
    for (let x = 0; x < w;) {
      const bw = 50 + R() * 100;
      const top = h - (roofMin + R() * (roofMax - roofMin));
      if (R() < 0.2) {
        // Unfinished: floors and columns only.
        ctx.lineWidth = 7;
        for (let y = top; y < h; y += 34) ctx.strokeRect(x + 4, y, bw - 8, 34);
        ctx.beginPath();
        ctx.moveTo(x + bw / 2, top);
        ctx.lineTo(x + bw / 2, h);
        ctx.stroke();
      } else {
        ctx.fillStyle = body;
        ctx.fillRect(x, top, bw, h - top);
        if (R() < 0.4) ctx.fillRect(x + bw * 0.3, top - 22, bw * 0.4, 22);
        ctx.fillStyle = lamp;
        for (let y = top + 14; y < h - 12; y += 22) {
          for (let wx = x + 10; wx < x + bw - 14; wx += 18) if (R() < 0.16) ctx.fillRect(wx, y, 7, 10);
        }
        ctx.fillStyle = body;
      }
      x += bw + R() * 26;
    }
    ctx.fillStyle = body;
    for (const [cx, height, reach] of cranes) {
      const top = h - height;
      ctx.lineWidth = 3;
      for (let y = top; y < h; y += 24) { // latticed mast
        ctx.beginPath();
        ctx.moveTo(cx - 9, y);
        ctx.lineTo(cx + 9, y + 24);
        ctx.moveTo(cx + 9, y);
        ctx.lineTo(cx - 9, y + 24);
        ctx.stroke();
      }
      ctx.fillRect(cx - 11, top, 4, height);
      ctx.fillRect(cx + 7, top, 4, height);
      const from = Math.min(cx - reach * 0.3, cx + reach);
      ctx.fillRect(from, top - 9, Math.abs(reach) * 1.3, 9); // jib and counter-jib
      ctx.fillRect(cx - Math.sign(reach) * Math.abs(reach) * 0.26 - 16, top, 32, 20); // counterweight
      ctx.beginPath();
      ctx.moveTo(cx, top - 46);
      ctx.lineTo(cx + reach * 0.92, top - 7);
      ctx.moveTo(cx, top - 46);
      ctx.lineTo(cx - reach * 0.26, top - 7);
      ctx.moveTo(cx + reach * 0.66, top);
      ctx.lineTo(cx + reach * 0.66, top + 90); // the hook's cable
      ctx.stroke();
      ctx.fillRect(cx - 3, top - 46, 6, 46);
    }
  });
}

export class Scene3D {
  constructor(THREE, renderer, scene) {
    this.THREE = THREE;
    this.scene = scene;
    this.key = null;
    this.glow = glowTexture(THREE);
    this.pmrem = new THREE.PMREMGenerator(renderer);
    this.env = null;

    this.hemi = new THREE.HemisphereLight();
    scene.add(this.hemi);
    const sun = new THREE.DirectionalLight();
    sun.position.set(320, 560, 440);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    Object.assign(sun.shadow.camera, { left: -640, right: 640, top: 560, bottom: -280, near: 100, far: 1600 });
    sun.shadow.bias = -0.0006;
    sun.shadow.normalBias = 1.5;
    sun.shadow.radius = 4;
    scene.add(sun);
    this.keyLight = sun;
    this.rimLight = new THREE.DirectionalLight();
    this.rimLight.position.set(-420, 260, -340);
    scene.add(this.rimLight);

    this.sky = new THREE.Group(); // dome and sun: they travel with the camera
    this.backdrop = new THREE.Group(); // clouds, islands, skyline: placed in the world, for parallax
    this.dressing = new THREE.Group(); // glows attached to the stage itself
    this.drift = []; // { tex, speed } for clouds that move
    this.flicker = []; // thruster glows
    scene.add(this.sky, this.backdrop, this.dressing);
  }

  /** Paint and light the theme for `stage` (stage.js). Cheap to call again with the same stage. */
  setStage(stage) {
    if (this.key === stage.key) return;
    this.key = stage.key;
    this.clear();
    const { THREE, scene } = this;
    const theme = THEMES[stage.key] ?? THEMES.arena;

    this.hemi.color.set(theme.hemi[0]);
    this.hemi.groundColor.set(theme.hemi[1]);
    this.hemi.intensity = theme.hemi[2];
    this.keyLight.color.set(theme.key[0]);
    this.keyLight.intensity = theme.key[1];
    this.rimLight.color.set(theme.rim[0]);
    this.rimLight.intensity = theme.rim[1];
    scene.background = new THREE.Color(theme.haze);
    scene.fog = new THREE.Fog(theme.haze, 1700, 8500);

    const skyTex = skyTexture(THREE, theme.sky);
    const domeMat = new THREE.MeshBasicMaterial({ map: skyTex, side: THREE.BackSide, fog: false, toneMapped: false, depthWrite: false });
    const dome = new THREE.Mesh(new THREE.SphereGeometry(9000, 32, 96), domeMat);
    dome.renderOrder = -100;
    this.sky.add(dome);

    // The sky also lights the models a little, from every side.
    const envScene = new THREE.Scene();
    const envDome = new THREE.Mesh(new THREE.SphereGeometry(50, 32, 48), domeMat.clone());
    envScene.add(envDome);
    this.env = this.pmrem.fromScene(envScene);
    scene.environment = this.env.texture;
    scene.environmentIntensity = 0.3;
    envDome.geometry.dispose();
    envDome.material.dispose();

    const [sx, sy, sz] = theme.sun.dir;
    for (const [size, color, opacity] of [[2500, theme.sun.glow, 0.6], [520, theme.sun.core, 0.95]]) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({
        map: this.glow, color, opacity, fog: false, toneMapped: false, depthWrite: false, blending: THREE.AdditiveBlending,
      }));
      s.position.set(sx * 8400, sy * 8400, sz * 8400);
      s.scale.setScalar(size);
      s.renderOrder = -90;
      this.sky.add(s);
    }

    if (stage.key === 'construction') this.buildCity();
    else this.buildCloudDeck(stage);
  }

  /** A flat painted layer facing the camera. */
  layer(tex, width, height, x, y, z, order, opacity = 1) {
    const { THREE } = this;
    const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity, fog: false, toneMapped: false, depthWrite: false });
    const mesh = new THREE.Mesh(new THREE.PlaneGeometry(width, height), mat);
    mesh.position.set(x, y, z);
    mesh.renderOrder = order;
    this.backdrop.add(mesh);
    return mesh;
  }

  buildCloudDeck(stage) {
    const { THREE } = this;
    // Two seas of cloud, far below, sliding at different speeds.
    for (const [y, repeat, speed, seed, opacity, order] of [[-1000, 3, 0.000018, 11, 0.8, -82], [-640, 6, 0.00006, 27, 0.9, -80]]) {
      const tex = cloudSeaTexture(THREE, seed, '150,108,158', '255,206,188');
      tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
      tex.repeat.set(repeat, repeat * 0.8);
      const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, opacity, toneMapped: false, depthWrite: false });
      const sea = new THREE.Mesh(new THREE.PlaneGeometry(20000, 14000), mat);
      sea.rotation.x = -Math.PI / 2;
      sea.position.set(0, y, -6000);
      sea.renderOrder = order;
      this.backdrop.add(sea);
      this.drift.push({ tex, speed });
    }
    const far = islandsTexture(THREE, 5, '#7a5f9c', '#e0a0a8', '#ffd9a0', [
      [230, 300, 250], [620, 380, 90], [1010, 250, 140], [1500, 330, 300], [1860, 230, 120],
    ]);
    this.layer(far, 6400, 2000, 0, -60, -2600, -70, 0.9);
    const near = islandsTexture(THREE, 9, '#4b3d74', '#b9739a', '#ffcf80', [[180, 300, 260], [1900, 380, 200]]);
    this.layer(near, 3800, 1188, 0, -200, -1200, -60);

    // Thruster flames holding the deck up.
    const main = stage.solids.find((s) => s.id === 'main');
    if (!main) return;
    const metal = new THREE.MeshStandardMaterial({ color: 0x3a4668, roughness: 0.4, metalness: 0.6 });
    for (const tx of [-240, 0, 240]) {
      const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(30, 20, 30, 18), metal);
      nozzle.position.set(tx, -main.bottom - 15, 0);
      this.dressing.add(nozzle);
      for (const [w, h, dy, color, opacity] of [[88, 140, 56, 0x1f8cff, 0.6], [34, 62, 24, 0x9fe4ff, 0.8]]) {
        const s = new THREE.Sprite(new THREE.SpriteMaterial({
          map: this.glow, color, opacity, toneMapped: false, depthWrite: false, blending: THREE.AdditiveBlending,
        }));
        s.position.set(tx, -main.bottom - 30 - dy * 0.6, 34);
        s.scale.set(w, h, 1);
        this.dressing.add(s);
        this.flicker.push({ s, h, phase: tx * 0.01 + dy });
      }
    }
  }

  buildCity() {
    const { THREE } = this;
    const far = skylineTexture(THREE, 3, { body: '#7d3d62', lamp: '#ffb27a', roofMin: 250, roofMax: 470, cranes: [[420, 560, 190], [1580, 600, -220]] });
    this.layer(far, 7600, 2850, 0, -590, -3000, -70);
    const mid = skylineTexture(THREE, 8, { body: '#43254c', lamp: '#ffd27a', roofMin: 110, roofMax: 330, cranes: [[240, 620, 250], [1830, 560, -200]] });
    this.layer(mid, 4600, 1725, 0, -640, -1500, -60);
  }

  /** Once a drawn frame: keep the sky around the camera, drift the clouds, flicker the flames. */
  update(camera, frame) {
    this.sky.position.copy(camera.position);
    for (const { tex, speed } of this.drift) tex.offset.x = (frame * speed) % 1;
    for (const { s, h, phase } of this.flicker) s.scale.y = h * (1 + 0.14 * Math.sin(frame * 0.7 + phase));
  }

  clear() {
    for (const group of [this.sky, this.backdrop, this.dressing]) {
      for (const child of [...group.children]) {
        group.remove(child);
        if (!child.isSprite) child.geometry?.dispose(); // sprites share one geometry
        if (child.material?.map && child.material.map !== this.glow) child.material.map.dispose();
        child.material?.dispose();
      }
    }
    this.drift = [];
    this.flicker = [];
    this.env?.dispose();
    this.env = null;
  }
}
