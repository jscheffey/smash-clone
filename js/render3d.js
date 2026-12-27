// Experimental Three.js 3D renderer behind `?render=3d`.
// Drives chunky, lit, glossy toy-like 3D models straight from the existing pure simulation
// (Game, Fighter, Stage, Hazards, Items, Projectiles) and figure.js poses.
// Default Canvas 2D renderer (render.js) stays completely untouched when `?render=3d` is absent.
//
// main.js imports this module (and it imports the vendored Three.js in js/vendor/) only when
// `?render=3d` is set, so the default Canvas 2D page never downloads either.
import { bobbleKey } from './bobble.js';
import { armEmperor, buildEmperor, buildGadget, ironBall, poseEmperor, poseGadget } from './empire3d.js';
import { buildSage, buildShot, poseShot } from './professor3d.js';
import { CAMERA3D, cameraPose, edgeMarker, mixShot, shot3d, stepShot, view3d } from './camera3d.js';
import { layoutOf, poseFigure } from './figure.js';
import { FighterModel } from './model3d.js';
import { loadModels } from './models3d.js';
import { Flow } from './flow.js';
import { Fx3D, HeatCard } from './fx3d.js';
import { Hud3D, ghostAlpha, setGhost } from './hud3d.js';
import { HAZARDS } from './config.js';
import { Grapple, shudder, throwing } from './grapple3d.js';
import { Ragdoll } from './ragdoll.js';
import { PUNCH, REPLAY, Renderer, clampShot, heightOf, ledgeCorner, nameOf, percentColor, surfaceBelow } from './render.js';
import { Scene3D, THEMES } from './scene3d.js';
import { surfaceTop } from './stage.js';
import { juiceWave, poseSiegeBall, poseWave, siegeBall } from './superprops3d.js';
import { BLASTS } from './supers.js';
import { Legs, Stride } from './stride.js';

const THREE_URL = './vendor/three.module.js'; // Three.js r170, MIT, vendored: no CDN, no build step

// Slot ring & HUD colors matching P1..P4 readability.
const SLOT_COLORS = [0xff4d6d, 0x3da5ff, 0xffc93c, 0x4be07a];
const SLOT_CSS = ['#ff4d6d', '#3da5ff', '#ffc93c', '#4be07a'];

const SHORT_SCREEN = 500; // CSS px: under this (a phone on its side) the damage cards shrink
const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));
const lerp = (a, b, t) => a + (b - a) * t;

/** Convert simulation coordinates (+y down, origin at stage top centre) to Three.js (+y up). */
const toY = (y) => -y;

/** Glossy toy / cel-adjacent plastic PBR material factory. */
function toyMat(THREE, color, {
  roughness = 0.34,
  metalness = 0.08,
  emissive = 0x000000,
  emissiveIntensity = 0,
  transparent = false,
  opacity = 1,
  side,
} = {}) {
  const opts = { color, roughness, metalness, emissive, emissiveIntensity, transparent, opacity };
  if (side !== undefined) opts.side = side;
  return new THREE.MeshStandardMaterial(opts);
}

/** Generate a crisp repeating hazard-stripe CanvasTexture for Construction Site (no external assets). */
function makeHazardTexture(THREE) {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 32;
  const ctx = c.getContext?.('2d');
  if (!ctx) return null;
  ctx.fillStyle = '#f5b700';
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.fillStyle = '#1f232c';
  for (let x = -32; x < 160; x += 32) {
    ctx.beginPath();
    ctx.moveTo(x, 32);
    ctx.lineTo(x + 16, 32);
    ctx.lineTo(x + 32, 0);
    ctx.lineTo(x + 16, 0);
    ctx.closePath();
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(8, 1);
  return tex;
}

/** The Hover Deck's plating: dark steel panels, fine seams and a scatter of wear. */
function makeDeckTexture(THREE) {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const ctx = c.getContext?.('2d');
  if (!ctx) return null;
  ctx.fillStyle = '#566079';
  ctx.fillRect(0, 0, c.width, c.height);
  for (let i = 0; i < 2600; i++) {
    ctx.fillStyle = Math.random() < 0.5 ? 'rgba(255, 255, 255, 0.035)' : 'rgba(0, 0, 0, 0.09)';
    ctx.fillRect(Math.random() * c.width, Math.random() * c.height, 1 + Math.random() * 3, 1);
  }
  // Two staggered rows of plates: a dark seam with a catch of light under it.
  const seam = (x, y, w, h) => {
    ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
    ctx.fillRect(x, y, w, h);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.07)';
    ctx.fillRect(x + (w < h ? w : 0), y + (w < h ? 0 : h), w < h ? 2 : w, w < h ? h : 2);
  };
  seam(0, 0, c.width, 3);
  seam(0, 128, c.width, 3);
  seam(0, 0, 3, 128);
  seam(256, 128, 3, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(3, 1);
  return tex;
}

/** A soft round glow with a hot centre, for hit flashes. */
function makeFlashTexture(THREE) {
  if (typeof document === 'undefined') return null;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const ctx = c.getContext?.('2d');
  if (!ctx) return null;
  const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
  g.addColorStop(0, 'rgba(255, 255, 255, 1)');
  g.addColorStop(0.22, 'rgba(255, 255, 255, 0.85)');
  g.addColorStop(0.5, 'rgba(255, 255, 255, 0.22)');
  g.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}

function makeCapsule(THREE, radius, length, mat, { castShadow = true, receiveShadow = false } = {}) {
  const mesh = new THREE.Mesh(new THREE.CapsuleGeometry(radius, Math.max(0.1, length), 10, 18), mat);
  mesh.castShadow = castShadow;
  mesh.receiveShadow = receiveShadow;
  return mesh;
}

function makeBox(THREE, w, h, d, mat, { castShadow = true, receiveShadow = true } = {}) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  mesh.castShadow = castShadow;
  mesh.receiveShadow = receiveShadow;
  return mesh;
}

function makeSphere(THREE, r, mat, { seg = 22, castShadow = true, receiveShadow = false } = {}) {
  const mesh = new THREE.Mesh(new THREE.SphereGeometry(r, seg, seg), mat);
  mesh.castShadow = castShadow;
  mesh.receiveShadow = receiveShadow;
  return mesh;
}

/** Build a 5-point raised star shape for Chud's action-hero belt buckle. */
function makeStarMesh(THREE, outerR, innerR, depth, mat) {
  const shape = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? outerR : innerR;
    const a = (i * Math.PI) / 5 - Math.PI / 2;
    const x = Math.cos(a) * r;
    const y = Math.sin(a) * r;
    if (i === 0) shape.moveTo(x, y);
    else shape.lineTo(x, y);
  }
  shape.closePath();
  const geo = new THREE.ExtrudeGeometry(shape, { depth, bevelEnabled: true, bevelThickness: depth * 0.25, bevelSize: innerR * 0.12, bevelSegments: 2 });
  geo.center();
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = true;
  return mesh;
}

