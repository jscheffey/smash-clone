// The Construction Site's look: dusk backdrop, crane, wrecking ball, girders, scaffold, seesaw
// and slab, all from canvas primitives. Reads the stage and `game.hazards`; never writes them.
import { HAZARDS } from './config.js';

const SITE = {
  skyTop: '#1b1d3d',
  skyMid: '#4a3260',
  skyLow: '#c8624a',
  horizon: '#f2a65a',
  sun: ['#ffe3a1', '#f59a4a'],
  cityFar: '#3a2a52',
  cityNear: '#251c3c',
  window: 'rgba(255, 214, 130, 0.75)',
  craneFar: 'rgba(30, 22, 50, 0.85)',
  steel: '#e0682f',
  steelDark: '#a6431c',
  steelLight: '#ff9a5c',
  rivet: '#ffd1a8',
  cable: '#1c1830',
  concrete: '#6d6a78',
  concreteDark: '#4b4857',
  concreteTop: '#9a96a6',
  stripeA: '#ffc928',
  stripeB: '#1d1a2b',
  wood: '#b9824a',
  woodDark: '#7d522a',
  woodTop: '#e0ad70',
  pipe: '#8e9bb0',
  pipeDark: '#5d6880',
  iron: '#2d2b3a',
  ironLight: '#6a6880',
  beacon: '255, 170, 40',
};

/** The static backdrop behind the Construction Site (canvas space, world-anchored skyline). */
export function paintSiteBackground(g, r) {
  const { w, h } = r;
  const sky = g.createLinearGradient(0, 0, 0, h);
  sky.addColorStop(0, SITE.skyTop);
  sky.addColorStop(0.45, SITE.skyMid);
  sky.addColorStop(0.78, SITE.skyLow);
  sky.addColorStop(1, SITE.horizon);
  g.fillStyle = sky;
  g.fillRect(0, 0, w, h);

  // A low sun, half behind the skyline.
  g.save();
  g.translate(r.ox, r.oy);
  g.scale(r.scale, r.scale);
  const sun = g.createRadialGradient(260, 60, 10, 260, 60, 220);
  sun.addColorStop(0, SITE.sun[0]);
  sun.addColorStop(0.35, SITE.sun[1]);
  sun.addColorStop(1, 'rgba(245, 154, 74, 0)');
  g.fillStyle = sun;
  g.beginPath();
  g.arc(260, 60, 220, 0, Math.PI * 2);
  g.fill();

  // Two rows of city blocks with lit windows (seeded, so they don't reshuffle on resize).
  skyline(g, { base: 260, minH: 140, maxH: 420, seed: 5, color: SITE.cityFar, windows: 0.25 });
  // Distant tower cranes between the rows.
  for (const [x, hgt, jib] of [[-1150, 620, 360], [980, 560, -320]]) farCrane(g, x, 200, hgt, jib);
  skyline(g, { base: 300, minH: 60, maxH: 240, seed: 17, color: SITE.cityNear, windows: 0.4 });
  g.restore();
}

function skyline(g, { base, minH, maxH, seed, color, windows }) {
  const rand = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let x = -3000; x < 3000; ) {
    const bw = 70 + rand() * 120;
    const bh = minH + rand() * (maxH - minH);
    g.fillStyle = color;
    g.fillRect(x, base - bh, bw - 6, bh + 3000);
    if (rand() < 0.3) g.fillRect(x + bw * 0.3, base - bh - 30, 6, 30); // an antenna
    g.fillStyle = SITE.window;
    for (let wy = base - bh + 16; wy < base - 10; wy += 26) {
      for (let wx = x + 10; wx < x + bw - 20; wx += 22) if (rand() < windows) g.fillRect(wx, wy, 8, 11);
    }
    x += bw;
  }
}

function farCrane(g, x, base, hgt, jib) {
  g.strokeStyle = SITE.craneFar;
  g.fillStyle = SITE.craneFar;
  g.lineWidth = 5;
  const top = base - hgt;
  g.fillRect(x - 9, top, 18, hgt);
  g.beginPath();
  g.moveTo(x - jib * 0.3, top);
  g.lineTo(x + jib, top);
  g.stroke();
  g.lineWidth = 2;
  g.beginPath();
  g.moveTo(x, top - 50);
  g.lineTo(x + jib, top);
  g.moveTo(x, top - 50);
  g.lineTo(x - jib * 0.3, top);
  g.stroke();
  g.fillRect(x - jib * 0.3 - 10, top, 26, 20);
}

