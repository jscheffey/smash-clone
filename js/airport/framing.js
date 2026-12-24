// What the Airport's camera frames: the Demolition Site's rules (../demolition/framing.js) with this
// stage's floors and shows. Pure and cosmetic.
import { FRAMING, Framing } from '../demolition/framing.js';
import { GATE } from './gate.js';
import { ROLL } from './roll.js';
import { SLIDE } from './slide.js';

export class GateFraming extends Framing {
  /** 0 the deck (lounge, bridge, the jet's back), 1 the ground, null: in the air, or somewhere of their own. */
  floorOf(f) {
    if (f.state === 'hitstun' || (f.limp ?? 0) > 0 || f.y < FRAMING.high) return null;
    if (f.y <= 60) return f.x > GATE.pier.left - FRAMING.wide && f.x < GATE.jet.nose + FRAMING.wide ? 0 : null;
    return f.y < GATE.apron.top + 20 && Math.abs(f.x) < 700 ? 1 : null;
  }

  /** The buggy on its way, the engine at work, and the jet itself as it gets going. */
  shows(game, crowd) {
    const { buggy, engine, roll, slide } = game.site;
    const out = [];
    const k = crowd ? 0.5 : 0.8;
    if (buggy.mode === 'warn' || buggy.mode === 'go') out.push({ x: buggy.x, y: 0, pull: k });
    if (engine.mode === 'warn' || engine.mode === 'pull') out.push({ x: GATE.engine.right - 40, y: 0, pull: k });
    if (slide.mode === 'blow' || (slide.mode === 'out' && slide.t < 60)) out.push({ x: SLIDE.top.x, y: 0, pull: 0.9 }, { x: SLIDE.foot.x + 60, y: 120, pull: 0.9 });
    if (roll.mode === 'warn' || (roll.mode === 'roll' && roll.t < 260)) out.push({ x: GATE.engine.left, y: 0, pull: k }, { x: GATE.jet.nose, y: 40, pull: k });
    // And the moment it leaves the ground.
    if (roll.mode !== 'gate' && roll.t > ROLL.lift - 40 && roll.t < ROLL.lift + 140) out.push({ x: 60, y: -200, pull: 0.8 }, { x: GATE.jet.nose, y: 200, pull: 0.8 });
    return out;
  }
}
