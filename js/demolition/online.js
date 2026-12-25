// Online play for demolition.html: the room screen (make or join, then who's here and their picks),
// and the session and connections that carry a match. The netcode and the room server are the main
// game's (js/session.js, js/netplay.js, js/online.js); venue.js says how this page builds a match
// and keeps it from pairing with a main-game page. main.js draws and steps the match itself.
import { CHARACTERS } from '../config.js';
import { RoomLink, cleanCode, createRoom, serverUrl } from '../online.js';
import { OnlineSession } from '../session.js';
import { paceOf } from './pace.js';
import { PLACES as STAGES, ROOM_BUILD, onlineGame } from './venues.js';

const ERRORS = {
  'not-found': "That room doesn't exist. Check the code, or ask for a new link.",
  full: 'That room is already full.',
  expired: 'That room has closed. Ask your friend for a new link.',
  rate: 'Too many tries from here. Wait a minute and try again.',
  server: "Can't reach the room server. Try again in a moment.",
  origin: "This page isn't allowed to use the room server.",
  quiet: 'Connection lost.',
  closed: 'Connection lost.',
  removed: 'The host took you out of the room.',
  left: 'The connection to your friend ended.',
  hostLeft: 'The host left, so the room has closed.',
  version: 'That room runs a different version (or the regular game). Both reload this page, then make a new room.',
};
const PLACES = 4;
const cap = (s) => s[0].toUpperCase() + s.slice(1);