/** Chud from primitives: only the fallback for when his model (model3d.js) didn't load. Builds his "classic buff quiff action-hero" head, torso, and scarf. */
function buildChudHero(THREE, s, alt, torsoGroup, headGroup, flashMats, extras) {
  // High-contrast action-hero palette:
  // P1: warm golden skin, deep crimson bomber jacket, crisp white tee, dark navy pants, gold buckle, sky-cyan shades.
  // P2: royal cobalt jacket, cream tee, charcoal pants, amber shades, coral scarf.
  const skinMat = toyMat(THREE, 0xf2ad78, { roughness: 0.42 });
  const skinShadeMat = toyMat(THREE, 0xd88c59, { roughness: 0.48 });
  const jacketMat = toyMat(THREE, alt ? 0x2563eb : 0xc8233f, { roughness: 0.3, metalness: 0.08 });
  const jacketTrimMat = toyMat(THREE, alt ? 0x1d4ed8 : 0x99162e, { roughness: 0.36 });
  const teeMat = toyMat(THREE, 0xf8f9fc, { roughness: 0.48 });
  const hairMat = toyMat(THREE, alt ? 0x252a48 : 0x341c38, { roughness: 0.26, metalness: 0.1 });
  const hairShineMat = toyMat(THREE, alt ? 0x5664a8 : 0x6c3d75, { roughness: 0.18, metalness: 0.16 });
  const scarfMat = toyMat(THREE, alt ? 0xff6b81 : 0xffbe3b, { roughness: 0.38 });
  const darkMat = toyMat(THREE, 0x1d1a30, { roughness: 0.42 });
  const goldMat = toyMat(THREE, 0xffd447, { roughness: 0.2, metalness: 0.72 });
  const lensMat = toyMat(THREE, alt ? 0xffb347 : 0x5ee7ff, {
    roughness: 0.06,
    metalness: 0.55,
    emissive: alt ? 0xd97706 : 0x1b8fb8,
    emissiveIntensity: 0.38,
  });
  const whiteMat = toyMat(THREE, 0xffffff, { roughness: 0.18 });

  flashMats.push(skinMat, jacketMat, teeMat, scarfMat);

  // ---- Buff Action-Hero Torso ----
  // Broad heroic V-taper chest
  const chest = makeCapsule(THREE, 14.5 * s, 13 * s, jacketMat);
  chest.scale.set(1.12, 1.0, 0.92);
  chest.position.set(0, 32 * s, 0);
  torsoGroup.add(chest);

  // Tapered waist tucked into belt
  const waist = makeCapsule(THREE, 10.2 * s, 7 * s, teeMat);
  waist.scale.set(1.0, 1.0, 0.88);
  waist.position.set(0, 21.5 * s, 0);
  torsoGroup.add(waist);

  // Open jacket inner white tee panel (facing front +X)
  const teeFront = makeBox(THREE, 7.5 * s, 21 * s, 13.5 * s, teeMat);
  teeFront.position.set(11.8 * s, 30 * s, 0);
  torsoGroup.add(teeFront);

  // Crisp jacket lapels flanking the white tee
  for (const zSign of [-1, 1]) {
    const lapel = makeBox(THREE, 5.2 * s, 19 * s, 4.6 * s, jacketTrimMat);
    lapel.position.set(12.8 * s, 33 * s, zSign * 8.2 * s);
    lapel.rotation.x = zSign * -0.18;
    lapel.rotation.z = -0.08;
    torsoGroup.add(lapel);
  }

  // Broad raised collar framing the neck
  const collar = new THREE.Mesh(new THREE.TorusGeometry(11.5 * s, 3.0 * s, 10, 22, Math.PI * 1.45), jacketTrimMat);
  collar.rotation.x = Math.PI / 2;
  collar.rotation.z = Math.PI * 0.28;
  collar.position.set(-0.5 * s, 43 * s, 0);
  collar.castShadow = true;
  torsoGroup.add(collar);

  // Sculpted deltoid shoulder caps
  for (const zSign of [-1, 1]) {
    const delt = makeSphere(THREE, 8.2 * s, jacketMat);
    delt.scale.set(1.08, 0.92, 0.95);
    delt.position.set(0, 38.5 * s, zSign * 13.2 * s);
    torsoGroup.add(delt);
  }

  // Oversized championship / action-hero belt + raised gold star buckle (focal point for hip thrust!)
  const belt = makeCapsule(THREE, 3.4 * s, 19 * s, darkMat);
  belt.rotation.z = Math.PI / 2;
  belt.scale.set(1.0, 1.18, 1.0);
  belt.position.set(0, 19.2 * s, 0);
  torsoGroup.add(belt);

  const bucklePlate = new THREE.Mesh(new THREE.CylinderGeometry(6.4 * s, 6.4 * s, 3.4 * s, 20), goldMat);
  bucklePlate.rotation.z = Math.PI / 2;
  bucklePlate.position.set(10.8 * s, 19.2 * s, 0);
  bucklePlate.castShadow = true;
  torsoGroup.add(bucklePlate);

  const buckleStar = makeStarMesh(THREE, 4.4 * s, 1.9 * s, 1.6 * s, jacketMat);
  buckleStar.rotation.y = Math.PI / 2;
  buckleStar.position.set(12.9 * s, 19.2 * s, 0);
  torsoGroup.add(buckleStar);

  // Two-segment trailing scarf with notched tail tip
  const scarfWrap = new THREE.Mesh(new THREE.TorusGeometry(11.6 * s, 3.0 * s, 10, 22), scarfMat);
  scarfWrap.rotation.x = Math.PI / 2;
  scarfWrap.position.set(0, 42.2 * s, 0);
  scarfWrap.castShadow = true;
  torsoGroup.add(scarfWrap);

  const scarfTailA = new THREE.Group();
  scarfTailA.position.set(-10.5 * s, 41.2 * s, 0);
  const tailMeshA = makeBox(THREE, 15 * s, 4.0 * s, 6.6 * s, scarfMat);
  tailMeshA.position.set(-6.5 * s, 0, 0);
  scarfTailA.add(tailMeshA);

  const scarfTailB = new THREE.Group();
  scarfTailB.position.set(-13 * s, 0, 0);
  const tailMeshB = makeBox(THREE, 12 * s, 3.2 * s, 5.4 * s, scarfMat);
  tailMeshB.position.set(-5.5 * s, 0, 0);
  scarfTailB.add(tailMeshB);

  // Notched split-tail ends
  for (const zSign of [-1, 1]) {
    const tip = makeBox(THREE, 6 * s, 2.8 * s, 2.2 * s, scarfMat);
    tip.position.set(-12.5 * s, 0, zSign * 1.9 * s);
    tip.rotation.y = zSign * 0.22;
    scarfTailB.add(tip);
  }
  scarfTailA.add(scarfTailB);
  torsoGroup.add(scarfTailA);
  extras.scarfA = scarfTailA;
  extras.scarfB = scarfTailB;

  // ---- Sculpted head ----
  headGroup.position.set(1.5 * s, 57.5 * s, 0);
  const beardMat = toyMat(THREE, alt ? 0x20243a : 0x2b1d2e, { roughness: 0.52 });

  // Thick muscular neck
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(8.2 * s, 9.2 * s, 11 * s, 14), skinShadeMat);
  neck.position.set(-1 * s, -13.5 * s, 0);
  neck.castShadow = true;
  headGroup.add(neck);

  // Upper skull
  const skull = makeSphere(THREE, 14.8 * s, skinMat);
  skull.scale.set(1.06, 0.94, 0.96);
  headGroup.add(skull);

  // Dramatically sculpted wide boxy jawline + hollowed cheekbone plane
  const jaw = makeBox(THREE, 22.0 * s, 12.6 * s, 19.8 * s, skinMat);
  jaw.position.set(4.8 * s, -7.8 * s, 0);
  headGroup.add(jaw);

  const chin = makeBox(THREE, 11.0 * s, 9.2 * s, 14.5 * s, beardMat);
  chin.position.set(11.4 * s, -10.8 * s, 0);
  headGroup.add(chin);

  // Thick trimmed beard wrapping jaw + mustache
  const jawBeard = makeBox(THREE, 21.6 * s, 8.2 * s, 20.6 * s, beardMat);
  jawBeard.position.set(3.2 * s, -10.4 * s, 0);
  headGroup.add(jawBeard);

  const mustache = makeBox(THREE, 4.6 * s, 3.0 * s, 12.2 * s, beardMat, { castShadow: false });
  mustache.position.set(15.2 * s, -5.2 * s, 0);
  headGroup.add(mustache);

  // Sharp cheekbone ridges
  for (const zSign of [-1, 1]) {
    const cheek = makeBox(THREE, 9.0 * s, 3.4 * s, 3.0 * s, skinShadeMat, { castShadow: false });
    cheek.position.set(10.0 * s, -1.5 * s, zSign * 10.6 * s);
    cheek.rotation.z = -0.18;
    headGroup.add(cheek);
  }

  // Ears
  for (const zSign of [-1, 1]) {
    const ear = makeSphere(THREE, 4.0 * s, skinShadeMat);
    ear.scale.set(0.65, 1.1, 0.55);
    ear.position.set(-6 * s, -0.5 * s, zSign * 14.4 * s);
    headGroup.add(ear);
  }

  // Strong sculpted nose
  const nose = makeSphere(THREE, 3.9 * s, skinMat);
  nose.scale.set(1.22, 0.94, 0.84);
  nose.position.set(16.2 * s, -1.4 * s, 0);
  headGroup.add(nose);

  // Short slicked-back dark hair (no tall pompadour) + glossy sheen ridge
  const hairBase = makeSphere(THREE, 15.6 * s, hairMat);
  hairBase.scale.set(1.16, 0.68, 1.06);
  hairBase.position.set(-2.8 * s, 9.4 * s, 0);
  headGroup.add(hairBase);

  const slickedBack = makeCapsule(THREE, 9.2 * s, 13 * s, hairMat);
  slickedBack.rotation.z = Math.PI / 2 + 0.16;
  slickedBack.scale.set(1.0, 1.05, 1.12);
  slickedBack.position.set(-5.2 * s, 11.4 * s, 0);
  headGroup.add(slickedBack);

  const hairShine = makeCapsule(THREE, 1.9 * s, 13 * s, hairShineMat, { castShadow: false });
  hairShine.rotation.z = Math.PI / 2 + 0.16;
  hairShine.position.set(-3.0 * s, 16.4 * s, 2.0 * s);
  headGroup.add(hairShine);

  // Sideburns tying slicked hair straight into the beard
  for (const zSign of [-1, 1]) {
    const burn = makeBox(THREE, 4.8 * s, 15 * s, 2.6 * s, beardMat);
    burn.position.set(-2.5 * s, -1.0 * s, zSign * 13.8 * s);
    headGroup.add(burn);
  }

  // Intense squinted eyes + heavily furrowed thick dark eyebrows
  for (const zSign of [-1, 1]) {
    const brow = makeBox(THREE, 4.2 * s, 2.8 * s, 6.8 * s, beardMat, { castShadow: false });
    brow.position.set(14.6 * s, 4.6 * s, zSign * 5.2 * s);
    brow.rotation.x = zSign * 0.24;
    headGroup.add(brow);

    const eye = makeBox(THREE, 2.0 * s, 1.8 * s, 4.2 * s, darkMat, { castShadow: false });
    eye.position.set(14.8 * s, 2.0 * s, zSign * 5.2 * s);
    headGroup.add(eye);

    const eyeGlint = makeSphere(THREE, 0.7 * s, whiteMat, { castShadow: false });
    eyeGlint.position.set(15.6 * s, 2.4 * s, zSign * 4.8 * s);
    headGroup.add(eyeGlint);
  }

  // Broad confident toothy grin
  const grin = makeBox(THREE, 2.8 * s, 3.8 * s, 11.4 * s, whiteMat, { castShadow: false });
  grin.position.set(15.6 * s, -7.8 * s, 0.6 * s);
  grin.rotation.z = 0.06;
  headGroup.add(grin);

  return {
    armMat: jacketMat,
    forearmMat: skinMat,
    handMat: whiteMat,
    pantMat: toyMat(THREE, alt ? 0x1e293b : 0x263156, { roughness: 0.44 }),
    bootMat: darkMat,
  };
}

/** Sparks that aren't the usual amber. */
const SPARKS = { batted: 0xffffff, collapse: 0xffffff, warp: 0xb9a2ff, hairfull: 0x9fd8ff };

/** Which rig draws a fighter. The boss has no art of its own: it is the jug at twice the size. */
export function rigKey(f) {
  if (f.kind === 'dummy') return 'dummy';
  if (f.p?.bicorne) return 'napoleon';
  if (f.p?.hair) return 'professor';
  return bobbleKey(f) ?? (f.p?.jug ? 'kettle' : (f.p?.art ?? 'brawler'));
}

/** The training dummy: a padded post with a target, the 2D one's colours. */
function buildDummy(THREE, s, group, flashMats) {
  const body = toyMat(THREE, 0x8fa6d6, { roughness: 0.34 });
  const base = toyMat(THREE, 0x3b4366, { roughness: 0.5 });
  const red = toyMat(THREE, 0xff5e7a, { roughness: 0.3 });
  const white = toyMat(THREE, 0xf4f7ff, { roughness: 0.3 });
  flashMats.push(body, base, red, white);
  const add = (mesh, x, y, z) => {
    mesh.position.set(x * s, y * s, z * s);
    mesh.castShadow = true;
    group.add(mesh);
    return mesh;
  };
  const disc = (r, h, mat) => new THREE.Mesh(new THREE.CylinderGeometry(r * s, r * s, h * s, 24), mat);
  add(disc(23, 8, base), 0, 4, 0);
  add(makeCapsule(THREE, 17 * s, 30 * s, body), 0, 40, 0);
  // The target faces the camera.
  [[11, red], [7.5, white], [4, red]].forEach(([r, mat], i) => {
    add(disc(r, 1.5, mat), 0, 34, 17 + i * 0.8).rotation.x = Math.PI / 2;
  });
  add(makeBox(THREE, 22 * s, 7 * s, 4 * s, base), 0, 56, 14.5);
  add(disc(1.2, 10, base), 0, 76, 0);
  add(makeSphere(THREE, 3.6 * s, toyMat(THREE, 0xffd84a, { emissive: 0xffb300, emissiveIntensity: 0.6 })), 0, 82, 0);
}

/**
 * Build a chunky 3D fighter rig.
 * Pivot hierarchy (facing +X, origin at feet, +Y up):
 *   root -> facing -> bodyPivot -> torsoGroup, headGroup, limbs
 * A fighter whose model loaded (`models`, models3d.js) is a skinned FighterModel in `facing` instead (rig.model).
 */
