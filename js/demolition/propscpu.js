// What the CPUs make of the things lying about on the Demolition Site (props.js): now and then one
// picks something up, mostly while it is waiting for its turn (turns.js), and throws it when its turn
// comes. And like a person it sees some throws coming. Pure: it changes the buttons the CPU wants and
// keeps its notes on the brain (plain data, so it rolls back).
import { bodyInReach, liftable } from './lug.js';
import { allProps, heldBy, inReach } from './props.js';

export const FETCH = {
  first: 200, // frames before it first thinks of it, plus up to `more`
  every: 170, // and between one time and the next,
  more: 200, // plus up to this
  chance: { waiting: 0.7, going: 0.3 }, // that it goes for something then
  far: 280, // how far it will walk for one
  room: 110, // not with somebody closer than this
  give: 120, // frames before it gives up on getting there
  aim: [14, 30], // frames it holds one up before throwing: at least, and up to this much more
  range: 330, // a forward throw's
  blast: 205, // a drum: from no closer than this
  wait: 40, // and this much more before it throws from where it stands, its turn or not
  tire: 260, // frames it carries one about before it throws it regardless
  heeds: 0.4, // how often it gets its guard up against one thrown at it
};

// Somebody lying there knocked out (lug.js): one look at each of them, and what it does with them.
export const HAUL = {
  chance: 0.75, // that it goes for them,
  far: 230, // from no further off than this
  above: 260, // or this high up, on the way down
  wait: [6, 14], // frames it takes to think of it: at least, and up to this much more
  give: 70, // frames before it gives up on getting there
  aim: [3, 20], // frames with them overhead before it throws: at least, and up to this much more
  mark: 260, // it throws at somebody else this close, or else off the nearer end
};

const some = (brain, n) => Math.floor(brain.random('defRngState') * n);

/** Fetching something or carrying it: decides the buttons and returns true, or leaves them alone. */
export function propCpu(brain, self, target, want, waiting, here) {
  const game = brain.world;
  const note = (brain.prop ??= { wait: FETCH.first + some(brain, FETCH.more), key: null, left: 0, aim: 0, hold: 0 });
  if (self.lugs) return haul(brain, self, want, here);
  if (goHaul(brain, self, want, here)) return true;
  if (self.carry) return carryOn(brain, note, self, target, want, waiting, here);
  note.aim = 0;
  if (note.key) return fetch(game, note, self, want, here);
  if (--note.wait > 0) return false;
  note.wait = FETCH.every + some(brain, FETCH.more);
  if (brain.random('defRngState') >= FETCH.chance[waiting ? 'waiting' : 'going'] || crowded(game, self)) return false;
  const near = allProps(game.site)
    .filter((q) => fetchable(q, self, here))
    .sort((a, b) => Math.abs(a.x - self.x) - Math.abs(b.x - self.x))[0];
  if (!near) return false;
  note.key = near.key;
  note.left = FETCH.give;
  note.hold = FETCH.aim[0] + some(brain, FETCH.aim[1]);
  return fetch(game, note, self, want, here);
}

const crowded = (game, self) =>
  game.fighters.some((o) => o !== self && !o.out && Math.abs(o.x - self.x) < FETCH.room && Math.abs(o.y - self.y) < 90);

const fetchable = (q, self, here) =>
  q.state === 'idle' && Math.abs(q.y - self.y) < 4 && q.x > here.left && q.x < here.right && Math.abs(q.x - self.x) < FETCH.far;

function only(want, dirX) {
  want.attack = want.special = want.shield = want.jump = want.holdJump = want.down = false;
  want.dirY = 0;
  want.dirX = dirX;
}

function fetch(game, note, self, want, here) {
  const q = allProps(game.site).find((o) => o.key === note.key);
  if (!q || !fetchable(q, self, here) || --note.left <= 0 || crowded(game, self)) {
    note.key = null;
    return false;
  }
  only(want, Math.sign(q.x - self.x));
  if (inReach(game, self) === q) {
    want.dirX = 0;
    want.shield = want.attack = true;
  }
  return true;
}