export class Lobby {
  /**
   * `root` is #rooms, `readout` the ping line. `hooks`: level() and pace(), chosen on the menu;
   * show() the room screen; start(session) a match; back() out of a match to the room; left() the
   * room; gone(slot) a CPU has someone's fighter; results(session) who wants a rematch changed.
   * fighter() picked on the menu; name() last typed here and named(name) a new one; place() the stage
   * on this page now (a key of venues.js) and travel(place) a promise of another. `roster`: who can be picked.
   */
  constructor(root, readout, params, hooks, roster) {
    this.roster = roster;
    this.root = root;
    this.readout = readout;
    this.params = params;
    this.hooks = hooks;
    this.server = serverUrl(params);
    this.session = null;
    this.link = null;
    this.code = null;
    this.url = '';
    this.fighter = roster[0];
    this.loading = false; // getting another stage ready
    this.fill = true; // CPUs in the empty places
    this.message = null; // { text, until }: a line about someone leaving and the like
    this.view = 'home';
    this.attempt = 0; // a room still being made when this page has moved on is dropped

    for (const key of roster) {
      const b = document.createElement('button');
      b.type = 'button';
      b.dataset.fighter = key;
      b.textContent = CHARACTERS[key].name;
      this.q('.d-roster').append(b);
    }

    root.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (b) this.click(b);
    });
    const field = this.q('.d-codeinput');
    field.addEventListener('input', () => field.classList.remove('bad'));
    field.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') this.joinTyped();
      e.stopPropagation(); // typing a code isn't a game key
    });

    const name = this.q('.d-nameinput');
    name.value = hooks.name();
    name.addEventListener('input', () => {
      hooks.named(name.value);
      this.session?.setName(name.value);
      this.pump();
    });
    name.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') name.blur();
      e.stopPropagation();
    });

    // Pings and the lost-connection check keep running between matches, and in a background tab.
    setInterval(() => {
      if (!this.session) return;
      this.session.update(performance.now());
      this.pump();
      this.showReadout();
    }, 250);
  }

  q(selector) {
    return this.root.querySelector(selector);
  }

  /** Show one part of the room screen: 'home', 'join', 'busy', 'error' or 'lobby'. */
  part(name, text = '') {
    this.view = name;
    for (const v of this.root.querySelectorAll('[data-view]')) v.hidden = v.dataset.view !== name;
    if (name === 'busy') this.q('.d-busy').textContent = text;
    if (name === 'error') this.q('.d-error').textContent = text;
    if (name === 'lobby') this.render();
  }

  /** From the menu, or a link with ?room=CODE (`roomParam` as it was in the address). */
  open(roomParam = null) {
    this.leave();
    this.fighter = this.hooks.fighter();
    const code = roomParam === null ? null : cleanCode(roomParam);
    if (!this.server) this.part('error', "Online play isn't switched on yet.");
    else if (roomParam !== null && !code) this.part('error', ERRORS['not-found']);
    else if (code) {
      this.q('.d-joincode').textContent = code;
      this.part('join');
    } else this.part('home');
    this.hooks.show();
  }

  click(b) {
    const what = b.dataset.online;
    const s = this.session;
    if (what === 'create') this.host();
    else if (what === 'join') this.join(this.q('.d-joincode').textContent);
    else if (what === 'join-code') this.joinTyped();
    else if (what === 'home') this.open();
    else if (what === 'menu') {
      this.leave();
      this.hooks.left();
    } else if (what === 'copy') this.copy(b);
    else if (what === 'go' && s) {
      if (s.host) {
        s.setPick(s.me.character, true);
        s.start();
      } else s.setPick(s.me.character, !s.me.ready);
    } else if (what === 'without' && s) s.startWithout();
    else if (b.dataset.remove && s) s.remove(Number(b.dataset.remove));
    else if (b.dataset.fighter && s) {
      this.fighter = b.dataset.fighter;
      s.setPick(this.fighter, s.me.ready);
    } else if (b.dataset.fill !== undefined && s) {
      this.fill = b.dataset.fill === '1';
      s.setRules({ cpus: this.fill ? PLACES - 1 : 0 });
    } else if (b.dataset.cpu && s) s.setRules({ level: b.dataset.cpu });
    else if (b.dataset.tempo && s) s.setRules({ pace: b.dataset.tempo });
    else if (b.dataset.place && s) s.setRules({ place: b.dataset.place });
    else return;
    this.pump();
    this.render();
  }

  joinTyped() {
    const field = this.q('.d-codeinput');
    const code = cleanCode(field.value);
    if (code) this.join(code);
    else {
      field.focus();
      field.classList.add('bad');
    }
  }

  copy(button) {
    const say = (text) => {
      button.textContent = text;
      setTimeout(() => (button.textContent = 'Copy link'), 1600);
    };
    if (!navigator.clipboard) return say('Select it below');
    navigator.clipboard.writeText(this.url).then(
      () => say('Copied'),
      () => say('Select it below'),
    );
  }

  roomUrl(code) {
    const u = new URL(location.href);
    u.search = '';
    u.hash = '';
    if (this.params.has('server')) u.searchParams.set('server', this.params.get('server'));
    u.searchParams.set('room', code);
    return u.toString();
  }

  async host() {
    this.part('busy', 'Making a room…');
    const attempt = ++this.attempt;
    try {
      const { code, key } = await createRoom(this.server);
      if (attempt === this.attempt) this.connect({ code, key, role: 'host' });
    } catch (e) {
      if (attempt === this.attempt) this.part('error', ERRORS[e.message] ?? ERRORS.server);
    }
  }

  join(code) {
    this.part('busy', 'Joining the room…');
    this.connect({ code, role: 'guest' });
  }

  connect({ code, key, role }) {
    this.code = code;
    this.url = this.roomUrl(code);
    const session = new OnlineSession({
      role,
      character: this.fighter,
      name: this.hooks.name(),
      rules: { cpus: this.fill ? PLACES - 1 : 0, level: this.hooks.level(), pace: this.hooks.pace(), place: this.hooks.place() },
      build: ROOM_BUILD,
      roster: this.roster,
      makeGame: onlineGame,
    });
    this.session = session;
    this.link = new RoomLink({
      server: this.server,
      rtc: this.params.get('rtc') !== '0',
      onMessage: (seat, ch, msg) => {
        if (this.session !== session) return;
        session.receive(seat, ch, msg, performance.now());
        this.pump();
      },
      onState: (state, detail, seat) => {
        if (this.session !== session) return;
        const now = performance.now();
        if (state === 'joined') {
          session.setSeat(detail.seat, detail.capacity);
          if (role === 'host') session.open();
          else this.part('busy', 'Waiting for the host…');
        } else if (state === 'connecting') {
          if (role === 'guest' && this.view === 'busy') this.part('busy', 'Connecting…');
        } else if (state === 'open') {
          if (role === 'host') session.join(seat, now);
          else session.begin(now);
        } else if (state === 'gone') session.gone(seat);
        else if (state === 'error') {
          this.leave(false);
          this.part('error', ERRORS[detail] ?? ERRORS.server);
          this.hooks.back();
          return;
        } else if (state === 'closed') session.closed();
        this.pump();
        this.showReadout();
      },
    });
    this.link.connect({ code, key, role });
  }

  /** Call once per real step while a match is on: relayed messages go out, the rest is acted on. */
  tick() {
    this.link?.tick();
    this.pump();
  }

  /** Send what the session wants sent and act on what changed. */
  pump() {
    const session = this.session;
    if (!session) return;
    if (this.link) for (const { to, ch, msg } of session.drain()) this.link.send(to, ch, msg);
    for (const n of session.takeNotes()) {
      if (this.session !== session) return;
      if (n.type === 'lobby') {
        if (session.state === 'pick' && this.view !== 'lobby') {
          this.part('lobby');
          this.hooks.show();
        }
        this.render();
        if (session.state === 'results') this.hooks.results(session);
      } else if (n.type === 'back') {
        this.part('lobby');
        this.hooks.back();
      } else if (n.type === 'start') this.hooks.start(session);
      else if (n.type === 'gone') {
        this.hooks.gone(n.slot);
        this.say(`${session.nameOf(session.spec.players[n.slot].seat) || `P${n.slot + 1}`} left. A CPU plays on.`);
      } else if (n.type === 'alone') this.say('Everyone else left.');
      else if (n.type === 'dropped') this.say("Your connection stalled, so a CPU took over. You're in the next one.");
      else if (n.type === 'refused') this.say('Someone has an old version: ask them to reload.');
      else if (n.type === 'kick') this.link?.kick(n.seat);
      else if (n.type === 'lost' || n.type === 'mismatch') {
        const reason = session.reason === 'left' && !session.host ? 'hostLeft' : session.reason;
        this.leave(false);
        this.part('error', ERRORS[reason] ?? ERRORS.closed);
        this.hooks.back();
        return;
      }
    }
  }

  /** The host has picked another stage: get it ready, telling the others that this page may go quiet. */
  async travel(place) {
    const session = this.session;
    if (this.loading) return; // (render looks again when it is done)
    this.loading = true;
    session.setLoading(true, performance.now());
    this.pump();
    let ok = true;
    try {
      await this.hooks.travel(place);
    } catch (err) {
      console.error(err);
      ok = false;
    }
    this.loading = false;
    if (this.session !== session) return this.render();
    session.setLoading(false, performance.now());
    this.pump();
    if (ok) return this.render();
    this.leave();
    this.part('error', "That stage couldn't be loaded here.");
    return undefined;
  }

  /** Leave the room (telling the others unless `tell` is false). */
  leave(tell = true) {
    this.attempt++;
    if (this.session && tell) {
      this.session.leave();
      if (this.link) for (const { to, ch, msg } of this.session.drain()) this.link.send(to, ch, msg);
    }
    this.link?.close();
    this.link = this.session = this.code = null;
    this.message = null;
    this.showReadout();
    // Don't rejoin a spent room on reload.
    const u = new URL(location.href);
    if (u.searchParams.has('room')) {
      u.searchParams.delete('room');
      history.replaceState(null, '', u);
    }
  }

  say(text) {
    this.message = { text, until: performance.now() + 8000 };
    this.showReadout();
  }

  /** The ping line (and any passing note), online only. */
  showReadout() {
    const s = this.session;
    if (this.message && performance.now() > this.message.until) this.message = null;
    const lines = [];
    if (s && this.link?.isOpen) {
      const route = { direct: 'direct', turn: 'via relay', relay: 'via server' }[this.link.path] ?? '';
      lines.push([`Ping ${s.rtt === null ? '…' : `${Math.round(s.rtt)} ms`}`, route].filter(Boolean).join(' · '));
    }
    if (s?.heldUp) lines.push(s.heldUp === 'host' ? 'The host has gone quiet. Waiting for them (Esc leaves).' : 'Waiting for the others…');
    if (this.message) lines.push(this.message.text);
    this.readout.textContent = lines.join('\n');
    this.readout.hidden = !lines.length;
    this.readout.classList.toggle('slow', !!s && s.rtt !== null && s.rtt > 150);
  }

  /** Who is here, what they've picked, and what this page can do about it. */
  render() {
    const s = this.session;
    if (!s || this.view !== 'lobby') return;
    if (s.state === 'pick' && Object.hasOwn(STAGES, s.rules.place) && s.rules.place !== this.hooks.place()) this.travel(s.rules.place);
    this.q('.d-roomcode').textContent = this.code;
    this.q('.d-url').textContent = this.url;
    const list = this.q('.d-seats');
    const people = s.lineup();
    list.textContent = '';
    for (let i = 0; i < PLACES; i++) {
      const p = people[i];
      const row = document.createElement('li');
      let who = 'Empty';
      let state = 'send the link';
      if (p) {
        who = p.seat === null ? 'CPU' : p.me ? 'You' : p.name || `P${i + 1}`;
        state = p.seat === null ? cap(s.rules.level) : p.seat === 0 ? 'Host' : p.ready || p.in ? 'Ready' : p.away ? 'Away' : 'Choosing';
        if (p.wins) state += ` · ${p.wins} ${p.wins === 1 ? 'win' : 'wins'}`;
      }
      row.classList.toggle('me', !!p?.me);
      row.classList.toggle('empty', !p);
      for (const [cls, text] of [['who', who], ['what', p ? CHARACTERS[p.character].name : ''], ['state', state]]) {
        const cell = document.createElement('span');
        cell.className = cls;
        cell.textContent = text;
        row.appendChild(cell);
      }
      if (s.host && p && p.seat) {
        const out = document.createElement('button');
        out.type = 'button';
        out.dataset.remove = p.seat;
        out.textContent = 'Remove';
        out.setAttribute('aria-label', `Remove ${who} from the room`);
        row.appendChild(out);
      }
      list.appendChild(row);
    }
    for (const b of this.root.querySelectorAll('[data-fighter]')) b.classList.toggle('on', b.dataset.fighter === s.me.character);
    for (const row of this.root.querySelectorAll('.d-rules')) row.hidden = !s.host;
    for (const b of this.root.querySelectorAll('[data-fill]')) b.classList.toggle('on', (b.dataset.fill === '1') === s.rules.cpus > 0);
    for (const b of this.root.querySelectorAll('[data-cpu]')) b.classList.toggle('on', b.dataset.cpu === s.rules.level);
    for (const b of this.root.querySelectorAll('[data-tempo]')) b.classList.toggle('on', b.dataset.tempo === s.rules.pace);
    for (const b of this.root.querySelectorAll('[data-place]')) b.classList.toggle('on', b.dataset.place === s.rules.place);
    const go = this.q('[data-online="go"]');
    const others = people.some((p) => p.seat !== null && !p.me);
    let wait = '';
    this.q('[data-online="without"]').hidden = !s.canSkip;
    if (s.host) {
      go.querySelector('b').textContent = 'Start';
      go.disabled = !s.canStart;
      go.hidden = s.canSkip; // (Start without them has its place)
      if (!others) wait = 'Send the link to a friend. You can start once they press Ready.';
      else if (!s.canStart) wait = 'Waiting for everyone to press Ready.';
    } else {
      go.querySelector('b').textContent = s.me.ready ? 'Not ready' : 'Ready';
      go.disabled = s.playing;
      go.hidden = false;
      if (s.playing) wait = "A match is on. You're in the next one.";
      else wait = s.me.ready ? 'Waiting for the host to start.' : 'Pick a fighter and press Ready.';
      if (s.rules.pace) wait += ` Pace: ${paceOf(s.rules.pace).label.toLowerCase()}.`;
    }
    if (this.loading) {
      go.disabled = true;
      this.q('[data-online="without"]').hidden = true;
      go.hidden = false;
      wait = `Getting the ${STAGES[s.rules.place]?.name ?? 'stage'} ready…`;
    } else if (!s.host && STAGES[s.rules.place]) wait += ` Stage: ${STAGES[s.rules.place].name}.`;
    this.q('.d-wait').textContent = wait;
  }
}
