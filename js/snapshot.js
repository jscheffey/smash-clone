// Saving and restoring a whole Game, for rollback netcode (netplay.js), resyncs and replays.
// Pure: no DOM, timers or randomness.
//
// A snapshot is plain data (arrays, plain objects, numbers, strings, booleans, null): every field
// of the game that changes during a match. What never changes once the game is built (the stage's
// shape, the characters, combat rules, the CPU's settings) is left out and stays on the instance,
// so a snapshot only restores into a Game built with the same options, which is what both peers of
// an online match have.
//
// The copy is generic: any field a module adds to a Fighter, Projectile, Item, ItemManager or
// CpuController later is saved and restored without changes here. Only fields that hold shared,
// read-only data are listed below (STATIC), and restore() deletes fields the snapshot doesn't have.
import { ITEM_KINDS } from './config.js';
import { syncStage } from './hazards.js';
import { Item } from './items.js';
import { Projectile } from './projectile.js';

// Fields that are fixed for the whole match (or are handled one by one below).
const STATIC = {
  game: new Set(['stage', 'combat', 'mutator', 'players', 'stocks', 'invincibleFrames', 'countdownFrames', 'squeeze', 'fighters', 'projectiles', 'items', 'cpus', 'events']),
  fighter: new Set(['id', 'slot', 'kind', 'p', 'moves', 'combat', 'mech']),
  item: new Set(['def']),
  items: new Set(['rate', 'kinds', 'list']),
  cpu: new Set(['p', 'mech', 'seed', 'world', 'stage']), // world, stage: what it last looked at, set by every think()
};

/**
 * Deep copy of plain data. Keeps Infinity, NaN and -0 (JSON would not). Throws on a Map, Set or
 * function, which can't be part of the simulation's state (see CLAUDE.md: links are ids).
 */
export function cloneData(v) {
  if (v === null || typeof v !== 'object') {
    if (typeof v === 'function') throw new TypeError('functions are not snapshot data');
    return v;
  }
  if (Array.isArray(v)) {
    const out = new Array(v.length);
    for (let i = 0; i < v.length; i++) out[i] = cloneData(v[i]);
    return out;
  }
  if (v instanceof Map || v instanceof Set) throw new TypeError('Map/Set is not snapshot data');
  const out = {};
  for (const k in v) if (Object.prototype.hasOwnProperty.call(v, k)) out[k] = cloneData(v[k]);
  return out;
}

/** Plain copy of `obj`'s own fields, minus `skip`. */
function fieldsOf(obj, skip) {
  const out = {};
  for (const k of Object.keys(obj)) if (!skip.has(k)) out[k] = cloneData(obj[k]);
  return out;
}

/** Write `state` (a fieldsOf copy) back onto `obj`: copies its fields, deletes the ones it lacks. */
function assignFields(obj, state, skip) {
  for (const k of Object.keys(obj)) if (!skip.has(k) && !(k in state)) delete obj[k];
  for (const k of Object.keys(state)) obj[k] = cloneData(state[k]);
  return obj;
}

/**
 * A copy of a fighter to try something out on (render.js, koForecast): what never changes in a match
 * is shared with the real one, everything else is its own, so that stepping it leaves the match alone.
 */
export function copyFighter(f) {
  return Object.assign(Object.create(Object.getPrototypeOf(f)), f, fieldsOf(f, STATIC.fighter));
}

/** Everything about `game` that changes during a match, as plain data. */
export function snapshotGame(game) {
  return {
    game: fieldsOf(game, STATIC.game),
    fighters: game.fighters.map((f) => fieldsOf(f, STATIC.fighter)),
    projectiles: game.projectiles.map((p) => fieldsOf(p, new Set())),
    items: game.items
      ? { manager: fieldsOf(game.items, STATIC.items), list: game.items.list.map((i) => fieldsOf(i, STATIC.item)) }
      : null,
    cpus: [...game.cpus].map(([f, brain]) => ({ slot: f.slot, state: fieldsOf(brain, STATIC.cpu) })),
  };
}

/**
 * Put `game` back to `snap` (from snapshotGame on this game or on one built with the same options).
 * The snapshot itself is left untouched, so it can be restored again.
 */
export function restoreGame(game, snap) {
  if (snap.fighters.length !== game.fighters.length) throw new RangeError('snapshot is from a different game');
  assignFields(game, snap.game, STATIC.game);
  game.events = [];
  snap.fighters.forEach((state, i) => assignFields(game.fighters[i], state, STATIC.fighter));
  game.projectiles = snap.projectiles.map((state) => assignFields(Object.create(Projectile.prototype), state, new Set()));
  if (game.items && snap.items) {
    assignFields(game.items, snap.items.manager, STATIC.items);
    game.items.list = snap.items.list.map((state) =>
      assignFields(Object.assign(Object.create(Item.prototype), { def: ITEM_KINDS[state.kind] }), state, STATIC.item),
    );
  }
  for (const { slot, state } of snap.cpus) {
    const brain = game.cpus.get(game.fighters[slot]);
    if (brain) assignFields(brain, state, STATIC.cpu);
  }
  syncStage(game.stage, game.hazards); // the seesaw plank's slope lives on the stage
  game.stage.sync?.(game.site); // a breakable stage's surfaces, too
  return game;
}

// ---- Text form (for sending a snapshot to the other peer) ----------------------------------

// JSON can't hold Infinity, NaN or -0; they travel as { $n: 'Infinity' } and so on.
const replacer = (k, v) =>
  typeof v === 'number' && (!Number.isFinite(v) || Object.is(v, -0)) ? { $n: Object.is(v, -0) ? '-0' : String(v) } : v;
const reviver = (k, v) => (v && typeof v === 'object' && typeof v.$n === 'string' && Object.keys(v).length === 1 ? Number(v.$n) : v);

/** A snapshot as a string, exact (Infinity, NaN and -0 survive). */
export function encodeSnapshot(snap) {
  return JSON.stringify(snap, replacer);
}

/** The snapshot back from encodeSnapshot's string. */
export function decodeSnapshot(text) {
  return JSON.parse(text, reviver);
}

/**
 * 32-bit FNV-1a hash of a snapshot's text form, as 8 hex digits. Numbers print the same way on every
 * engine (the shortest round-trip form), so two engines agree exactly when their states do.
 */
export function checksum(snap) {
  const s = typeof snap === 'string' ? snap : encodeSnapshot(snap);
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(16).padStart(8, '0');
}
