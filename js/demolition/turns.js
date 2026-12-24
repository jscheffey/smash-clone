// CPUs that wait their turn (a pace with `turns`, pace.js). A few of them at a time go in; the rest
// hang back at a distance, watching, and only hit back if someone comes to them. After its go,
// whether it landed or not, a CPU backs off for a moment before the next. Pure: it changes the
// buttons the CPU wants, and keeps its own count on the brain (plain data, so it rolls back).

/** Call once per step for each CPU: keeps its count. Returns whether it may go in just now. */
export function countTurn(turns, brain, self, target) {
  const game = brain.world;
  if (!turns || !game?.cpus) return true;
  const turn = (brain.turn ??= { on: false, foe: null, left: turns.open + some(brain, turns) });
  const foe = game.fighters.find((f) => f.id === brain.targetId);
  if (turn.left > 0) turn.left--;
  if (turn.on) {
    // It landed one: a moment to follow up, and that is the exchange over.
    if (foe?.state === 'hitstun' && foe.lastHitBy === self.id) turn.left = Math.min(turn.left, turns.after);
    // Sent flying itself, nobody left to fight, or it has turned on someone who is taken: over too.
    const swapped = turn.foe !== brain.targetId && !room(turns, brain, game);
    turn.foe = brain.targetId;
    if (turn.left <= 0 || self.limp > 0 || !foe || foe.out || swapped) {
      turn.on = false;
      const duel = left(game) === 2 ? turns.duel : 1;
      turn.left = Math.round((turns.rest + some(brain, turns)) * (brain.p.rest ?? 1) * duel);
    }
  } else if (turn.left <= 0 && foe && !(self.limp > 0) && room(turns, brain, game)) {
    turn.on = true;
    turn.foe = brain.targetId;
    turn.left = turns.go;
  }
  return turn.on || !target;
}

const some = (brain, turns) => Math.floor(brain.random('defRngState') * turns.restMore);

const left = (game) => game.fighters.filter((f) => !f.out).length;

/** Is there room for one more to go in, on this target and in the match? */
function room(turns, brain, game) {
  let same = 0;
  let all = 0;
  for (const [f, other] of game.cpus) {
    if (other === brain || f.out || !other.turn?.on) continue;
    all++;
    if (other.targetId === brain.targetId) same++;
  }
  return same < turns.perTarget && all < (turns.total[left(game)] ?? 1);
}

/**
 * It isn't this CPU's turn: no swinging, unless someone has come to it, and it waits at a
 * distance. `here` is what it stands on, or null in the air.
 */
export function hangBack(turns, self, target, want, here) {
  const dx = target.x - self.x;
  const close = Math.abs(dx) < turns.close && Math.abs(target.y - self.y) < 90;
  // Backed up against the end of the floor, or swung at: it stands its ground.
  if (close && here && (target.state === 'attack' || !space(here, self, -Math.sign(dx)))) return;
  if (want.shield && want.attack) want.shield = false; // (that is a grab)
  want.attack = want.special = false;
  if (!here) return;
  want.jump = want.holdJump = want.down = false;
  want.dirX = keepAway(turns, self, dx, here);
}

/** Is there floor to walk on that way? */
const space = (here, self, way) => (way > 0 ? here.right - self.x : self.x - here.left) > 70;

/** Which way to walk to wait at a comfortable distance, without backing off the end of the floor. */
function keepAway(turns, self, dx, here) {
  const dir = Math.sign(dx) || 1;
  const d = Math.abs(dx);
  if (d < turns.near && space(here, self, -dir)) return -dir;
  if (d > turns.far && space(here, self, dir)) return dir;
  return self.facing === dir || self.state === 'shield' ? 0 : dir; // turn to watch
}
