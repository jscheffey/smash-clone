// The recordings (assets/sound/): one file of sounds per fighter, one for everybody and one for the
// breakable stages, each cut up by bank.json. They are fetched and unpacked in the background; until
// one is there (or if it never comes) the game's synthesised sounds stand in for it. Cosmetic only.
// Who recorded what: CREDITS.md.

/** The recordings of anybody's (the fighters' own are named by their `voice` in config.js). */
export const COMMON = 'common';
export const STAGE = 'stage';

/**
 * How much later than written everything in an unpacked file is, in seconds: some browsers leave an
 * MP3's run-in on and some take it off. Every file opens with a click, `mark` seconds in, to tell by.
 */
export function lateness(samples, rate, mark) {
  const until = Math.min(samples.length, Math.round(rate * (mark + 0.13)));
  let peak = 0;
  for (let i = 0; i < until; i++) peak = Math.max(peak, Math.abs(samples[i]));
  if (peak < 0.15) return 0; // no click: take it as written
  let i = 0;
  while (Math.abs(samples[i]) < peak * 0.4) i++;
  return i / rate - mark;
}

export class Bank {
  constructor(base = './assets/sound/') {
    this.base = base;
    this.index = null; // bank.json, once it is here
    this.files = new Map(); // name → { buffer, late }
    this.asked = new Map(); // name → the promise of it
    this.last = new Map(); // file/kind → the take played last
  }

  /**
   * Fetch and unpack `names`, one after another, and tell `each` about every one that is done with.
   * Never fails: what doesn't arrive stays silent, and is asked for again the next time.
   */
  async load(names, each = () => {}) {
    for (const name of names) {
      if (!this.asked.has(name)) this.asked.set(name, this.fetch(name).catch(() => this.asked.delete(name)));
      await this.asked.get(name);
      each(name);
    }
  }

  async fetch(name) {
    this.listing ??= get(`${this.base}bank.json`).then((r) => r.json());
    try {
      this.index ??= await this.listing;
    } catch (e) {
      this.listing = null;
      throw e;
    }
    const bytes = await (await get(`${this.base}${name}.mp3`)).arrayBuffer();
    const buffer = await unpack(bytes);
    this.files.set(name, { buffer, late: lateness(buffer.getChannelData(0), buffer.sampleRate, this.index.mark) });
  }

  /** Whether `file` is here and has any `kind`. */
  has(file, kind) {
    return this.files.has(file) && !!this.index.files[file][kind];
  }

  /**
   * One take of `kind` out of `file`, never the last one again (unless there is no other): { buffer,
   * at, dur, loudest } (seconds; `loudest` from its start), or null when it isn't here. `dice`: 0 up to 1.
   */
  take(file, kind, dice = Math.random()) {
    if (!this.has(file, kind)) return null;
    const takes = this.index.files[file][kind];
    const key = `${file}/${kind}`;
    const last = this.last.get(key) ?? -1;
    let i = Math.floor(dice * (last < 0 || takes.length < 2 ? takes.length : takes.length - 1));
    if (last >= 0 && takes.length > 1 && i >= last) i++;
    this.last.set(key, i);
    const { buffer, late } = this.files.get(file);
    const [at, dur, loudest = 0] = takes[i];
    return { buffer, at: Math.max(0, at + late), dur, loudest };
  }
}

async function get(url) {
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url}: ${r.status}`);
  return r;
}

/** An MP3's samples. (Without an AudioContext, which has to wait for a key or a click.) */
async function unpack(bytes) {
  const Offline = window.OfflineAudioContext ?? window.webkitOfflineAudioContext;
  return new Offline(1, 1, 44100).decodeAudioData(bytes);
}