/** Somebody out cold close by, and it feels like picking them up: go and do it. */
function goHaul(brain, self, want, here) {
  if (self.carry) return false;
  const note = (brain.haul ??= { id: null, wait: 0, left: 0, aim: 0, seen: [] });
  const { fighters } = brain.world;
  // Up again, or gone: worth another look the next time.
  note.seen = note.seen.filter((id) => fighters.some((o) => o.id === id && o.limp > 0));
  if (!note.id) {
    const near = fighters.find((o) => o !== self && liftable(o) && !note.seen.includes(o.id) && o.y < self.y + 4 && o.y > self.y - (o.grounded ? 4 : HAUL.above) && Math.abs(o.x - self.x) < HAUL.far && o.x > here.left && o.x < here.right);
    if (!near) return false;
    note.seen.push(near.id);
    if (brain.random('defRngState') >= HAUL.chance) return false;
    note.id = near.id;
    note.left = HAUL.give;
    note.wait = HAUL.wait[0] + some(brain, HAUL.wait[1]);
    note.aim = HAUL.aim[0] + some(brain, HAUL.aim[1]);
  }
  const v = fighters.find((o) => o.id === note.id);
  if (!v || !liftable(v) || v.y > self.y + 4 || --note.left <= 0) {
    note.id = null;
    return false;
  }
  if (note.wait-- > 0) return false;
  only(want, Math.abs(v.x - self.x) > 12 ? Math.sign(v.x - self.x) : 0);
  if (bodyInReach(brain.world, self) === v) {
    want.dirX = 0;
    want.shield = want.attack = true;
  }
  return true;
}

/** Somebody over its head: at whoever else is near, or off the nearer end of the floor. */
function haul(brain, self, want, here) {
  const note = (brain.haul ??= { id: null, wait: 0, left: 0, aim: 12, seen: [] });
  note.id = null;
  const others = brain.world.fighters.filter((o) => o !== self && o.id !== self.lugs && !o.out && o.state !== 'hitstun' && Math.abs(o.y - self.y) < 60 && Math.abs(o.x - self.x) < HAUL.mark);
  const mark = others.sort((a, b) => Math.abs(a.x - self.x) - Math.abs(b.x - self.x))[0];
  const dir = mark ? Math.sign(mark.x - self.x) || self.facing : self.x - here.left < here.right - self.x ? -1 : 1;
  const room = dir > 0 ? here.right - self.x : self.x - here.left;
  only(want, room > 40 ? dir : 0);
  if (self.state === 'attack' || note.aim-- > 0) return true;
  want.dirX = dir;
  want.attack = true;
  return true;
}

/** Something over its head: line it up, keep the distance it needs, and let go. */
function carryOn(brain, note, self, target, want, waiting, here) {
  const q = heldBy(brain.world.site, self);
  note.key = null;
  note.aim++;
  only(want, 0);
  if (!q) return true;
  const lit = q.fuse > 0;
  if (!target || target.out) {
    if (note.aim > 60) want.shield = true;
    return true;
  }
  const dx = target.x - self.x;
  const dir = Math.sign(dx) || self.facing;
  const d = Math.abs(dx);
  const above = self.y - target.y;
  const least = q.kind === 'drum' && !lit ? FETCH.blast : 0;
  const tired = note.aim > FETCH.tire;
  const overhead = above > 110 && d < 120;
  const go = lit || tired || !waiting || note.aim > note.hold + FETCH.wait || (d < 130 && least === 0);
  const back = dir > 0 ? self.x - here.left : here.right - self.x;
  if (note.aim >= note.hold && go && (tired || lit || overhead || (d <= FETCH.range && Math.abs(above) < 110 && (d >= least || back < 50)))) {
    want.attack = true;
    if (overhead) want.dirY = -1;
    else want.dirX = dir;
    return true;
  }
  const ahead = dir > 0 ? here.right - self.x : self.x - here.left;
  if (d < least && back > 50) want.dirX = -dir;
  else if (!waiting && d > FETCH.range - 30 && ahead > 40) want.dirX = dir;
  else if (self.facing !== dir) want.dirX = dir;
  return true;
}

/** Something on its way at it: guard up, now and then (one seeded throw per throw). */
export function dodgeThrown(brain, self, st, want) {
  for (const q of allProps(st)) {
    if (q.state !== 'thrown' || q.owner === self.id || Math.abs(q.vx) < 3) continue;
    const frames = ((self.x - q.x) * Math.sign(q.vx)) / Math.abs(q.vx);
    if (frames < 0 || frames > 13 || q.y < self.y - 150 || q.y > self.y + 60) continue;
    if (brain.thrown !== q.n) {
      brain.thrown = q.n;
      brain.thrownHeeds = brain.random('defRngState') < FETCH.heeds;
    }
    if (!brain.thrownHeeds) continue;
    only(want, 0);
    want.shield = true;
    return true;
  }
  return false;
}
