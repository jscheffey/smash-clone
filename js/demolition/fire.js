// The bigger shows of fire on a breakable stage: a drum going up, a knockout's burst, spilt fuel burning.
// Each is a film of a simulated one (films.js, footage.js) on a card that faces the camera, lit like the rest
// of the smoke (smoke.js) and glowing by itself where it was hot. Cosmetic only.
import { HOTTEST, SHEETS } from './films.js';
import { LIGHTS, LIT, PLACE, SOLID, smokeMaterial } from './smoke.js';

const { cols, rows } = SHEETS.fire;

const vertex = `
  ${PLACE}
  ${LIGHTS}
  attribute vec4 iColor; // the smoke's; how much of it all shows
  attribute vec4 iHeat; // what the fire glows like (a colour, or none: fire), how hot it is
  attribute vec4 iShow; // the frame before, the one after, how far between them, 1 or (the other way round) -1
  attribute vec4 iNear; // how much of the box each of the two has in it; the point they are both about
  varying vec2 vAt, vTurn;
  varying vec4 vColor, vHeat;
  varying vec4 vCells, vNear;
  varying float vFlip, vBetween;
  void main() {
    vColor = iColor;
    vHeat = iHeat;
    vFlip = iShow.w;
    vBetween = iShow.z;
    vNear = iNear;
    vAt = vec2(position.x * vFlip, position.y) + 0.5;
    vec2 row = floor(iShow.xy / ${cols}.0);
    vCells = vec4(iShow.x - row.x * ${cols}.0, row.x, iShow.y - row.y * ${cols}.0, row.y);
    gl_Position = placed(position.xy - vec2((iNear.z - 0.5) * vFlip, iNear.w - 0.5), vTurn);
    vec2 q = position.xy * iShape.xy * 0.6;
    lights(iPos + vec3(q.x * vTurn.x - q.y * vTurn.y, q.x * vTurn.y + q.y * vTurn.x, 0.0));
  }`;
const fragment = `
  ${SOLID}
  ${LIT}
  uniform sampler2D flames, heat, drift;
  varying vec2 vAt;
  varying vec4 vColor, vHeat;
  varying vec4 vCells, vNear;
  varying float vBetween;
  void main() {
    // Finer eddies than there were pixels for.
    vec2 at = vAt + (texture2D(drift, vAt * 1.7 + vColor.a).rg - 0.5) * 0.03;
    vec4 uv = clamp(vNear.zwzw + (at.xyxy - vNear.zwzw) / vNear.xxyy, 0.004, 0.996);
    uv = (uv + vCells) / vec4(${cols}.0, ${rows}.0, ${cols}.0, ${rows}.0);
    vec4 s = mix(texture2D(flames, uv.xy), texture2D(flames, uv.zw), vBetween);
    float a = s.a * vColor.a * clear_(34.0, 26.0 * s.a);
    if (a < 0.004) discard;
    float hot = mix(texture2D(heat, uv.xy).r, texture2D(heat, uv.zw).r, vBetween) * ${HOTTEST} * vHeat.w;
    // Of a colour: as fire goes from red through orange to white, but by how bright a part is, folds and all, or what is
    // dim of a yellow goes olive: at its deepest (cool), itself, its neighbour (next: red's is orange), white. Yellow comes late.
    float tint = max(vHeat.r, max(vHeat.g, vHeat.b)), dark = 1.0;
    vec3 glow;
    if (tint > 0.0) {
      vec3 own = vHeat.rgb / tint;
      float away = 1.0 - own.g, gold = own.r * own.g;
      vec3 cool = own * mix(own, vec3(1.0), 0.5 * own.b) * vec3(1.0, mix(1.0, own.g, own.r), 1.0);
      vec3 next = own + vec3(0.45 * own.g * (1.0 - own.r) * (1.0 - own.b), (0.42 * own.r + 0.85 * own.b * (1.0 - own.r)) * away * away, -0.7 * own.b * own.r * away);
      float level = hot * hot * (0.3 + 0.7 * hot * hot) * (0.18 + 2.65 * s.b * s.b);
      glow = mix(mix(cool, own, smoothstep(0.05, 0.5 + 1.2 * gold, level)), next, smoothstep(0.25 + gold, 1.1 + 1.5 * gold, level));
      glow = mix(glow, vec3(1.0), 0.8 * smoothstep(0.8 + 0.7 * own.r, 2.2 + 1.2 * own.r, level)) * tint * level * (1.35 - 0.35 * own.r);
      // Black smoke, or a bright sky washes it all out. It must not be darkest where it is barely warm: that draws outlines.
      dark = 0.5 - 0.4 * smoothstep(0.35, 0.8, hot);
    } else {
      // Fire: soot in a flame is dark but for its own glow, and darkest deep in the folds.
      glow = fire(hot) * (0.22 + 2.6 * s.b * s.b);
      dark -= 0.9 * smoothstep(0.1, 0.55, hot);
    }
    gl_FragColor = vec4(vColor.rgb * lit(s) * dark * a + glow * (a / max(s.a, 0.004)), a);
  }`;

export const fireMaterial = (THREE, shared) => smokeMaterial(THREE, shared, vertex, fragment);
