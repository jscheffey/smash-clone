// Keeping the fighters easy to find on a dark, littered site: an edge of light round each of them,
// stronger as night falls, and the shape of whatever part of them something else hides, in their
// player's colour. Cosmetic only.

const GAP = 18; // wu: only what is hidden by something at least this far in front of them shows through
const DUSK = [1, 0.62, 0.36]; // the edge light at sunset, from the sun behind them,
const NIGHT = [0.62, 0.76, 1]; // and at night, from the floodlights and the city
const POWER = [0.32, 0.64];
const FACING = 0.06; // of their own colour: a little light from where the camera is, so that a face is never lost in shadow
// Their own lamp, as on a film set: the sun is behind them all, and nobody wants to fight in the dark.
const LAMP = { from: [-0.42, 0.6, 0.68], dusk: [1, 0.84, 0.68], night: [0.86, 0.92, 1], power: [2.3, 2.1] };

const between = (a, b, k) => a.map((v, i) => v + (b[i] - v) * k);

/** How bright and what colour that edge is, `night` of the way from sunset (0) to night (1): linear [r, g, b]. */
export function edgeLight(night) {
  const power = POWER[0] + (POWER[1] - POWER[0]) * night;
  return between(DUSK, NIGHT, night).map((v) => v * power);
}

/** The same for the lamp that lights them, and nothing else, from the front. */
export function ownLight(night) {
  const power = LAMP.power[0] + (LAMP.power[1] - LAMP.power[0]) * night;
  return between(LAMP.dusk, LAMP.night, night).map((v) => v * power);
}

/** Give everything lit under `object` that edge and that lamp. `light`, `own`: shared uniforms, { value: Color }. */
export function addEdge(object, light, own) {
  object.traverse((o) => {
    for (const m of [o.material ?? []].flat()) {
      if (!m.isMeshStandardMaterial || m.userData.edge) continue;
      m.userData.edge = true;
      const before = m.onBeforeCompile;
      const key = Object.hasOwn(m, 'customProgramCacheKey') ? m.customProgramCacheKey() : '';
      m.onBeforeCompile = (shader, renderer) => {
        before?.call(m, shader, renderer); // (what it is made of: materials3d.js)
        shader.uniforms.edgeLight = light;
        shader.uniforms.ownLight = own;
        shader.fragmentShader = `uniform vec3 edgeLight, ownLight;\n${shader.fragmentShader}`.replace(
          '#include <lights_fragment_end>',
          `{
            IncidentLight lamp;
            lamp.color = ownLight;
            lamp.direction = normalize((viewMatrix * vec4(${LAMP.from.map((v) => v.toFixed(2)).join(', ')}, 0.0)).xyz);
            lamp.visible = true;
            RE_Direct(lamp, geometryPosition, geometryNormal, geometryViewDir, geometryClearcoatNormal, material, reflectedLight);
          }
          #include <lights_fragment_end>`,
        ).replace(
          '#include <opaque_fragment>',
          `float edge = 1.0 - saturate(dot(normal, normalize(vViewPosition)));
          #ifdef DRESSED
            edge *= dressPit;
          #endif
          outgoingLight += edgeLight * edge * edge * edge * smoothstep(-0.25, 0.75, normal.y + 0.5 * abs(normal.x));
          outgoingLight += diffuseColor.rgb * (1.0 - metalnessFactor) * ${FACING} * (1.0 - edge) * (1.0 - edge);
          #include <opaque_fragment>`,
        );
      };
      m.customProgramCacheKey = () => `${key}+edge`;
      m.needsUpdate = true;
    }
  });
}

/**
 * The part of a skinned `mesh` that is out of sight, drawn over whatever hides it. Goes next to the
 * mesh, which must be drawn after it (`ORDER`), or it would show through itself. Limbs one behind
 * another don't add up: the brightest counts (MaxEquation), and the picture's alpha is left alone.
 */
export const ORDER = 6; // renderOrder of the fighters; the hidden part goes one before
export function hiddenPart(THREE, mesh, color) {
  const material = new THREE.ShaderMaterial({
    uniforms: { color: { value: new THREE.Color(color) }, gap: { value: GAP } },
    depthFunc: THREE.GreaterDepth,
    depthWrite: false,
    blending: THREE.CustomBlending,
    blendEquation: THREE.MaxEquation,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneFactor,
    blendEquationAlpha: THREE.AddEquation,
    blendSrcAlpha: THREE.ZeroFactor,
    blendDstAlpha: THREE.OneFactor,
    vertexShader: `
      #include <common>
      #include <skinning_pars_vertex>
      uniform float gap;
      varying vec3 vN, vV;
      void main() {
        #include <skinbase_vertex>
        #include <beginnormal_vertex>
        #include <skinnormal_vertex>
        #include <begin_vertex>
        #include <skinning_vertex>
        vN = normalMatrix * objectNormal;
        vec4 mv = modelViewMatrix * vec4(transformed, 1.0);
        vV = -mv.xyz;
        gl_Position = projectionMatrix * mv;
        vec4 near = projectionMatrix * (mv + vec4(0.0, 0.0, gap, 0.0));
        gl_Position.z = near.z / near.w * gl_Position.w;
      }`,
    fragmentShader: `
      uniform vec3 color;
      varying vec3 vN, vV;
      void main() {
        float edge = 1.0 - abs(dot(normalize(vN), normalize(vV)));
        gl_FragColor = vec4(color * (0.16 + 0.75 * edge * edge), 1.0);
      }`,
  });
  const hidden = new THREE.SkinnedMesh(mesh.geometry, material);
  hidden.bind(mesh.skeleton, mesh.bindMatrix);
  hidden.scale.copy(mesh.scale);
  hidden.frustumCulled = false;
  hidden.renderOrder = ORDER - 1;
  hidden.userData.hidden = true;
  mesh.parent.add(hidden);
  mesh.parent.traverse((o) => {
    if (o.isMesh && o !== hidden) o.renderOrder = ORDER;
  });
  return hidden;
}
