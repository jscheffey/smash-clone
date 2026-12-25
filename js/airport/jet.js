// The jet you fight on, and its cousins parked across the apron: a small three-engined airliner of
// our own, with the middle engine on top of the tail facing along the roof. Built about the same
// coordinates as gate.js's GATE (scene: +y up), nose to the right. Cosmetic only.
import { box, fuse, mergeStatic, mesh } from '../demolition/geo.js';
import { canvas } from '../demolition/textures.js';
import { GATE } from './gate.js';

const PI = Math.PI;
const X0 = -44; // the ends of the fuselage, for its paint
const X1 = 520;

/**
 * A skin over cross-sections [x, top, bottom, halfDepth], each a rounded box (`n` 2 is an ellipse,
 * more is squarer). u runs along x, v round it: 0 underneath, 0.5 along the top, 0.75 facing the camera.
 */
export function loft(THREE, sections, { n = 2.6, seg = 44, from = sections[0][0], to = sections.at(-1)[0] } = {}) {
  const pos = [];
  const uv = [];
  const index = [];
  const round = (v) => Math.sign(v) * Math.abs(v) ** (2 / n);
  for (const [x, top, bottom, half] of sections) {
    for (let j = 0; j <= seg; j++) {
      const a = PI + (j / seg) * PI * 2;
      pos.push(x, (top + bottom) / 2 + (round(Math.cos(a)) * (top - bottom)) / 2, round(Math.sin(a)) * half);
      uv.push((x - from) / (to - from), j / seg);
    }
  }
  const row = seg + 1;
  for (let i = 0; i < sections.length - 1; i++) {
    for (let j = 0; j < seg; j++) {
      const a = i * row + j;
      index.push(a, a + 1, a + row, a + 1, a + row + 1, a + row);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(index);
  geo.computeVertexNormals();
  return geo;
}

/** A solid between two four-cornered faces, corners in the same order round each. */
export function hull(THREE, a, b) {
  const pos = [];
  const quad = (p, q, r, s) => pos.push(...p, ...q, ...r, ...p, ...r, ...s);
  quad(a[0], a[1], a[2], a[3]);
  quad(b[3], b[2], b[1], b[0]);
  for (let i = 0; i < 4; i++) {
    const j = (i + 1) % 4;
    quad(a[j], a[i], b[i], b[j]);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(new Array((pos.length / 3) * 2).fill(0), 2));
  geo.computeVertexNormals();
  return geo;
}

/** The fuselage's paint, and what glows on it (the cabin windows). */
function livery(THREE, [body, belly, accent], name) {
  const W = 2048;
  const H = 1024;
  const paint = canvas(W, H);
  const lit = canvas(W, H);
  const g = paint.getContext('2d');
  const e = lit.getContext('2d');
  const px = (x) => ((x - X0) / (X1 - X0)) * W;
  // Degrees round from the crest toward the camera; the far side gets the same.
  const both = (deg, draw) => {
    for (const s of [1, -1]) draw(H / 2 + (s * deg * H) / 360, s);
  };
  g.fillStyle = body;
  g.fillRect(0, 0, W, H);
  e.fillStyle = '#000';
  e.fillRect(0, 0, W, H);
  const band = (d0, d1, color) => {
    g.fillStyle = color;
    both(d0, (y, s) => g.fillRect(0, Math.min(y, y + (s * (d1 - d0) * H) / 360), W, ((d1 - d0) * H) / 360));
  };
  band(112, 180, belly);
  band(106, 110, accent);
  // The tail is painted in one sweep, from the crest forward and down.
  for (const s of [1, -1]) {
    g.fillStyle = belly;
    g.beginPath();
    g.moveTo(0, H / 2);
    g.lineTo(px(168), H / 2);
    g.quadraticCurveTo(px(120), H / 2 + s * 150, px(40), H / 2 + s * 330);
    g.lineTo(0, H / 2 + s * 330);
    g.fill();
    g.strokeStyle = accent;
    g.lineWidth = 14;
    g.beginPath();
    g.moveTo(px(182), H / 2);
    g.quadraticCurveTo(px(132), H / 2 + s * 150, px(52), H / 2 + s * 330);
    g.stroke();
  }
  // Panel seams and rivets.
  g.strokeStyle = 'rgba(30, 40, 60, 0.16)';
  g.lineWidth = 2;
  for (let x = 0; x < X1; x += 46) {
    g.beginPath();
    g.moveTo(px(x), 0);
    g.lineTo(px(x), H);
    g.stroke();
  }
  // A grip strip along the crest: where people are not supposed to walk, and do.
  g.fillStyle = 'rgba(40, 52, 78, 0.5)';
  g.fillRect(px(176), H / 2 - 38, px(424) - px(176), 76);
  g.strokeStyle = 'rgba(255, 255, 255, 0.3)';
  g.lineWidth = 3;
  g.strokeRect(px(176), H / 2 - 38, px(424) - px(176), 76);
  both(70, (y) => {
    for (let x = 178; x < 396; x += 21) {
      const at = [px(x), y - 19, 34, 38];
      g.fillStyle = '#c9d0d8';
      g.beginPath();
      g.roundRect(at[0] - 4, at[1] - 4, at[2] + 8, at[3] + 8, 15);
      g.fill();
      g.fillStyle = '#1a2438';
      g.beginPath();
      g.roundRect(...at, 12);
      g.fill();
      const blind = (x * 7) % 5;
      if (blind === 3) continue;
      e.fillStyle = blind === 1 ? '#8a6438' : '#ffce86';
      e.beginPath();
      e.roundRect(at[0] + 2, at[1] + 2 + (blind === 1 ? 14 : 0), at[2] - 4, at[3] - 4 - (blind === 1 ? 14 : 0), 10);
      e.fill();
    }
  });
  // A door by the nose.
  both(76, (y) => {
    g.strokeStyle = 'rgba(30, 40, 60, 0.6)';
    g.lineWidth = 4;
    g.beginPath();
    g.roundRect(px(402), y - 66, 78, 150, 16);
    g.stroke();
  });
  g.save();
  g.translate(px(212), H / 2 + (100 * H) / 360);
  g.scale(1.36, 1);
  g.fillStyle = belly;
  g.font = '700 italic 44px "Barlow Condensed", "Arial Narrow", sans-serif';
  g.fillText(name.split('').join('\u200a'), 0, 0);
  g.restore();
  const tex = (c) => {
    const t = new THREE.CanvasTexture(c);
    t.colorSpace = THREE.SRGBColorSpace;
    t.flipY = false;
    t.anisotropy = 8;
    return t;
  };
  return { map: tex(paint), emissiveMap: tex(lit) };
}

/** The mark on the fin: five petals. */
function flower(THREE, petal, heart) {
  const c = canvas(256, 256);
  const g = c.getContext('2d');
  g.translate(128, 128);
  for (let i = 0; i < 5; i++) {
    g.rotate((PI * 2) / 5);
    g.fillStyle = petal;
    g.beginPath();
    g.ellipse(0, -52, 27, 46, 0, 0, PI * 2);
    g.fill();
  }
  g.fillStyle = heart;
  g.beginPath();
  g.arc(0, 0, 22, 0, PI * 2);
  g.fill();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

export const LIVERIES = {
  home: { colors: ['#eef1f2', '#0f5f6e', '#ff7a4d'], name: 'LARKSPUR' },
  plum: { colors: ['#e9e4ea', '#5a2f63', '#f2b632'], name: 'TUMBLE' },
  rust: { colors: ['#efe9dc', '#a3432c', '#2c3c5a'], name: 'BRISKET' },
};

/** What engines are made of: one set for them all, so that they can be drawn together. */
let made = null;
function metals(THREE) {
  const metal = (color, metalness, roughness, side = THREE.FrontSide) => new THREE.MeshStandardMaterial({ color, metalness, roughness, side });
  made ??= {
    blade: metal(0xaab4c0, 0.9, 0.3, THREE.DoubleSide),
    cone: metal(0x2a2f3a, 0.5, 0.4),
    mark: new THREE.MeshBasicMaterial({ color: 0xf4f6f8 }),
    steel: metal(0xd8dee6, 0.9, 0.22),
    inside: metal(0x252b36, 0.4, 0.6, THREE.BackSide),
    pipe: metal(0x6a645e, 0.9, 0.35, THREE.DoubleSide),
  };
  return made;
}

/** An engine's fan: blades round a spinner, facing +x. */
function fan(THREE, r) {
  const { blade, cone: grey, mark: white } = metals(THREE);
  const group = new THREE.Group();
  const n = 16;
  const blades = new THREE.InstancedMesh(new THREE.PlaneGeometry(r * 0.3, r * 0.82), blade, n);
  const o = new THREE.Object3D();
  o.rotation.order = 'XYZ';
  for (let i = 0; i < n; i++) {
    const a = (i / n) * PI * 2;
    o.position.set(0, Math.cos(a) * r * 0.56, Math.sin(a) * r * 0.56);
    o.rotation.set(a, PI / 2 + 0.6, 0);
    o.updateMatrix();
    blades.setMatrixAt(i, o.matrix);
  }
  const cone = mesh(THREE, new THREE.ConeGeometry(r * 0.22, r * 0.42, 20), grey, r * 0.14, 0, 0, { cast: false });
  cone.rotation.z = -PI / 2;
  // A white comma on the spinner: how you see it turn.
  const mark = mesh(THREE, new THREE.TorusGeometry(r * 0.12, r * 0.025, 6, 16, PI * 1.2), white, r * 0.2, 0, 0, { cast: false, receive: false });
  mark.rotation.y = PI / 2;
  group.add(blades, cone, mark);
  return group;
}

/** An engine from x `back` to `front` round (y, z), radius r. Returns { group, fan, lip }. */
function engine(THREE, back, front, r, material, dark) {
  const group = new THREE.Group();
  const len = front - back;
  const ring = (k, s) => [back + len * k, r * s, -r * s, r * s];
  group.add(mesh(THREE, loft(THREE, [ring(0, 0.62), ring(0.12, 0.76), ring(0.4, 0.96), ring(0.72, 1), ring(0.93, 0.97), ring(0.985, 0.92)], { n: 2 }), material));
  const { steel, inside, pipe: burnt } = metals(THREE);
  const lip = mesh(THREE, new THREE.TorusGeometry(r * 0.875, r * 0.095, 12, 48), steel, front - r * 0.05, 0, 0);
  lip.rotation.y = PI / 2;
  // Down the throat, and the jet pipe behind.
  const throat = mesh(THREE, new THREE.CylinderGeometry(r * 0.86, r * 0.8, len * 0.34, 36, 1, true), inside, front - len * 0.17, 0, 0, { cast: false });
  throat.rotation.z = -PI / 2;
  const wall = mesh(THREE, new THREE.CircleGeometry(r * 0.84, 36), dark, front - len * 0.33, 0, 0, { cast: false });
  wall.rotation.y = PI / 2;
  const pipe = mesh(THREE, new THREE.CylinderGeometry(r * 0.6, r * 0.52, len * 0.14, 30, 1, true), burnt, back - len * 0.05, 0, 0);
  pipe.rotation.z = -PI / 2;
  const plug = mesh(THREE, new THREE.ConeGeometry(r * 0.32, len * 0.26, 24), dark, back - len * 0.03, 0, 0, { cast: false });
  plug.rotation.z = PI / 2;
  group.add(lip, throat, wall, pipe, plug);
  const spin = fan(THREE, r * 0.84);
  spin.position.x = front - len * 0.24;
  group.add(spin);
  return { group, fan: spin, lip, wall };
}

/**
 * Build a jet. `simple`: one of those in the distance, which don't move and have no fans to speak of.
 * Returns { group, pod (the tail engine), fans, gear, beacon, windows, glow }.
 */
export function buildJet(THREE, mats, look = LIVERIES.home, simple = false) {
  const [body, belly, accent] = look.colors;
  const group = new THREE.Group();
  const still = new THREE.Group();
  group.add(still);
  const skin = new THREE.MeshStandardMaterial({ ...livery(THREE, look.colors, look.name), roughness: 0.34, metalness: 0.12, emissive: 0xffffff, emissiveIntensity: 1.1 });
  const teal = new THREE.MeshStandardMaterial({ color: belly, roughness: 0.32, metalness: 0.2, side: THREE.DoubleSide });
  const white = new THREE.MeshStandardMaterial({ color: body, roughness: 0.36, metalness: 0.15, side: THREE.DoubleSide });
  const coral = new THREE.MeshStandardMaterial({ color: accent, roughness: 0.4, metalness: 0.1, side: THREE.DoubleSide });
  const dark = new THREE.MeshStandardMaterial({ color: 0x14161c, roughness: 0.7, metalness: 0.3 });
  const { jet, engine: pod, stab } = GATE;

  // Fuselage: flat along the top, tapering up to the tail, with a stubby nose under the hood.
  const h = -jet.hood;
  still.add(mesh(THREE, loft(THREE, [
    [X0, -24, -40, 10], [-38, -10, -56, 26], [-30, -2, -66, 36], [0, 0, -78, 48], [50, 0, -92, 58], [100, 0, -112, 65], [150, 0, -120, 68],
    [410, 0, -120, 68], [428, -1, -120, 67], [440, h + 24, -120, 64], [452, h + 2, -120, 60], [476, h - 3, -118, 54], [496, h - 11, -113, 43], [510, h - 24, -103, 29], [X1, h - 41, -86, 3],
  ], { n: 2.7, from: X0, to: X1 }), skin));
  // The windscreen: dark panes round the front of the crown.
  const glass = new THREE.MeshStandardMaterial({ color: 0x111a28, roughness: 0.08, metalness: 0.6, emissive: 0x2a4a5a, emissiveIntensity: 0.5 });
  const pane = (a, b, c, d) => still.add(mesh(THREE, hull(THREE, [a, b, c, d], [a, b, c, d].map(([x, y, z]) => [x - 3, y - 3, z * 0.97])), glass, 0, 0, 0, { cast: false }));
  for (const s of [1, -1]) {
    const z = (v) => v * s;
    pane([432, -7, z(3)], [452, h + 3, z(3)], [452, h + 1, z(26)], [431, -7, z(28)]);
    pane([431, -8, z(31)], [452, h, z(29)], [451, h - 12, z(56)], [424, -18, z(61)]);
  }

  // Wings: low, swept, the near one cut short so that it doesn't cover the ground.
  const wing = (z0, z1, tipX, chord, up) => {
    const at = (x, y, z) => [x, y, z];
    still.add(mesh(THREE, hull(THREE, [at(338, -94, z0), at(196, -92, z0), at(196, -104, z0), at(338, -108, z0)], [at(tipX + chord, -94 + up, z1), at(tipX, -93 + up, z1), at(tipX, -98 + up, z1), at(tipX + chord, -99 + up, z1)]), white));
    const s = Math.sign(z1);
    still.add(mesh(THREE, hull(THREE, [at(tipX + chord, -96 + up, z1), at(tipX, -96 + up, z1), at(tipX, -96 + up, z1 + 4 * s), at(tipX + chord, -96 + up, z1 + 4 * s)], [at(tipX + 12, -68 + up, z1 + 12 * s), at(tipX - 14, -68 + up, z1 + 12 * s), at(tipX - 14, -68 + up, z1 + 15 * s), at(tipX + 12, -68 + up, z1 + 15 * s)]), coral));
  };
  wing(-50, -430, 60, 52, 26);
  wing(50, 172, 168, 92, 6);

  // The fin stands a little behind the line of the fight, and carries the tailplane.
  const F = -30;
  const mark = new THREE.MeshStandardMaterial({ map: flower(THREE, '#f6f2ea', accent), roughness: 0.35, alphaTest: 0.5 });
  const fin = [[134, 96], [36, 96], [4, -stab.top - 6], [84, -stab.top - 6]];
  still.add(mesh(THREE, hull(THREE, fin.map(([x, y]) => [x, y, F + 7]), fin.map(([x, y]) => [x, y, F - 7])), teal));
  still.add(mesh(THREE, new THREE.CircleGeometry(33, 32), mark, 66, 188, F + 9, { cast: false }));
  const plane = (half) => [[stab.right, -8, half * 0.55], [stab.left, -8, half], [stab.left, -8, -half], [stab.right, -8, -half * 0.55]];
  const y = -stab.top;
  still.add(mesh(THREE, hull(THREE, plane(96).map(([x, , z]) => [x, y, z + F * 0.5]), plane(96).map(([x, , z]) => [x, y - 9, z + F * 0.5])), white));
  still.add(box(THREE, stab.right - stab.left, 3, 5, coral, (stab.left + stab.right) / 2, y - 4, 70, { cast: false }));

  const r = -pod.top / 2;
  const tail = engine(THREE, pod.left, pod.right, r, teal, dark);
  tail.lip.material = tail.lip.material.clone(); // (this one glows)
  // Toed out toward the camera, so that its mouth and fan can be seen from the side.
  tail.group.rotation.y = -0.34;
  tail.group.position.set(5, r - 1, -8);
  // Only the big one swallows people; the two at its sides are for show, below the roof.
  const pair = new THREE.Group();
  const sides = [1, -1].map((s) => {
    const m = engine(THREE, 6, 104, 27, white, dark);
    m.group.position.set(0, -54, s * 92);
    still.add(mesh(THREE, hull(THREE, [[96, -48, s * 50], [22, -48, s * 50], [22, -56, s * 50], [96, -56, s * 50]], [[90, -50, s * 70], [26, -50, s * 70], [26, -56, s * 70], [90, -56, s * 70]]), white));
    pair.add(m.group);
    return m;
  });
  group.add(fuse(THREE, pair, sides.map((s) => s.fan)));
  group.add(tail.group);

  // Wheels.
  const gear = new THREE.Group();
  const tyre = new THREE.CylinderGeometry(17, 17, 13, 22);
  const rubber = new THREE.MeshStandardMaterial({ color: 0x1b1c20, roughness: 0.9 });
  const hub = new THREE.MeshStandardMaterial({ color: 0xc4ccd6, metalness: 0.7, roughness: 0.35 });
  const wheels = [];
  for (const [x, z] of [[236, 58], [236, -58], [452, 0]]) {
    gear.add(box(THREE, 9, 112, 9, hub, x, -168, z));
    gear.add(box(THREE, 5, 70, 5, hub, x - 14, -160, z).rotateZ(-0.42));
    const axle = new THREE.Group();
    for (const dz of [-11, 11]) {
      const t = mesh(THREE, tyre, rubber, 0, 0, dz);
      t.rotation.x = PI / 2;
      const c = mesh(THREE, new THREE.CylinderGeometry(8, 8, 14, 5), hub, 0, 0, dz, { cast: false });
      c.rotation.x = PI / 2;
      axle.add(t, c);
    }
    axle.position.set(x, -GATE.apron.top + 17, z);
    gear.add(fuse(THREE, axle));
    wheels.push(axle);
  }
  fuse(THREE, gear, wheels);
  group.add(gear);

  // Lights: the beacon under the belly and on the crest behind the hood, one on each wing tip.
  const lamp = (color, x, yy, z, size) => {
    const m = new THREE.MeshStandardMaterial({ color: 0x201010, emissive: color, emissiveIntensity: 1 });
    group.add(mesh(THREE, new THREE.SphereGeometry(size, 12, 8), m, x, yy, z, { cast: false }));
    return m;
  };
  const beacon = lamp(0xff2a18, 66, -stab.top + 8, F, 5);
  lamp(0x30ff70, 200, -92, 176, 3.5).emissiveIntensity = 3;
  lamp(0xffffff, -44, -34, 4, 3).emissiveIntensity = 2.4;

  mergeStatic(THREE, still);
  if (simple) {
    // Dimmed, so that the fight stands out against them.
    for (const m of [teal, white, coral]) {
      m.color.multiplyScalar(0.5);
      m.roughness = 0.75;
    }
    skin.color.setScalar(0.5);
    skin.roughness = 0.75;
    group.traverse((o) => {
      o.castShadow = o.receiveShadow = false;
    });
    mergeStatic(THREE, group);
  }
  return { group, pod: tail, fans: [tail.fan, ...sides.map((s) => s.fan)], gear, wheels, beacon, skin, throat: tail.wall.material };
}