/** Everything behind the fighters: crane, cables, girders, scaffold, slab, seesaw. */
export function drawSite(ctx, stage, hazards, t) {
  const ball = stage.wreckingBall;
  const tower = -600;
  const jibY = ball.pivotY - 30;

  // The tower crane: lattice mast on the left, jib across the top, trolley over the middle.
  ctx.fillStyle = SITE.steelDark;
  ctx.fillRect(tower - 22, jibY - 60, 44, 60 - jibY + 60);
  ctx.strokeStyle = SITE.steel;
  ctx.lineWidth = 4;
  ctx.beginPath();
  for (let y = jibY; y < 60; y += 44) {
    ctx.moveTo(tower - 22, y);
    ctx.lineTo(tower + 22, y + 44);
    ctx.moveTo(tower + 22, y);
    ctx.lineTo(tower - 22, y + 44);
  }
  ctx.stroke();
  ctx.fillStyle = SITE.steel;
  ctx.fillRect(tower - 120, jibY - 14, 860, 24); // the jib
  ctx.fillStyle = SITE.steelDark;
  ctx.fillRect(tower - 120, jibY + 6, 860, 4);
  ctx.fillStyle = SITE.iron;
  ctx.fillRect(tower - 150, jibY - 34, 60, 44); // counterweight
  ctx.fillStyle = SITE.stripeA;
  ctx.fillRect(tower - 36, jibY - 64, 72, 40); // cab
  ctx.fillStyle = 'rgba(40, 30, 70, 0.9)';
  ctx.fillRect(tower - 26, jibY - 56, 34, 20);
  // Trolley over the pivot, with a warning beacon.
  ctx.fillStyle = SITE.iron;
  ctx.fillRect(ball.pivotX - 26, jibY + 8, 52, 24);
  const b = hazards?.ball;
  const warn = b?.phase === 'warn';
  const blink = warn && Math.floor(t / 8) % 2 === 0;
  ctx.fillStyle = blink ? `rgb(${SITE.beacon})` : '#6e4a1c';
  ctx.beginPath();
  ctx.arc(ball.pivotX, jibY + 4, 9, 0, Math.PI * 2);
  ctx.fill();
  if (blink) {
    const glow = ctx.createRadialGradient(ball.pivotX, jibY + 4, 4, ball.pivotX, jibY + 4, 90);
    glow.addColorStop(0, `rgba(${SITE.beacon}, 0.55)`);
    glow.addColorStop(1, `rgba(${SITE.beacon}, 0)`);
    ctx.fillStyle = glow;
    ctx.fillRect(ball.pivotX - 90, jibY - 86, 180, 180);
  }

  // Girders on their cables.
  for (const s of stage.solids) if (s.girder) drawGirder(ctx, s);

  // Warning: the swing's path, faintly, while the horn sounds.
  if (warn) {
    const a = 0.3 + 0.2 * Math.sin(t * 0.4);
    ctx.save();
    ctx.strokeStyle = `rgba(${SITE.beacon}, ${a})`;
    ctx.lineWidth = 6;
    ctx.setLineDash([18, 16]);
    ctx.lineDashOffset = -t * 2 * b.side;
    const amp = (HAZARDS.ball.amplitude * Math.PI) / 180;
    ctx.beginPath();
    ctx.arc(ball.pivotX, ball.pivotY, ball.length, Math.PI / 2 - amp, Math.PI / 2 + amp);
    ctx.stroke();
    ctx.restore();
  }

  drawScaffold(ctx, stage.byId.scaffold);
  drawSlab(ctx, stage.byId.main);
  drawSeesaw(ctx, stage, hazards?.seesaw);
}

