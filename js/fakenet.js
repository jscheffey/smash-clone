// A fake network link for testing online play without a server: messages arrive after a seeded
// latency plus jitter, some are lost, and they can overtake each other. Time is whatever the
// caller passes in (ms), so it runs the same every time. For tests and tools/netsim.js. Pure.

/** Deterministic number in [0, 1) (mulberry32) from a state object's `s`. */
export function rand(st) {
  let t = (st.s = (st.s + 0x6d2b79f5) >>> 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

/**
 * One direction of a link. A message sent at `now` arrives at now + latency + jitter × U[0, 1)
 * (ms), or is lost with probability `loss`. Messages travel as JSON text, like a real channel.
 */
export class FakeLink {
  constructor({ latency = 50, jitter = 0, loss = 0, seed = 1 } = {}) {
    this.latency = latency;
    this.jitter = jitter;
    this.loss = loss;
    this.rng = { s: (Math.imul(seed, 0x9e3779b1) ^ 0x7f4a7c15) >>> 0 || 1 };
    this.queue = []; // { at, n, text }
    this.n = 0;
    this.sent = 0;
    this.lost = 0;
    this.bytes = 0;
  }

  send(now, msg) {
    const text = JSON.stringify(msg);
    this.sent++;
    this.bytes += text.length;
    if (rand(this.rng) < this.loss) {
      this.lost++;
      return;
    }
    this.queue.push({ at: now + this.latency + this.jitter * rand(this.rng), n: this.n++, text });
  }

  /** Everything that has arrived by `now`, in arrival order. */
  receive(now) {
    const ready = this.queue.filter((m) => m.at <= now).sort((a, b) => a.at - b.at || a.n - b.n);
    if (!ready.length) return [];
    this.queue = this.queue.filter((m) => m.at > now);
    return ready.map((m) => JSON.parse(m.text));
  }
}

/** Two links, one each way, for a round trip of `rtt` ms (half each way). */
export function linkPair({ rtt = 100, jitter = 0, loss = 0, seed = 1 } = {}) {
  return [
    new FakeLink({ latency: rtt / 2, jitter, loss, seed: seed * 2 + 1 }),
    new FakeLink({ latency: rtt / 2, jitter, loss, seed: seed * 2 + 2 }),
  ];
}