function buildFighterRig(THREE, fighter, models = {}) {
  const L = layoutOf(fighter);
  const s = L.scale;
  const key = rigKey(fighter);
  const alt = fighter.slot % 2 === 1;
  const slotColor = SLOT_COLORS[fighter.slot % SLOT_COLORS.length];

  const root = new THREE.Group();
  const facing = new THREE.Group();
  root.add(facing);

  const bodyPivot = new THREE.Group();
  facing.add(bodyPivot);

  const shadowRing = new THREE.Mesh(
    new THREE.RingGeometry(16 * s, 23 * s, 32),
    new THREE.MeshBasicMaterial({ color: slotColor, transparent: true, opacity: 0.78, side: THREE.DoubleSide, depthWrite: false }),
  );
  shadowRing.rotation.x = -Math.PI / 2;
  shadowRing.position.y = 1.2;
  root.add(shadowRing);

  const torsoGroup = new THREE.Group();
  bodyPivot.add(torsoGroup);

  const headGroup = new THREE.Group();
  bodyPivot.add(headGroup);

  const flashMats = [];
  const extras = {};

  const loaded = models[key]; // models3d.js
  const model = loaded ? new FighterModel(THREE, loaded.spec, loaded.glb, { alt, height: L.height, clips: loaded.clips }) : null;
  if (model) facing.add(model.object);
  const grapple = model && new Grapple(THREE, model, key, root, facing);
  // Steps as long as he is fast, and one pose into the next.
  const stride = model && new Stride(model, key, new Legs(THREE, model));
  if (stride) model.mood = (world, hips, c, f, alpha) => stride.pose(world, hips, alpha);
  const flow = model && new Flow(THREE, model, { held: key === 'slugger' });

  let limbStyle;
  if (model) {
    limbStyle = null; // the model has its own limbs
  } else if (key === 'dummy') {
    buildDummy(THREE, s, torsoGroup, flashMats);
  } else if (key === 'brawler') {
    limbStyle = buildChudHero(THREE, s, alt, torsoGroup, headGroup, flashMats, extras);
  } else if (key === 'napoleon') {
    limbStyle = buildEmperor(THREE, s, alt, torsoGroup, headGroup, bodyPivot, flashMats, extras);
  } else if (key === 'professor') {
    limbStyle = buildSage(THREE, s, alt, torsoGroup, headGroup, flashMats);
  } else {
    const skinColor = key === 'pip' ? 0x62d94e : 0xffbd86;
    const bodyColor = key === 'kettle'
      ? (alt ? 0x9a4fe0 : 0xff9a1f)
      : key === 'pip'
        ? (alt ? 0xff7fb0 : 0x5bd149)
        : key === 'slugger'
          ? (alt ? 0x2f8fe0 : 0xe2473b)
          : (alt ? 0x6ad8b4 : 0xb896ff);
    const accentColor = key === 'kettle' ? 0x3fbf5a : key === 'slugger' ? 0x273a8f : 0x222038;

    const skinMat = toyMat(THREE, skinColor, { roughness: 0.42 });
    const bodyMat = toyMat(THREE, bodyColor, { roughness: 0.28, metalness: 0.06 });
    const accentMat = toyMat(THREE, accentColor, { roughness: 0.24, metalness: 0.14 });
    const darkMat = toyMat(THREE, 0x231f36, { roughness: 0.45 });
    flashMats.push(skinMat, bodyMat, accentMat);

    if (key === 'kettle') {
      // Full-jug silhouette: entire upper body from hips up is one glass pitcher.
      const glassMat = toyMat(THREE, 0xe6f6ff, { roughness: 0.08, metalness: 0.14, transparent: true, opacity: 0.44 });
      const jugBody = makeSphere(THREE, 31 * s, glassMat);
      jugBody.scale.set(1.02, 1.12, 1.02);
      jugBody.position.set(0, 42 * s, 0);
      torsoGroup.add(jugBody);

      const juiceMat = toyMat(THREE, bodyColor, { roughness: 0.18, emissive: bodyColor, emissiveIntensity: 0.22 });
      const juice = makeSphere(THREE, 25.5 * s, juiceMat);
      juice.scale.set(1.0, 0.96, 1.0);
      juice.position.set(0, 38 * s, 0);
      torsoGroup.add(juice);
      extras.juice = juice;

      // Frothy foam top cap inside jug
      const foam = new THREE.Mesh(new THREE.CylinderGeometry(20 * s, 22 * s, 4 * s, 20), toyMat(THREE, 0xffe9be, { roughness: 0.35 }));
      foam.position.set(0, 56 * s, 0);
      torsoGroup.add(foam);

      // Green hip band wrapping base of jug
      const band = new THREE.Mesh(new THREE.TorusGeometry(23 * s, 5 * s, 10, 24), accentMat);
      band.rotation.x = Math.PI / 2;
      band.position.set(0, 17 * s, 0);
      band.castShadow = true;
      torsoGroup.add(band);

      // Pitcher neck, pouring lip & chunky ribbed green screw cap
      const neck = new THREE.Mesh(new THREE.CylinderGeometry(16 * s, 19 * s, 13 * s, 20), glassMat);
      neck.position.set(0, 72 * s, 0);
      torsoGroup.add(neck);

      const spout = makeBox(THREE, 12 * s, 8 * s, 10 * s, glassMat, { castShadow: false });
      spout.position.set(15 * s, 74 * s, 0);
      spout.rotation.z = 0.28;
      torsoGroup.add(spout);

      const cap = new THREE.Mesh(new THREE.CylinderGeometry(15 * s, 16 * s, 9 * s, 20), accentMat);
      cap.position.set(0, 81 * s, 0);
      cap.castShadow = true;
      torsoGroup.add(cap);

      // Curved glass handle on the back of the jug
      const handle = new THREE.Mesh(new THREE.TorusGeometry(15 * s, 4.4 * s, 10, 22, Math.PI * 1.25), glassMat);
      handle.position.set(-28 * s, 46 * s, 0);
      handle.rotation.z = Math.PI * 0.38;
      torsoGroup.add(handle);

      // Cartoon eyes + open laughing mouth right on the front glass belly
      for (const zSign of [-1, 1]) {
        const eyeW = makeSphere(THREE, 4.6 * s, toyMat(THREE, 0xffffff, { roughness: 0.2 }), { castShadow: false });
        eyeW.position.set(25.5 * s, 47 * s, zSign * 8.2 * s);
        torsoGroup.add(eyeW);
        const pupil = makeSphere(THREE, 2.5 * s, darkMat, { castShadow: false });
        pupil.position.set(29.0 * s, 47 * s, zSign * 8.2 * s);
        torsoGroup.add(pupil);
      }
      const mouth = makeBox(THREE, 3.2 * s, 9.5 * s, 18 * s, toyMat(THREE, 0x4a0f22, { roughness: 0.35 }), { castShadow: false });
      mouth.position.set(26.5 * s, 34 * s, 0);
      torsoGroup.add(mouth);
      const tongue = makeBox(THREE, 3.4 * s, 3.8 * s, 11 * s, toyMat(THREE, 0xff6f8e, { roughness: 0.3 }), { castShadow: false });
      tongue.position.set(27.0 * s, 31 * s, 0);
      torsoGroup.add(tongue);
    } else if (key === 'pip') {
      const torso = makeSphere(THREE, 8.5 * s, bodyMat);
      torso.position.set(0, 15 * s, 0);
      torsoGroup.add(torso);
      headGroup.position.set(1 * s, 35 * s, 0);
      headGroup.add(makeSphere(THREE, 16 * s, bodyMat));
      const leafMat = toyMat(THREE, 0x35b343, { roughness: 0.35 });
      for (const dir of [-1, 1]) {
        const leaf = makeSphere(THREE, 7 * s, leafMat);
        leaf.scale.set(1.7, 0.42, 0.7);
        leaf.position.set(dir * 9 * s, 18 * s, 0);
        leaf.rotation.z = dir * -0.45;
        headGroup.add(leaf);
      }
      for (const zSign of [-1, 1]) {
        const eye = makeSphere(THREE, 2.6 * s, darkMat);
        eye.position.set(14 * s, 1 * s, zSign * 5.2 * s);
        headGroup.add(eye);
      }
    } else if (key === 'slugger') {
      const jersey = makeBox(THREE, 46 * s, 48 * s, 34 * s, bodyMat);
      jersey.position.set(0, 46 * s, 0);
      torsoGroup.add(jersey);
      const pants = makeBox(THREE, 26 * s, 18 * s, 24 * s, toyMat(THREE, 0xece6dc, { roughness: 0.45 }));
      pants.position.set(0, 18 * s, 0);
      torsoGroup.add(pants);
      headGroup.position.set(3 * s, 80 * s, 0);
      headGroup.add(makeSphere(THREE, 10 * s, skinMat));
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(10.5 * s, 10.5 * s, 6 * s, 16), accentMat);
      cap.position.set(0, 6 * s, 0);
      headGroup.add(cap);
      const brim = makeBox(THREE, 14 * s, 2.5 * s, 16 * s, accentMat);
      brim.position.set(8 * s, 4 * s, 0);
      headGroup.add(brim);
    } else {
      const hoodie = makeCapsule(THREE, 11 * s, 16 * s, bodyMat);
      hoodie.position.set(0, 29 * s, 0);
      torsoGroup.add(hoodie);
      headGroup.position.set(2 * s, 58 * s, 0);
      headGroup.add(makeBox(THREE, 22 * s, 24 * s, 18 * s, skinMat));
      const hair = makeBox(THREE, 25 * s, 10 * s, 20 * s, toyMat(THREE, 0x4f3224, { roughness: 0.4 }));
      hair.position.set(1 * s, 12 * s, 0);
      headGroup.add(hair);
    }
    limbStyle = { armMat: bodyMat, forearmMat: bodyMat, handMat: skinMat, pantMat: bodyMat, bootMat: darkMat };
  }

  // Articulated chunky limbs (Chud gets buff rolled-sleeve upper arms + muscular forearms!).
  const armLen = (key === 'slugger' ? 24 : key === 'pip' ? 10 : key === 'brawler' ? 18 : 16) * s;
  const armR = (key === 'slugger' ? 6.5 : key === 'pip' ? 3.2 : key === 'brawler' ? 5.2 : 4.6) * s;
  const legLen = (key === 'pip' ? 9 : 14) * s;
  const legR = (key === 'kettle' ? 5.6 : key === 'pip' ? 3.4 : key === 'brawler' ? 5.1 : 4.8) * s;

  const makeArm = (zOff) => {
    const pivot = new THREE.Group();
    pivot.position.set(0, (key === 'slugger' ? 56 : key === 'pip' ? 20 : 38) * s, zOff * s);
    if (key === 'brawler') {
      // Rolled-sleeve bomber upper arm + muscular exposed forearm
      const sleeve = makeCapsule(THREE, armR * 1.06, armLen * 0.25, limbStyle.armMat);
      sleeve.position.set(0, -armLen * 0.24, 0);
      pivot.add(sleeve);
      const forearm = makeCapsule(THREE, armR * 0.92, armLen * 0.34, limbStyle.forearmMat);
      forearm.position.set(0, -armLen * 0.6, 0);
      pivot.add(forearm);
      // Taped hero wrist wrap
      const wrap = new THREE.Mesh(new THREE.CylinderGeometry(armR * 0.92, armR * 0.88, 3.2 * s, 12), limbStyle.handMat);
      wrap.position.set(0, -armLen * 0.78, 0);
      pivot.add(wrap);
    } else {
      const mesh = makeCapsule(THREE, armR, armLen * 0.55, limbStyle.armMat);
      mesh.position.set(0, -armLen * 0.48, 0);
      pivot.add(mesh);
    }
    const hand = makeSphere(THREE, armR * (key === 'brawler' ? 1.32 : 1.24), limbStyle.handMat);
    hand.position.set(0, -armLen * 0.95, 0);
    pivot.add(hand);

    if (key === 'slugger' && zOff > 0) {
      const bat = new THREE.Mesh(new THREE.CylinderGeometry(3.8 * s, 1.9 * s, 46 * s, 12), toyMat(THREE, 0xd39250, { roughness: 0.32 }));
      bat.position.set(10 * s, -armLen * 0.9, 0);
      bat.rotation.z = Math.PI * 0.35;
      bat.castShadow = true;
      pivot.add(bat);
    } else if (key === 'looks' && zOff > 0) {
      const phone = makeBox(THREE, 3.2 * s, 7.5 * s, 4.5 * s, toyMat(THREE, 0x26213a, { roughness: 0.2, emissive: 0x62d4ff, emissiveIntensity: 0.45 }));
      phone.position.set(3 * s, -armLen * 0.95, 0);
      pivot.add(phone);
    }
    if (key === 'napoleon' && zOff > 0) armEmperor(THREE, s, extras, pivot, armLen * 0.95);
    bodyPivot.add(pivot);
    return pivot;
  };

  const makeLeg = (zOff) => {
    const pivot = new THREE.Group();
    pivot.position.set(0, (key === 'pip' ? 10 : 15.5) * s, zOff * s);
    const mesh = makeCapsule(THREE, legR, legLen * 0.5, limbStyle.pantMat);
    mesh.position.set(0, -legLen * 0.45, 0);
    pivot.add(mesh);
    const shoe = makeBox(THREE, legR * 3.0, legR * 1.4, legR * 2.15, limbStyle.bootMat);
    shoe.position.set(legR * 0.72, -legLen * 0.92, 0);
    pivot.add(shoe);
    bodyPivot.add(pivot);
    return pivot;
  };

  // The dummy has no limbs: empty pivots, so posing it needs no special case.
  const limb = (make, z) => (model ? null : key === 'dummy' ? new THREE.Group() : make(z));
  const shoulder = key === 'brawler' ? 13.5 : key === 'napoleon' ? 15 : 11;
  const frontArm = limb(makeArm, shoulder);
  const backArm = limb(makeArm, -shoulder);
  const frontLeg = limb(makeLeg, 6.4);
  const backLeg = limb(makeLeg, -6.4);

  // Shield bubble
  const shield = makeSphere(
    THREE,
    46 * s,
    toyMat(THREE, slotColor, { roughness: 0.08, transparent: true, opacity: 0.32, emissive: slotColor, emissiveIntensity: 0.45 }),
    { seg: 24, castShadow: false },
  );
  shield.position.y = 40 * s;
  shield.visible = false;
  root.add(shield);

  // Debug hurtbox wireframe
  const hurtWire = new THREE.LineSegments(
    new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 20)),
    new THREE.LineBasicMaterial({ color: 0x3b82f6 }),
  );
  hurtWire.visible = false;
  root.add(hurtWire);

  // How tall this rig stands (wu), for its name tag: the 2D art (heightOf) has a bigger head.
  const tall = model ? L.height : new THREE.Box3().setFromObject(facing).max.y;

  return {
    model,
    grapple,
    stride,
    flow,
    tall,
    root,
    facing,
    bodyPivot,
    torsoGroup,
    headGroup,
    frontArm,
    backArm,
    frontLeg,
    backLeg,
    shadowRing,
    shield,
    hurtWire,
    extras,
    mats: flashMats,
    scale: s,
    key,
  };
}

