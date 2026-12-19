// Mutators: one silly rule for a whole match (MUTATORS in config.js). Pure: they return changed
// copies of characters, COMBAT and MECHANICS; nothing shared is modified.
import { CHARACTERS, DEFAULT_CHARACTER, MUTATORS, makeCharacter } from './config.js';

const scaled = (base, factors = {}) => {
  const out = { ...base };
  for (const [k, f] of Object.entries(factors)) if (typeof base[k] === 'number') out[k] = base[k] * f;
  return out;
};

/** A character (key or object) with mutator `name`'s stat changes. Unknown name: unchanged. */
export function mutateCharacter(character, name) {
  const base = typeof character === 'string' ? CHARACTERS[character] : character ?? CHARACTERS[DEFAULT_CHARACTER];
  const m = MUTATORS[name];
  if (!m?.stats) return base;
  const changes = {};
  for (const [k, f] of Object.entries(m.stats)) if (typeof base[k] === 'number') changes[k] = base[k] * f;
  return makeCharacter(base, changes);
}

/** COMBAT with the mutator's changes (factors). */
export const mutateCombat = (combat, name) => scaled(combat, MUTATORS[name]?.combat);

/** MECHANICS with the mutator's changes (values, not factors). */
export const mutateMechanics = (mechanics, name) => ({ ...mechanics, ...(MUTATORS[name]?.mechanics ?? {}) });

/** The mutator for 'random' (seeded: a match number or seed), or the name itself. */
export function pickMutator(name, seed = 0) {
  if (name !== 'random') return MUTATORS[name] ? name : null;
  const keys = Object.keys(MUTATORS);
  return keys[((seed % keys.length) + keys.length) % keys.length];
}