/** The wrecking ball and its chain: drawn over the fighters, so a hit reads clearly. */
export function drawBall(ctx, stage, hazards, t) {
  const geo = stage.wreckingBall;
  const b = hazards?.ball;
  if (!geo || !b) return;
  let { x, y } = b;
  if (b.phase === 'warn') {
    // It strains against the hook before it goes.
    const k = Math.min(1, b.phaseFrame / HAZARDS.ball.warnFrames);
    x += Math.sin(t * 1.3) * 6 * k;
  }
  const r = HAZARDS.ball.radius;
  // Chain: links along the line from the trolley.
  const dx = x - geo.pivotX;
  const dy = y - geo.pivotY;
  const len = Math.hypot(dx, dy);
  const ux = dx / len;
  const uy = dy / len;
  ctx.strokeStyle = SITE.ironLight;
  ctx.lineWidth = 5;
  for (let s = 0; s < len - r; s += 22) {
    const cx = geo.pivotX + ux * (s + 11);
    const cy = geo.pivotY + uy * (s + 11);
    ctx.beginPath();
    ctx.ellipse(cx, cy, (s / 22) % 2 ? 4 : 10, (s / 22) % 2 ? 10 : 4, Math.atan2(uy, ux), 0, Math.PI * 2);
    ctx.stroke();
  }
  // Speed smear while it swings fast.
  if (b.phase === 'swing' && Math.hypot(b.vx, b.vy) > HAZARDS.ball.minHitSpeed) {
    ctx.fillStyle = 'rgba(255, 255, 255, 0.12)';
    for (let i = 1; i <= 3; i++) {
      ctx.beginPath();
      ctx.arc(x - b.vx * i * 0.9, y - b.vy * i * 0.9, r * (1 - i * 0.1), 0, Math.PI * 2);
      ctx.fill();
    }
  }
  const body = ctx.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.1, x, y, r);
  body.addColorStop(0, SITE.ironLight);
  body.addColorStop(1, SITE.iron);
  ctx.fillStyle = body;
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = '#15131f';
  ctx.lineWidth = 4;
  ctx.stroke();
  // The shackle on top and a hazard band round the middle.
  ctx.fillStyle = SITE.iron;
  ctx.fillRect(x + ux * -r - 8, y + uy * -r - 8, 16, 16);
  ctx.save();
  ctx.beginPath();
  ctx.arc(x, y, r - 2, 0, Math.PI * 2);
  ctx.clip();
  ctx.translate(x, y);
  ctx.rotate(Math.atan2(uy, ux) - Math.PI / 2);
  for (let i = -4; i < 4; i++) {
    ctx.fillStyle = i % 2 ? SITE.stripeA : SITE.stripeB;
    ctx.beginPath();
    ctx.moveTo(i * 14, -8);
    ctx.lineTo(i * 14 + 14, -8);
    ctx.lineTo(i * 14 + 6, 8);
    ctx.lineTo(i * 14 - 8, 8);
    ctx.fill();
  }
  ctx.restore();
}

function drawGirder(ctx, s) {
  const w = s.right - s.left;
  const cx = (s.left + s.right) / 2;
  // Two cables up out of view.
  ctx.strokeStyle = SITE.cable;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(cx, s.top);
  ctx.lineTo(cx - 40, s.top - 900);
  ctx.moveTo(cx, s.top);
  ctx.lineTo(cx + 40, s.top - 900);
  ctx.stroke();
  ctx.fillStyle = SITE.iron;
  ctx.beginPath();
  ctx.arc(cx, s.top - 6, 8, 0, Math.PI * 2);
  ctx.fill();
  // The I-beam: web and flanges, exactly the collision box.
  ctx.fillStyle = SITE.steelDark;
  ctx.fillRect(s.left, s.top, w, s.bottom - s.top);
  ctx.fillStyle = SITE.steel;
  ctx.fillRect(s.left, s.top, 7, s.bottom - s.top);
  ctx.fillRect(s.right - 7, s.top, 7, s.bottom - s.top);
  ctx.fillStyle = SITE.steelLight;
  ctx.fillRect(s.left, s.top, 3, s.bottom - s.top);
  ctx.fillStyle = SITE.rivet;
  for (let y = s.top + 14; y < s.bottom - 8; y += 26) {
    ctx.fillRect(cx - 2, y, 4, 4);
  }
  ctx.fillStyle = SITE.steelLight;
  ctx.fillRect(s.left - 3, s.top, w + 6, 6);
  ctx.fillRect(s.left - 3, s.bottom - 6, w + 6, 6);
}

function drawScaffold(ctx, p) {
  if (!p) return;
  // Pipes down to the slab, with cross braces.
  ctx.strokeStyle = SITE.pipeDark;
  ctx.lineWidth = 6;
  ctx.beginPath();
  for (const x of [p.left + 14, p.right - 14]) {
    ctx.moveTo(x, p.top + 10);
    ctx.lineTo(x, 0);
  }
  ctx.moveTo(p.left + 14, p.top + 12);
  ctx.lineTo(p.right - 14, -4);
  ctx.moveTo(p.right - 14, p.top + 12);
  ctx.lineTo(p.left + 14, -4);
  ctx.stroke();
  ctx.strokeStyle = SITE.pipe;
  ctx.lineWidth = 3;
  ctx.beginPath();
  for (const x of [p.left + 14, p.right - 14]) {
    ctx.moveTo(x - 1, p.top + 10);
    ctx.lineTo(x - 1, 0);
  }
  ctx.stroke();
  plank(ctx, p.left, p.top, p.right - p.left);
}