/** Build static stage meshes + procedural textures from `stage.js` geometry. */
function buildStageGroup(THREE, stage) {
  const group = new THREE.Group();
  const isConstruction = stage.key === 'construction';
  const hazardTex = isConstruction ? makeHazardTexture(THREE) : null;
  const deckTex = !isConstruction ? makeDeckTexture(THREE) : null;

  for (const s of stage.solids) {
    const w = s.right - s.left;
    const h = s.bottom - s.top;
    const d = s.girder ? 64 : 156;
    const bodyMat = isConstruction
      ? toyMat(THREE, 0x626978, { roughness: 0.52, metalness: 0.14 })
      : deckTex
        ? new THREE.MeshStandardMaterial({ map: deckTex, roughness: 0.38, metalness: 0.22 })
        : toyMat(THREE, 0x26314a, { roughness: 0.42, metalness: 0.18 });
    const mesh = makeBox(THREE, w, h, d, bodyMat);
    mesh.position.set((s.left + s.right) / 2, toY((s.top + s.bottom) / 2), 0);
    group.add(mesh);

    // Beveled glowing front rail / hazard stripe curb
    const trimMat = isConstruction && hazardTex
      ? new THREE.MeshStandardMaterial({ map: hazardTex, roughness: 0.36, metalness: 0.12 })
      : toyMat(THREE, isConstruction ? 0xf5b700 : 0xa9d8ee, {
        roughness: 0.3,
        metalness: 0.35,
        emissive: isConstruction ? 0x664400 : 0x3f87ad,
        emissiveIntensity: isConstruction ? 0.15 : 0.35,
      });
    const tall = isConstruction ? 10 : 5; // the Hover Deck's edge is a thin light line
    const trim = makeBox(THREE, w + 8, tall, d + 10, trimMat);
    trim.position.set((s.left + s.right) / 2, toY(s.top + 0.8 + tall / 2), 0); // just under the deck's top face, or they flicker
    group.add(trim);
  }

  // Pass-through platforms (store seesaw mesh ref if present)
  let seesawMesh = null;
  for (const p of stage.platforms) {
    const w = p.right - p.left;
    const isSeesaw = p.id === 'seesaw';
    const mat = isSeesaw && hazardTex
      ? new THREE.MeshStandardMaterial({ map: hazardTex, roughness: 0.32, metalness: 0.18 })
      : toyMat(THREE, isSeesaw ? 0xf5b700 : isConstruction ? 0x70798c : 0x3a506b, {
        roughness: 0.28,
        emissive: isSeesaw ? 0x805500 : 0x264b75,
        emissiveIntensity: 0.28,
      });
    const plat = makeBox(THREE, w, 12, 114, mat);
    plat.position.set((p.left + p.right) / 2, toY(p.top + 6), 0);
    group.add(plat);
    if (!isConstruction) {
      const edge = makeBox(THREE, w + 2, 3, 116, toyMat(THREE, 0xa9d8ee, { emissive: 0x3f87ad, emissiveIntensity: 0.35 }));
      edge.position.set((p.left + p.right) / 2, toY(p.top + 2.3), 0);
      group.add(edge);
    }
    if (isSeesaw) {
      seesawMesh = plat;
      // Grounded fulcrum pedestal under seesaw pivot
      const fulcrum = new THREE.Mesh(
        new THREE.ConeGeometry(28, 76, 4),
        toyMat(THREE, 0x333946, { roughness: 0.5, metalness: 0.45 }),
      );
      fulcrum.rotation.y = Math.PI / 4;
      fulcrum.position.set(p.pivotX, toY(p.top + 42), 0);
      fulcrum.castShadow = true;
      group.add(fulcrum);
    }
  }

  // Construction Site wrecking ball + chain
  let ballMesh = null;
  let chainMesh = null;
  if (stage.wreckingBall) {
    const wb = stage.wreckingBall;
    chainMesh = makeBox(THREE, 8, wb.length, 8, toyMat(THREE, 0x393e4a, { roughness: 0.5, metalness: 0.65 }));
    ballMesh = makeSphere(THREE, 40, toyMat(THREE, 0x222630, { roughness: 0.28, metalness: 0.76 }));
    group.add(chainMesh, ballMesh);
  }

  return { group, seesawMesh, ballMesh, chainMesh, stageKey: stage.key };
}

/** The corner label: a line for each model that has to be credited. */
export function creditText(credits) {
  return credits.join('\n');
}

/** A marker at the edge of the screen: an arrow toward `m.angle`, or a "!" badge for a hazard. */
function markerSvg(m, color, badge = false) {
  const deg = Math.round((m.angle * 180) / Math.PI);
  const arrow = `<path d="M${badge ? '22 0 L12 -9 L12 9' : '17 0 L-7 -13 L-7 13'} Z" transform="rotate(${deg})" fill="${color}" stroke="#1c1b2e" stroke-width="3" stroke-linejoin="round"/>`;
  const sign = badge
    ? `<circle r="12" fill="${color}" stroke="#1c1b2e" stroke-width="3"/><text y="6" text-anchor="middle" fill="#fff" style="font:900 17px system-ui,sans-serif">!</text>`
    : '';
  return `<svg width="48" height="48" viewBox="-24 -24 48 48" style="position:absolute;left:${Math.round(m.x - 24)}px;top:${Math.round(m.y - 24)}px;overflow:visible">${arrow}${sign}</svg>`;
}

/** Overtime's closing blast zone: hazard-striped bands along it and a red tint beyond, drawn on top. */
function buildSqueeze(THREE) {
  const group = new THREE.Group();
  const over = { transparent: true, depthTest: false, depthWrite: false, fog: false, toneMapped: false };
  const tints = [];
  const bands = [];
  for (let i = 0; i < 4; i++) {
    const tint = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ color: 0xff3250, ...over }));
    const tex = makeHazardTexture(THREE);
    if (tex) tex.colorSpace = THREE.SRGBColorSpace;
    const band = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: tex, ...over }));
    tint.renderOrder = 900;
    band.renderOrder = 901;
    group.add(tint, band);
    tints.push(tint);
    bands.push(band);
  }
  group.visible = false;
  return { group, tints, bands };
}

/** Recursively dispose geometries and materials under a Three.js Object3D. */
function disposeObject(obj) {
  obj?.traverse?.((child) => {
    child.geometry?.dispose?.();
    child.userData?.texture?.dispose(); // a canvas texture of its own (HeatCard)
    if (Array.isArray(child.material)) child.material.forEach((m) => m.dispose?.());
    else child.material?.dispose?.();
  });
}

export class Renderer3D {
  /** `options.fallback`: refuse software graphics, so main.js can carry on in 2D (fallback.js). */
  constructor(canvas, { fallback = false } = {}) {
    this.is3d = true;
    this.canvas = canvas;
    this.fallback = fallback;
    this.onFail = null; // (reason: 'load' or 'lost') main.js switches to 2D
    this.followCam = true;
    this.showBoxes = false;
    this.allowHold = true; // a KO punch-in may freeze the game (off online)
    this.history = []; // the last few seconds of steps, for the instant replay (as in render.js)
    this.replay = null;
    this.clipCanvas = null; // the layers composed, for the KO clip
    // KO moments, run by the 2D renderer's own rules (see SHARED below).
    this.punch = null;
    this.finalAt = null;
    this.kick = null;
    this.cues = [];
    this.effects = []; // 'impact' entries from maybePunch, turned into shockwave rings
    this.reduceMotion =
      typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

    this.width = 1280;
    this.height = 720;
    this.dpr = 1;

    this.THREE = null;
    this.three = null;
    this.scene = null;
    this.camera = null;
    this.stageObj = null;
    this.scenery = null; // sky, backdrop and lights (scene3d.js)
    this.fx = null; // smear trails and dust (fx3d.js)
    this.fighters = new Map();
    this.grappleOf = (id) => this.fighters.get(id)?.grapple;
    this.ragdolls = new Map(); // fighter id → Ragdoll, for fighters with a skinned model
    this.models = {}; // key → { spec, glb, clips } (models3d.js)
    this.projectiles = new Map();
    this.items = new Map();
    this.gadgets = new Map();
    this.particles = [];
    this.rings = [];
    this.hitWirePool = [];
    this.shot = null; // where the camera is (camera3d.js), and where it was a step ago
    this.prevShot = null;
    this.squeeze = null; // the overtime frame
    this.shake = 0;
    this.ready = false;
    this.failed = false;

    // screens.js sets `hud` false behind the title, select and online screens (same as render.js).
    this.hud = true;
    this.hudHtml = '';
    // Lightweight HTML HUD overlay (avoids 2D context conflict on WebGL canvas).
    this.hudEl = document.createElement('div');
    this.hudEl.style.cssText = 'position:fixed;left:0;right:0;bottom:14px;display:flex;justify-content:center;gap:18px;pointer-events:none;z-index:5;font-family:system-ui,-apple-system,sans-serif;';
    canvas.parentElement?.appendChild(this.hudEl);
    // Off-screen markers and overtime's red edges: over the canvas, under the touch controls.
    this.overlayHtml = '';
    this.overlayEl = document.createElement('div');
    this.overlayEl.style.cssText = 'position:fixed;inset:0;overflow:hidden;pointer-events:none;z-index:1;';
    canvas.parentElement?.appendChild(this.overlayEl);
    // The words, tags and KO flare (hud3d.js): a 2D canvas over all of that.
    const top = document.createElement('canvas');
    top.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:1;';
    canvas.parentElement?.appendChild(top);
    this.hud3d = new Hud3D(top, this.reduceMotion);

    this.banner = document.createElement('div');
    this.banner.id = 'credit3d'; // placed by style.css, clear of the touch buttons
    this.banner.textContent = 'Loading 3D…';
    canvas.parentElement?.appendChild(this.banner);

    this.init();
  }

  async init() {
    try {
      const [THREE, models] = await Promise.all([import(THREE_URL), loadModels()]);
      this.models = models;
      this.THREE = THREE;
      // With a 2D view to fall back on, software graphics are not worth trying: too slow to play.
      const renderer = new THREE.WebGLRenderer({ canvas: this.canvas, antialias: true, alpha: false, failIfMajorPerformanceCaveat: this.fallback });
      this.lost = (e) => {
        e.preventDefault();
        this.onFail?.('lost');
      };
      this.canvas.addEventListener('webglcontextlost', this.lost);
      renderer.shadowMap.enabled = true;
      renderer.shadowMap.type = THREE.PCFSoftShadowMap;
      renderer.toneMapping = THREE.ACESFilmicToneMapping;
      renderer.toneMappingExposure = 1.1;
      renderer.setPixelRatio(this.dpr);
      renderer.setSize(this.width, this.height, false);
      this.three = renderer;

      const scene = new THREE.Scene();
      this.scene = scene;

      const camera = new THREE.PerspectiveCamera(40, this.width / Math.max(1, this.height), 20, 14000);
      camera.position.set(0, 120, 740);
      this.camera = camera;

      this.scenery = new Scene3D(THREE, renderer, scene);
      this.fx = new Fx3D(THREE, scene);
      this.squeeze = buildSqueeze(THREE);
      scene.add(this.squeeze.group);

      this.ready = true;
      // A model's credit is a condition of its licence (CC BY 4.0, see CREDITS.md): one per model.
      this.banner.textContent = creditText(Object.values(models).map((m) => m.spec.credit));
    } catch (err) {
      this.failed = true;
      this.banner.textContent = '3D load failed (check network) — use default URL for 2D';
      this.banner.style.background = 'rgba(153,27,27,0.88)';
      console.error('Renderer3D failed to load Three.js:', err);
      this.onFail?.('load');
    }
  }

  /** Take the 3D view down for good: main.js is going back to 2D. */
  dispose() {
    this.ready = false;
    this.canvas.removeEventListener('webglcontextlost', this.lost);
    if (this.scene) this.reset();
    this.three?.dispose();
    for (const el of [this.hudEl, this.overlayEl, this.hud3d.canvas, this.banner]) el.remove();
  }

  resize(width, height, dpr = 1) {
    this.width = Math.max(1, width);
    this.height = Math.max(1, height);
    this.dpr = dpr;
    this.shot = null; // the view changed shape: cut to the new framing
    this.hud3d.resize(this.width, this.height, dpr);
    if (!this.three || !this.camera) return;
    this.three.setPixelRatio(dpr);
    this.three.setSize(this.width, this.height, false);
    this.camera.aspect = this.width / this.height;
    this.camera.updateProjectionMatrix();
  }

  reset() {
    this.history.length = 0;
    if (this.replay) this.hud = this.replay.hud;
    this.replay = null;
    if (!this.scene) return;
    if (this.stageObj) {
      this.scene.remove(this.stageObj.group);
      disposeObject(this.stageObj.group);
      this.stageObj = null;
    }
    this.clearForReplay();
    for (const m of this.projectiles.values()) {
      this.scene.remove(m);
      disposeObject(m);
    }
    this.projectiles.clear();
    for (const m of this.items.values()) {
      this.scene.remove(m);
      disposeObject(m);
    }
    this.items.clear();
    for (const m of this.gadgets.values()) {
      this.scene.remove(m);
      disposeObject(m);
    }
    this.gadgets.clear();
    for (const w of this.hitWirePool) {
      this.scene.remove(w);
      disposeObject(w);
    }
    this.hitWirePool = [];
    this.finalAt = null;
    this.cues = [];
    if (this.squeeze) this.squeeze.group.visible = false;
    this.overlayEl.innerHTML = this.overlayHtml = '';
  }

  /**
   * Drop everything in motion (a new match, or the instant replay, which rebuilds it all from the
   * recorded events): the fighters' rigs and their springs, ragdolls, trails, sparks and the camera.
   */
  clearForReplay() {
    for (const r of this.fighters.values()) {
      this.scene.remove(r.root);
      disposeObject(r.root);
    }
    this.fighters.clear();
    this.ragdolls.clear();
    this.fx?.reset();
    this.hud3d.reset();
    for (const p of [...this.particles, ...this.rings]) {
      this.scene.remove(p.mesh);
      disposeObject(p.mesh);
    }
    this.particles = [];
    this.rings = [];
    this.effects.length = 0;
    this.shake = 0;
    this.punch = null;
    this.kick = null;
    this.shot = null;
  }

  addEvents(events, frame, game = null) {
    if (!this.ready) return;
    // Keep the step for the instant replay, while it still matters (as render.js does).
    const over = game?.phase === 'over' && game.frame - game.overFrame > REPLAY.after;
    if (game && !this.replay && !over) this.record(game, events ?? []);
    this.stepEffects(); // once per simulation step, so effects run at 60 Hz whatever the display rate
    // A KO hit starts a punch-in (flash, shockwave, boom); it and other strong hits kick the camera.
    for (const e of events ?? []) {
      if (e.type !== 'hit' && e.type !== 'throw') continue;
      const punched = !this.punch && (this.maybePunch(e, frame, game), !!this.punch);
      this.kickFor(e, punched, frame);
    }
    for (const e of this.effects) this.addShockwave(e);
    this.effects.length = 0;
    if (this.punch && !this.holding && frame - this.punch.frame > PUNCH.linger) this.punch = null;
    if (game) {
      this.stepCamera(game);
      this.stepRagdolls(events ?? [], game);
      this.fx.step(game, events ?? []);
      this.hud3d.step(events ?? [], game.frame, this.toScreen, game);
    }
    if (!events?.length) return;
    for (const e of events) {
      if (e.type === 'hit' || e.type === 'shieldhit' || e.type === 'ko' || e.type === 'explode') {
        this.shake = Math.min(22, this.shake + (e.type === 'ko' ? 16 : e.type === 'explode' ? 10 : Math.min(8, (e.strength ?? 6) * 0.45)));
        // Off the sweet spot of the bat: a bigger burst.
        this.addImpact(e.sweet ? { ...e, strength: (e.strength ?? 6) + 7 } : e);
      } else if (e.type === 'roar') {
        this.shake = Math.min(22, this.shake + 11);
        this.addImpact({ type: 'roar', x: e.x, y: e.y - 55, strength: 16 });
      } else if (e.type === 'quake') {
        this.shake = Math.min(22, this.shake + 9);
      } else if (e.type === 'cannonfire' || e.type === 'cannonball') {
        this.shake = Math.min(22, this.shake + 6);
        this.addImpact({ type: 'cannonfire', x: e.x, y: e.type === 'cannonball' ? e.y - 16 : e.y, strength: 10 });
      } else if (e.type === 'batted' || e.type === 'counter') {
        this.shake = Math.min(22, this.shake + 5);
        this.addImpact({ type: 'batted', x: e.x, y: e.y, strength: 11 });
      } else if (e.type === 'collapse') {
        this.shake = Math.min(22, this.shake + 14);
        this.addImpact({ type: 'collapse', x: e.x, y: e.y, strength: 20 });
      } else if (e.type === 'warp' || e.type === 'shortcut') {
        for (const [x, y] of [[e.x, e.y], [e.toX, e.toY]]) this.addImpact({ type: 'warp', x, y, strength: 11 });
      } else if (e.type === 'hairfull') {
        const f = game?.fighters.find((g) => g.id === e.id);
        if (f) this.addImpact({ type: 'hairfull', x: f.x, y: f.y - layoutOf(f).height, strength: 11 });
      }
    }
  }