/** A wooden plank whose top edge runs from (x, y) for w wu. */
function plank(ctx, x, y, w) {
  ctx.fillStyle = SITE.woodDark;
  ctx.fillRect(x, y, w, 14);
  ctx.fillStyle = SITE.wood;
  ctx.fillRect(x, y, w, 10);
  ctx.fillStyle = SITE.woodTop;
  ctx.fillRect(x, y, w, 3);
  ctx.fillStyle = 'rgba(80, 45, 15, 0.5)';
  for (let i = x + 40; i < x + w - 10; i += 64) ctx.fillRect(i, y + 3, 2, 7);
}

function drawSlab(ctx, s) {
  const w = s.right - s.left;
  const h = s.bottom - s.top;
  ctx.fillStyle = SITE.concreteDark;
  ctx.fillRect(s.left, s.top, w, h);
  ctx.fillStyle = SITE.concrete;
  ctx.fillRect(s.left, s.top, w, h - 12);
  // Form-tie holes and rebar poking out of the ends.
  ctx.fillStyle = 'rgba(0, 0, 0, 0.25)';
  for (let x = s.left + 60; x < s.right - 30; x += 80) {
    ctx.beginPath();
    ctx.arc(x, s.top + 34, 3, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.strokeStyle = '#8a4a2a';
  ctx.lineWidth = 3;
  ctx.beginPath();
  for (const [x, d] of [[s.left, -1], [s.right, 1]]) {
    for (const y of [s.top + 22, s.top + 42]) {
      ctx.moveTo(x, y);
      ctx.lineTo(x + d * 18, y - 4);
    }
  }
  ctx.stroke();
  // Hazard stripes along the top.
  ctx.save();
  ctx.beginPath();
  ctx.rect(s.left, s.top, w, 12);
  ctx.clip();
  ctx.fillStyle = SITE.stripeB;
  ctx.fillRect(s.left, s.top, w, 12);
  ctx.fillStyle = SITE.stripeA;
  for (let x = s.left - 12; x < s.right; x += 28) {
    ctx.beginPath();
    ctx.moveTo(x, s.top + 12);
    ctx.lineTo(x + 12, s.top);
    ctx.lineTo(x + 26, s.top);
    ctx.lineTo(x + 14, s.top + 12);
    ctx.fill();
  }
  ctx.restore();
  ctx.fillStyle = SITE.concreteTop;
  ctx.fillRect(s.left, s.top, w, 2);
}

function drawSeesaw(ctx, stage, ss) {
  const geo = stage.seesaw;
  const p = stage.byId[geo.id];
  if (!geo || !p) return;
  // The fulcrum: a steel A-frame from the slab up to the pivot.
  ctx.fillStyle = SITE.steelDark;
  ctx.beginPath();
  ctx.moveTo(geo.pivotX - 34, 0);
  ctx.lineTo(geo.pivotX + 34, 0);
  ctx.lineTo(geo.pivotX + 7, geo.pivotY + 6);
  ctx.lineTo(geo.pivotX - 7, geo.pivotY + 6);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = SITE.steel;
  ctx.fillRect(geo.pivotX - 26, -20, 52, 8);
  // The plank, rotated by its tilt about the pivot; its top edge is the collision line.
  const tilt = ss?.tilt ?? Math.atan(p.slope ?? 0);
  const len = (2 * geo.half) / Math.cos(tilt);
  ctx.save();
  ctx.translate(geo.pivotX, geo.pivotY);
  ctx.rotate(tilt);
  plank(ctx, -len / 2, 0, len);
  ctx.fillStyle = SITE.stripeA;
  ctx.fillRect(-len / 2, 0, 10, 10);
  ctx.fillRect(len / 2 - 10, 0, 10, 10);
  ctx.restore();
  ctx.fillStyle = SITE.iron;
  ctx.beginPath();
  ctx.arc(geo.pivotX, geo.pivotY + 7, 7, 0, Math.PI * 2);
  ctx.fill();
}