  /**
   * One hit's sparks: a hot flash where it landed and thin streaks flung the way the victim flies,
   * bigger and more of them for harder hits. A ring only for the heavy ones.
   */
  addImpact(e) {
    const THREE = this.THREE;
    const isKo = e.type === 'ko';
    const blocked = e.type === 'shieldhit';
    const strength = isKo || e.type === 'explode' ? 20 : clamp(e.strength ?? 6, 3, 20);
    const color = blocked ? 0x7fe7ff : isKo ? 0xff8a4d : e.type === 'roar' ? 0xff3a1c : SPARKS[e.type] ?? 0xffc24a;
    const x = e.x ?? 0;
    const y = toY(e.y ?? -40);
    const glow = { transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false };

    this.flashMap ??= makeFlashTexture(THREE);
    const flash = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.flashMap, color, opacity: 0.6, ...glow }));
    flash.position.set(x, y, 34);
    const size = 14 + strength * 3;
    flash.scale.set(size, size, 1);
    this.scene.add(flash);
    this.particles.push({ mesh: flash, flash: size, vx: 0, vy: 0, vz: 0, life: 5, maxLife: 5 });

    // Aimed along the launch (a shield throws them back at the attacker); a KO or blast all round.
    const aimed = e.type === 'hit' || blocked;
    const a = ((e.angle ?? 45) * Math.PI) / 180;
    const aim = blocked ? (e.dir > 0 ? Math.PI : 0) : Math.atan2(Math.sin(a), (e.dir || 1) * Math.cos(a));
    const count = isKo ? 26 : e.type === 'explode' ? 18 : 6 + Math.round(strength * 0.6);
    for (let i = 0; i < count; i++) {
      // Most go with the blow; every fourth anywhere, so it still reads as a burst.
      const ang = aimed && i % 4 ? aim + (Math.random() - 0.5) * 1.3 : Math.random() * Math.PI * 2;
      const spd = 5 + Math.random() * (4 + strength * 0.9);
      const mesh = new THREE.Mesh(
        new THREE.BoxGeometry(1, 1, 1),
        new THREE.MeshBasicMaterial({ color: i % 3 ? color : 0xfff6d8, transparent: true, depthWrite: false, toneMapped: false }),
      );
      mesh.position.set(x, y, 24 + (Math.random() - 0.5) * 20);
      mesh.rotation.z = ang;
      const life = 8 + Math.floor(Math.random() * (isKo ? 18 : 7));
      const len = 7 + spd * 1.6 + Math.random() * 6;
      const thick = 1 + Math.random() * 1.2 + strength * 0.05;
      mesh.scale.set(len, thick, thick);
      this.scene.add(mesh);
      this.particles.push({ mesh, len, thick, vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd, vz: 0, life, maxLife: life });
    }

    if (strength < 11 || blocked) return;
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(13, 16, 40),
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.8, side: THREE.DoubleSide, depthWrite: false, toneMapped: false }),
    );
    ring.position.set(x, y, 24);
    this.scene.add(ring);
    this.rings.push({ mesh: ring, life: 10, maxLife: 10, grow: 0.15 });
  }

  /** Launches start (or kick) the ragdoll of a fighter with a skinned model, as in render.js. */
  stepRagdolls(events, game) {
    for (const e of events) {
      const f = game.fighters.find((g) => g.id === e.id);
      if (!f || !this.fighters.get(f.id)?.model) continue;
      if (!this.ragdolls.has(f.id)) this.ragdolls.set(f.id, new Ragdoll(f.p.body));
      const r = this.ragdolls.get(f.id);
      if (e.type === 'hit' || e.type === 'throw') r.hit(f, e.dir, e.strength);
      else if (e.type === 'bounce') r.bounce(e.strength);
      else if (e.type === 'shieldbreak') r.hit(f, -f.facing, 10);
      else if (e.type === 'shoved') r.hit(f, -e.facing || 1, 7);
      else if (e.type === 'slip' && e.item) r.hit(f, e.facing || 1, 8);
      else if (e.type === 'catapult') r.hit(f, e.dir || 1, e.strength * 0.6);
      else if (e.type === 'respawn') r.active = false;
    }
    const floorAt = (x, y) => surfaceBelow(game.stage, x, y);
    for (const f of game.fighters) {
      this.ragdolls.get(f.id)?.step(f, floorAt);
      const grapple = this.fighters.get(f.id)?.grapple;
      if (f.out) {
        grapple?.reset();
        this.fighters.get(f.id)?.flow?.reset();
      } else grapple?.step(f, game, events.filter((e) => e.id === f.id), false, this.grappleOf);
    }
  }

  /** Pose a skinned model: ledge and grab hands, the roll's cartwheel, the ragdoll when launched. */
  poseModel(rig, f, game, x, y, t, alpha) {
    const L = layoutOf(f);
    const corner = ledgeCorner(f, game.stage);
    const extra = corner
      ? { hand: [corner.x - x + f.facing * 10 * L.scale, corner.y - y - 4] }
      : rig.grapple.context(f, game);
    const ragdoll = this.ragdolls.get(f.id);
    const lying = !!ragdoll?.active;
    // Step the animation with the simulation, however often the screen refreshes.
    const steps = rig.animFrame === undefined ? 1 : clamp(game.frame - rig.animFrame, 0, 6);
    if (game.frame < rig.animFrame) rig.animFrame = game.frame;
    for (let i = 0; i < steps; i++) {
      rig.struck = f.hitpause > 0 && f.state === 'hitstun' ? (rig.struck ?? 0) + 1 : 0;
      const rollK = clamp(f.stateFrame / (f.p.rollIntangible?.[1] ?? 1), 0, 1);
      const roll = f.state === 'roll' ? f.dodgeDir * f.facing * (1 - (1 - rollK) * (1 - rollK)) * Math.PI * 2 : 0;
      rig.model.step(f, L, game.frame, { extra, rag: lying ? ragdoll.pose(1) : null, roll });
      rig.stride.step(f);
      rig.flow.step(f, rig.grapple.body.active && rig.grapple.body.weight > 0.5);
    }
    if (steps) rig.animFrame = game.frame;
    const floppy = rig.grapple.body.active; // held or thrown: the floppy body takes over
    rig.model.pose(f, L, alpha, { lie: lying && f.grounded && !floppy });
    rig.grapple.drawBody();
    // White for a blink, and only whoever took the blow: whoever landed it keeps their colours.
    rig.model.flash(rig.struck > 0 && rig.struck <= 3 && !throwing(f));
  }

  /** Particles and shockwave rings advance one step. */
  stepEffects() {
    this.shake *= 0.84;
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.mesh.position.x += p.vx;
      p.mesh.position.y += p.vy;
      p.mesh.position.z += p.vz;
      p.vx *= 0.88;
      p.vy *= 0.88;
      p.life--;
      const k = Math.max(0, p.life / p.maxLife);
      p.mesh.material.opacity = p.flash ? k * 0.6 : k;
      // The flash swells as it dies; a streak shortens and thins to nothing.
      if (p.flash) p.mesh.scale.set(p.flash * (1.5 - 0.5 * k), p.flash * (1.5 - 0.5 * k), 1);
      else p.mesh.scale.set(p.len * (0.2 + 0.8 * k), p.thick * k, p.thick * k);
      if (p.life <= 0) {
        this.scene.remove(p.mesh);
        disposeObject(p.mesh);
        this.particles.splice(i, 1);
      }
    }
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i];
      r.life--;
      const k = Math.max(0, r.life / r.maxLife);
      if (r.wave) this.shapeShockwave(r, 1 - k);
      else {
        r.mesh.material.opacity = k * 0.9;
        r.mesh.scale.addScalar(r.grow);
      }
      if (r.life <= 0) {
        this.scene.remove(r.mesh);
        disposeObject(r.mesh);
        this.rings.splice(i, 1);
      }
    }
  }

  /** A KO hit's shockwave: a thick white ring racing out from the blow, a spark ring inside it. */
  addShockwave(e) {
    // Three quarters of the 2D ring's size: the 3D camera sits closer.
    const size = 0.75 * Math.max(1, Math.min(2.4, e.strength / 10)) * (e.final ? 1.3 : 1);
    for (const inner of [false, true]) {
      const mesh = new this.THREE.Mesh(
        new this.THREE.RingGeometry(1, 2, 48),
        new this.THREE.MeshBasicMaterial({ color: inner ? 0xffdf6b : 0xffffff, transparent: true, side: this.THREE.DoubleSide, depthTest: false, depthWrite: false, toneMapped: false }),
      );
      mesh.renderOrder = 800;
      mesh.position.set(e.x, toY(e.y), 24);
      const ring = { mesh, life: 20, maxLife: 20, wave: { size, inner } };
      this.shapeShockwave(ring, 0);
      this.scene.add(mesh);
      this.rings.push(ring);
    }
  }

  /** The shockwave at `k` (0 to 1) of its life: wider and thinner, fading. */
  shapeShockwave({ mesh, wave: { size, inner } }, k) {
    const ease = 1 - (1 - k) * (1 - k);
    const radius = (inner ? 8 + 70 * ease : 14 + 110 * ease) * size;
    const thick = (inner ? 3 * (1 - k) + 0.5 : 8 * (1 - k) + 1) * size;
    mesh.geometry.dispose();
    mesh.geometry = new this.THREE.RingGeometry(Math.max(0.1, radius - thick / 2), radius + thick / 2, 48);
    mesh.material.opacity = (inner ? 0.8 : 0.95) * (1 - k);
  }

  /** One step of the punch-in freeze: the game stands still, the camera keeps snapping in. */
  holdStep(game) {
    this.stepEffects();
    this.hud3d.stepParticles();
    this.stepCamera(game);
    this.punch.held++;
  }

  /**
   * What the KO clip records: the 3D picture, the words over it and the models' credit (a condition
   * of their licence) on one canvas. main.js asks as the replay starts; draw() then keeps it up to
   * date, because a WebGL picture can only be read back just after it is drawn.
   */
  clipSource() {
    if (!this.ready || !this.replay) return this.canvas;
    this.clipCanvas ??= document.createElement('canvas');
    this.draw(this.replay.game, 0); // draws the replay's first frame, and composes it
    return this.clipCanvas;
  }

  composeClip() {
    const out = this.clipCanvas;
    const ctx = out?.getContext('2d');
    if (!ctx) return;
    const { width, height } = this.canvas;
    if (out.width !== width || out.height !== height) Object.assign(out, { width, height });
    ctx.drawImage(this.canvas, 0, 0);
    ctx.drawImage(this.hud3d.canvas, 0, 0, width, height);
    // Bottom left: the clip's own tag (clip.js) is bottom right.
    const size = Math.max(9, Math.round(height * 0.017));
    ctx.font = `600 ${size}px system-ui, sans-serif`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'bottom';
    ctx.fillStyle = 'rgba(255, 255, 255, 0.7)';
    const lines = this.banner.textContent.split('\n');
    lines.forEach((line, i) => ctx.fillText(line, size, height - size * 0.6 - (lines.length - 1 - i) * size * 1.3));
  }

  updateHud(game) {
    const html = this.hud && game?.fighters?.length ? this.hudMarkup(game) : '';
    this.hudEl.style.gap = this.height < SHORT_SCREEN ? '6px' : '18px';
    if (html !== this.hudHtml) this.hudEl.innerHTML = this.hudHtml = html; // only touch the DOM on change
  }

  hudMarkup(game) {
    // Small cards on a short screen, so they don't hide the fighters' feet.
    const short = this.height < SHORT_SCREEN;
    const crowd = short && game.fighters.length > 2; // four names don't fit between the thumbs
    const [width, nameSize, percentSize, barH] = short ? [crowd ? 62 : 88, 12, crowd ? 22 : 24, 9] : [176, 18, 42, 15];
    return game.fighters
      .map((f, i) => {
        const col = SLOT_CSS[i % SLOT_CSS.length];
        const who = f.kind === 'dummy' || crowd ? '' : f.p?.name ?? f.id;
        const bars =
          f.stocks === null
            ? ''
            : `<span style="display:inline-block;width:5px;height:${barH}px;margin-left:3px;background:${col};"></span>`.repeat(Math.max(0, f.stocks));
        return `<div style="min-width:${width}px;padding:${short ? '2px 7px 3px 8px' : '4px 10px 6px 12px'};border-radius:4px;border-left:3px solid ${col};background:rgba(11,14,23,0.82);color:#f5f7fb;">
          <div style="font:800 ${nameSize}px/1.2 var(--font);text-transform:uppercase;white-space:nowrap;"><span style="color:${col}">${nameOf(f)}</span> <span style="font-weight:600;color:#aab3c5">${who}</span></div>
          <div style="display:flex;align-items:flex-end;justify-content:space-between;gap:${short ? 5 : 10}px;">
            <div style="font:800 ${percentSize}px/1 var(--font);font-variant-numeric:tabular-nums;color:${percentColor(f.percent)}">${Math.round(f.percent)}<span style="font-size:${Math.round(percentSize / 2)}px">%</span></div>
            <div style="line-height:0;padding-bottom:4px;">${bars}</div>
          </div>
        </div>`;
      })
      .join('');
  }

  draw(game, alpha = 0) {
    if (!this.ready || !game) return;
    // During the instant replay, draw its recorded step instead of the live game.
    const replay = this.replay?.view ? this.replay : null;
    if (replay) {
      game = replay.view;
      // The replay advances every REPLAY.slow steps: glide between them.
      if (!this.holding) alpha = (replay.sub + alpha) / REPLAY.slow;
    }
    const THREE = this.THREE;
    const t = game.frame + alpha;

    // Ensure stage matches current game.
    if (!this.stageObj || this.stageObj.stageKey !== game.stage.key) {
      if (this.stageObj) {
        this.scene.remove(this.stageObj.group);
        disposeObject(this.stageObj.group);
      }
      this.stageObj = buildStageGroup(THREE, game.stage);
      this.scene.add(this.stageObj.group);
      this.scenery.setStage(game.stage);
      this.fx.tint = (THEMES[game.stage.key] ?? THEMES.arena).dust;
      this.shot = null;
    }

    // Update Construction Site hazards.
    if (this.stageObj.seesawMesh && game.hazards?.seesaw) {
      const ss = game.hazards.seesaw;
      const plank = game.stage.byId.seesaw;
      this.stageObj.seesawMesh.position.set(plank.pivotX, toY(plank.top + 6), 0);
      this.stageObj.seesawMesh.rotation.z = -ss.tilt;
    }
    if (this.stageObj.ballMesh && game.hazards?.ball && game.stage.wreckingBall) {
      const b = game.hazards.ball;
      const wb = game.stage.wreckingBall;
      const px = wb.pivotX;
      const py = toY(wb.pivotY);
      // It strains against the hook before it goes (as drawBall does in 2D).
      const strain = b.phase === 'warn' ? Math.min(1, b.phaseFrame / HAZARDS.ball.warnFrames) : 0;
      const bx = b.x + Math.sin(t * 1.3) * 6 * strain;
      const by = toY(b.y);
      this.stageObj.ballMesh.position.set(bx, by, 0);
      this.stageObj.chainMesh.position.set((px + bx) / 2, (py + by) / 2, 0);
      this.stageObj.chainMesh.rotation.z = Math.atan2(bx - px, py - by);
    }

    // Sync fighters.
    const liveIds = new Set();
    let hitWireIdx = 0;
    for (const f of game.fighters) {
      liveIds.add(f.id);
      let rig = this.fighters.get(f.id);
      if (!rig) {
        rig = buildFighterRig(THREE, f, this.models);
        this.fighters.set(f.id, rig);
        this.scene.add(rig.root);
      }
      rig.root.visible = !f.out;
      if (f.out) {
        this.fx.dropTrails(f.id);
        continue;
      }

      const x = lerp(f.prevX ?? f.x, f.x, alpha);
      const y = lerp(f.prevY ?? f.y, f.y, alpha);
      rig.root.position.set(x, toY(y), 0);
      rig.facing.scale.x = f.facing >= 0 ? 1 : -1;

      if (rig.model) this.poseModel(rig, f, game, x, y, t, alpha);
      else {
        const L = layoutOf(f);
        const pose = poseFigure(f, L, t, alpha);
        rig.bodyPivot.rotation.z = -(pose.rot + pose.lean);
        rig.bodyPivot.scale.set(pose.sx, pose.sy, 1);
        rig.bodyPivot.position.y = -pose.dy * rig.scale;

        // Map figure.js limb angles (0 = right, +PI/2 = down) to pivot rotation around Z (0 = straight down).
        const mapLimb = (ang) => (Math.PI / 2 - ang);
        rig.frontArm.rotation.z = mapLimb(pose.fa[0]);
        rig.backArm.rotation.z = mapLimb(pose.ba[0]);
        rig.frontLeg.rotation.z = mapLimb(pose.fl[0]);
        rig.backLeg.rotation.z = mapLimb(pose.bl[0]);
      }
      const [shakeX, shakeY] = shudder(f, t);
      rig.root.position.x += shakeX;
      rig.root.position.y += shakeY;

      this.fx.trail(f, rig, t);
      setGhost(rig.facing, ghostAlpha(f));
      // Flames behind a fighter in a combo.
      if (f.rally >= 2) {
        if (!rig.heat) rig.root.add((rig.heat = new HeatCard(THREE)).mesh);
        rig.heat.update(f, alpha, t);
      }
      if (rig.heat) rig.heat.mesh.visible = f.rally >= 2;
      const hitboxes = f.activeHitboxes(); // for the ?boxes view

      // Chud's 2-segment scarf whip.
      if (rig.extras.scarfA) {
        const spd = clamp(Math.abs(f.vx) / 8, 0, 1);
        const air = f.grounded ? 0 : 0.25;
        rig.extras.scarfA.rotation.z = 0.08 + Math.sin(t * 0.28) * (0.14 + 0.18 * spd + air) - 0.18 * spd;
        rig.extras.scarfB.rotation.z = Math.sin(t * 0.28 - 1.15) * (0.22 + 0.28 * spd + air);
      }

      if (rig.extras.emperor) poseEmperor(rig.extras.emperor, f);

      // Juice Boy's jug level.
      if (rig.extras.juice && f.p.jug) {
        const fill = clamp((f.jug ?? 0) / f.p.jug.max, 0, 1);
        rig.extras.juice.scale.setScalar(0.55 + 0.45 * fill);
      }

      // Shield bubble.
      rig.shield.visible = f.shielding;
      if (f.shielding) {
        const ratio = clamp((f.shieldHp ?? 100) / 100, 0.25, 1);
        rig.shield.scale.setScalar(ratio);
      }

      // Hit flash on hitpause.
      const flashing = f.hitpause > 0 && !throwing(f);
      for (const m of rig.mats) {
        m.emissive.setHex(flashing ? 0xffffff : 0x000000);
        m.emissiveIntensity = flashing ? 0.58 : 0;
      }

      // Drop ring follows nearest stage surface beneath fighter.
      let shadowY = -9999;
      for (const s of [...game.stage.solids, ...game.stage.platforms]) {
        if (x >= s.left && x <= s.right) {
          const top = surfaceTop(s, x);
          if (top >= y - 2 && toY(top) > shadowY) shadowY = toY(top);
        }
      }
      rig.shadowRing.visible = shadowY > -9000;
      if (rig.shadowRing.visible) rig.shadowRing.position.y = shadowY - toY(y) + 1.2;

      // Optional debug hurtbox / hitbox wireframes.
      rig.hurtWire.visible = this.showBoxes;
      if (this.showBoxes) {
        const hr = f.hurtboxRect();
        const hw = hr.right - hr.left;
        const hh = hr.bottom - hr.top;
        if (Number.isFinite(hw) && Number.isFinite(hh)) {
          rig.hurtWire.scale.set(hw, hh, 1);
          rig.hurtWire.position.set((hr.left + hr.right) / 2 - x, toY((hr.top + hr.bottom) / 2) - toY(y), 0);
        }
        for (const hb of hitboxes) {
          let w = this.hitWirePool[hitWireIdx];
          if (!w) {
            w = new THREE.LineSegments(
              new THREE.EdgesGeometry(new THREE.BoxGeometry(1, 1, 24)),
              new THREE.LineBasicMaterial({ color: 0xff3b5c }),
            );
            this.scene.add(w);
            this.hitWirePool.push(w);
          }
          w.visible = true;
          const r = hb.rect;
          w.scale.set(r.right - r.left, r.bottom - r.top, 1);
          w.position.set((r.left + r.right) / 2, toY((r.top + r.bottom) / 2), 0);
          hitWireIdx++;
        }
      }
    }
    // Hands on bodies, once everyone is where they are drawn.
    for (const f of game.fighters) if (!f.out) this.fighters.get(f.id)?.grapple?.drawHands(f, game, this.grappleOf);
    for (let i = hitWireIdx; i < this.hitWirePool.length; i++) this.hitWirePool[i].visible = false;
    for (const [id, rig] of this.fighters) {
      if (!liveIds.has(id)) {
        this.scene.remove(rig.root);
        disposeObject(rig.root);
        this.fighters.delete(id);
        this.fx.dropTrails(id);
      }
    }

    // Sync projectiles.
    const projIds = new Set();
    for (const pr of game.projectiles) {
      projIds.add(pr.id);
      let m = this.projectiles.get(pr.id);
      if (!m) {
        if (BLASTS.includes(pr.kind)) continue; // (hud3d.js draws the burst)
        m = pr.kind === 'cannonball' ? ironBall(THREE, pr.w / 2) : pr.kind === 'siegeball' ? siegeBall(THREE) : pr.kind === 'wave' ? juiceWave(THREE) : buildShot(THREE, pr.kind) ?? makeSphere(THREE, Math.max(8, (pr.w + pr.h) * 0.28), toyMat(THREE, 0xffe066, { roughness: 0.18, emissive: 0xff9f1c, emissiveIntensity: 0.45 }));
        this.projectiles.set(pr.id, m);
        this.scene.add(m);
      }
      m.position.set(pr.x, toY(pr.y), 0);
      if (pr.kind === 'siegeball') poseSiegeBall(m, pr, t);
      else if (pr.kind === 'wave') poseWave(m, pr, t, false);
      else if (m.userData.look) poseShot(m, pr, t);
    }
    for (const [id, m] of this.projectiles) {
      if (!projIds.has(id)) {
        this.scene.remove(m);
        disposeObject(m);
        this.projectiles.delete(id);
      }
    }

    // Sync items.
    const itemIds = new Set();
    for (const it of game.items?.list ?? []) {
      itemIds.add(it.id);
      let m = this.items.get(it.id);
      if (!m) {
        const col = it.kind === 'bomb' ? 0x222633 : it.kind === 'anvil' ? 0x4b5563 : 0xfacc15;
        m = it.kind === 'anvil'
          ? makeBox(THREE, it.w, it.h, it.w * 0.7, toyMat(THREE, col, { roughness: 0.3, metalness: 0.65 }))
          : makeSphere(THREE, Math.max(10, it.w * 0.48), toyMat(THREE, col, { roughness: 0.25, metalness: 0.35 }));
        this.items.set(it.id, m);
        this.scene.add(m);
      }
      m.position.set(it.x, toY(it.y), 0);
    }
    for (const [id, m] of this.items) {
      if (!itemIds.has(id)) {
        this.scene.remove(m);
        disposeObject(m);
        this.items.delete(id);
      }
    }

    // Sync gadgets: a loose hat, a cannon.
    const gadgetIds = new Set();
    for (const g of game.gadgets ?? []) {
      gadgetIds.add(g.id);
      let m = this.gadgets.get(g.id);
      if (!m) {
        this.gadgets.set(g.id, (m = buildGadget(THREE, g.kind)));
        this.scene.add(m);
      }
      m.position.set(lerp(g.prevX, g.x, alpha), toY(lerp(g.prevY, g.y, alpha)), 0);
      poseGadget(m, g, t);
    }
    for (const [id, m] of this.gadgets) {
      if (!gadgetIds.has(id)) {
        this.scene.remove(m);
        disposeObject(m);
        this.gadgets.delete(id);
      }
    }

    this.moveCamera(game, alpha, t);
    this.scenery.update(this.camera, t);

    this.syncSqueeze(game, t);
    this.syncOverlay(game, alpha, t);
    this.hud3d.draw(game, alpha, this.toScreen, this.hud, (f) => this.fighters.get(f.id)?.tall, {
      punch: this.punch,
      holding: this.holding,
      replay: !!replay,
      rages: (f) => !!this.fighters.get(f.id)?.model?.extra?.rage,
    });
    this.updateHud(game);
    this.three.render(this.scene, this.camera);
    if (replay) this.composeClip();
  }

  /** Move the camera one step toward its shot (camera3d.js), or the punch-in's while one is on. */
  stepCamera(game) {
    const aspect = this.width / this.height;
    const view = view3d(game.stage, aspect);
    const p = this.punch;
    // The match-winning hit: zoomed in while held and while the victim is frozen in its hit-pause.
    const frozen = p?.final && (this.holding || (game.fighters.find((f) => f.id === p.id)?.hitpause ?? 0) > 0);
    const punching = frozen && !this.reduceMotion;
    const target = punching
      ? clampShot({ x: p.x, y: p.y, w: CAMERA3D.punchWidth }, view, aspect)
      : shot3d(game.fighters, view, aspect, heightOf, this.followCam);
    if (!this.shot || !this.followCam) {
      this.shot = this.prevShot = target;
      return;
    }
    this.prevShot = this.shot;
    this.shot = stepShot(this.shot, target, view, aspect, punching ? PUNCH.snap : 0);
  }

  /** Place the camera for this drawn frame: between the last two steps' shots, shaken and kicked. */
  moveCamera(game, alpha, t) {
    if (!this.shot) this.stepCamera(game); // a new match, stage or screen shape: cut to it
    const aspect = this.width / this.height;
    const shot = mixShot(this.prevShot, this.shot, alpha);
    const { position, target: look } = cameraPose(shot, aspect);
    // The same shake on screen however close the camera is.
    const amp = this.shake > 0.2 && !this.reduceMotion ? (this.shake * position[2]) / 760 : 0;
    // The kick: the world jolts along the launch and springs back (holds while frozen).
    const left = this.kick && !this.reduceMotion ? clamp(1 - (t - this.kick.at) / PUNCH.kickFrames, 0, 1) : 0;
    const kick = left ? (this.kick.mag * left * left * left * shot.w) / this.width : 0; // CSS px → wu
    const kx = left ? -this.kick.ux * kick : 0;
    const ky = left ? this.kick.uy * kick : 0;
    this.camera.position.set(position[0] + kx + Math.sin(t * 2.3) * amp, position[1] + ky + Math.cos(t * 2.7) * amp * 0.7, position[2]);
    this.camera.lookAt(look[0] + kx, look[1] + ky, look[2]);
    this.camera.updateMatrixWorld();
  }

  /** Where a sim-coordinate point at the fighters' depth is on screen (CSS px): [x, y]. */
  toScreen = (x, y) => {
    const { left, top } = this.screenBox(x, y, x, y);
    return [left, top];
  };

  /** Where a sim-coordinate rectangle at the fighters' depth lands on the screen (CSS px). */
  screenBox(left, top, right, bottom) {
    const v = new this.THREE.Vector3();
    const xs = [];
    const ys = [];
    for (const [x, y] of [[left, top], [right, bottom]]) {
      v.set(x, toY(y), 0).project(this.camera);
      xs.push(((v.x + 1) / 2) * this.width);
      ys.push(((1 - v.y) / 2) * this.height);
    }
    return { left: Math.min(...xs), right: Math.max(...xs), top: Math.min(...ys), bottom: Math.max(...ys) };
  }

  /** Overtime: put the striped frame on the closing blast zone (game.blastZone). */
  syncSqueeze(game, t) {
    const { group, tints, bands } = this.squeeze;
    group.visible = !!game.squeezing;
    if (!game.squeezing) return;
    const bz = game.blastZone;
    const pulse = 0.5 + 0.5 * Math.sin(t * 0.18);
    const far = 4000;
    const width = 22;
    const place = (mesh, x0, y0, x1, y1) => {
      const upright = y1 - y0 > x1 - x0;
      mesh.position.set((x0 + x1) / 2, toY((y0 + y1) / 2), 0);
      mesh.rotation.z = upright ? Math.PI / 2 : 0;
      mesh.scale.set(upright ? y1 - y0 : x1 - x0, upright ? x1 - x0 : y1 - y0, 1);
    };
    [
      [-far, -far, bz.left, far],
      [bz.right, -far, far, far],
      [bz.left, -far, bz.right, bz.top],
      [bz.left, bz.bottom, bz.right, far],
    ].forEach((r, i) => {
      // The tint covers everything outside the zone: never turned on its side.
      tints[i].position.set((r[0] + r[2]) / 2, toY((r[1] + r[3]) / 2), 0);
      tints[i].scale.set(r[2] - r[0], r[3] - r[1], 1);
      tints[i].material.opacity = 0.14 + 0.08 * pulse;
    });
    [
      [bz.left, bz.top, bz.left + width, bz.bottom],
      [bz.right - width, bz.top, bz.right, bz.bottom],
      [bz.left, bz.top, bz.right, bz.top + width],
      [bz.left, bz.bottom - width, bz.right, bz.bottom],
    ].forEach((r, i) => {
      place(bands[i], ...r);
      const map = bands[i].material.map;
      if (!map) return;
      map.repeat.x = bands[i].scale.x / 160; // four stripes to a repeat: one every 40 wu
      map.offset.x = -((t * 0.8) / 160) % 1; // crawling along
      bands[i].material.opacity = 0.75 + 0.25 * pulse;
    });
  }

  /** Point at anyone (and a swinging wrecking ball) off the screen; redden the edges in overtime. */
  syncOverlay(game, alpha, t) {
    let html = '';
    if (this.hud || this.replay) {
      if (game.squeezing) {
        const glow = (0.45 + 0.2 * Math.sin(t * 0.18)).toFixed(2);
        html += `<div style="position:absolute;inset:0;box-shadow:inset 0 0 90px 22px rgba(255,40,70,${glow})"></div>`;
      }
      // Markers stay above the damage cards and below the credit (lower down with touch buttons).
      const top = document.body?.classList.contains('touch-ui') ? 100 : 56;
      const point = (box) => edgeMarker(box, this.width, this.height, 26, this.height < SHORT_SCREEN ? 70 : 110, top);
      for (const f of game.fighters) {
        if (f.out) continue;
        const x = lerp(f.prevX ?? f.x, f.x, alpha);
        const y = lerp(f.prevY ?? f.y, f.y, alpha);
        const half = f.p.ecbWidth / 2;
        const m = point(this.screenBox(x - half, y - heightOf(f), x + half, y));
        if (m) html += markerSvg(m, SLOT_CSS[f.slot % SLOT_CSS.length]);
      }
      const ball = game.hazards?.ball;
      if (ball && (ball.phase === 'warn' || ball.phase === 'swing')) {
        const r = HAZARDS.ball.radius;
        const m = point(this.screenBox(ball.x - r, ball.y - r, ball.x + r, ball.y + r));
        if (m) html += markerSvg(m, '#ff4d3d', true);
      }
    }
    if (html !== this.overlayHtml) this.overlayEl.innerHTML = this.overlayHtml = html; // only touch the DOM on change
  }
}

// The KO rules are the 2D renderer's own, so both views punch in, hold, kick and slow down on
// exactly the same hits: which hit KOs, the match-winning one, and the sound cue (PUNCH, render.js).
// The instant replay too: what is recorded and how it plays back.
const SHARED = ['holding', 'maybePunch', 'slowMotion', 'addKick', 'kickFor', 'takeCues', 'record', 'startReplay', 'replayStep', 'endReplay'];
for (const name of SHARED) Object.defineProperty(Renderer3D.prototype, name, Object.getOwnPropertyDescriptor(Renderer.prototype, name));
