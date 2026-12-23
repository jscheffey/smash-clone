// The finishing pass: the scene is drawn in HDR, then bloom, a soft blur on the far distance,
// film tone mapping, grade, vignette and the ripple off an explosion are laid over it.

const quad = `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }`;

// 13-tap downsample: smooth, without flickering on small bright things.
const down = `
  uniform sampler2D map;
  uniform vec2 texel;
  uniform float threshold;
  varying vec2 vUv;
  vec3 at(float x, float y) { return texture2D(map, vUv + texel * vec2(x, y)).rgb; }
  void main() {
    vec3 c = at(0.0, 0.0) * 0.125;
    c += (at(-1.0, 1.0) + at(1.0, 1.0) + at(-1.0, -1.0) + at(1.0, -1.0)) * 0.125;
    c += (at(-2.0, 2.0) + at(2.0, 2.0) + at(-2.0, -2.0) + at(2.0, -2.0)) * 0.03125;
    c += (at(0.0, 2.0) + at(-2.0, 0.0) + at(2.0, 0.0) + at(0.0, -2.0)) * 0.0625;
    if (threshold > 0.0) {
      float bright = max(c.r, max(c.g, c.b));
      float soft = clamp(bright - threshold + 0.4, 0.0, 0.8);
      soft = soft * soft / 1.6;
      c *= max(soft, bright - threshold) / max(bright, 1e-4);
      c = min(c, vec3(12.0));
    }
    gl_FragColor = vec4(c, 1.0);
  }`;

const up = `
  uniform sampler2D map;
  uniform vec2 texel;
  uniform float strength;
  varying vec2 vUv;
  vec3 at(float x, float y) { return texture2D(map, vUv + texel * vec2(x, y)).rgb; }
  void main() {
    vec3 c = at(0.0, 0.0) * 4.0;
    c += (at(-1.0, 0.0) + at(1.0, 0.0) + at(0.0, -1.0) + at(0.0, 1.0)) * 2.0;
    c += at(-1.0, -1.0) + at(1.0, -1.0) + at(-1.0, 1.0) + at(1.0, 1.0);
    gl_FragColor = vec4(c / 16.0 * strength, 1.0);
  }`;

const composite = `
  uniform sampler2D scene, bloom, soft, depth;
  uniform float near, far, focus, dof, exposure, bloomStrength, aberration, time, flash, darken;
  uniform vec4 waves[3]; // centre (uv), radius, strength
  uniform float aspect;
  varying vec2 vUv;
  vec3 aces(vec3 x) {
    return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
  }
  void main() {
    vec2 uv = vUv;
    for (int i = 0; i < 3; i++) {
      vec4 w = waves[i];
      if (w.w <= 0.0) continue;
      vec2 d = (uv - w.xy) * vec2(aspect, 1.0);
      float r = length(d);
      float band = exp(-pow((r - w.z) / 0.035, 2.0));
      uv -= (d / max(r, 1e-4)) * band * w.w * vec2(1.0 / aspect, 1.0);
    }
    vec2 off = (uv - 0.5) * aberration;
    vec3 c = vec3(texture2D(scene, uv + off).r, texture2D(scene, uv).g, texture2D(scene, uv - off).b);
    if (dof > 0.0) {
      float z = texture2D(depth, uv).x * 2.0 - 1.0;
      float dist = 2.0 * near * far / (far + near - z * (far - near));
      float blur = smoothstep(focus + 220.0, focus + 1500.0, dist) * dof;
      c = mix(c, texture2D(soft, uv).rgb, blur);
    }
    c += texture2D(bloom, uv).rgb * bloomStrength;
    c *= exposure;
    c = aces(c);
    // Grade: a little more colour and contrast, cool shadows and warm lights.
    float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
    c = mix(vec3(l), c, 1.1);
    c += vec3(-0.008, 0.0, 0.022) * (1.0 - smoothstep(0.0, 0.5, l));
    c *= mix(vec3(1.0), vec3(1.035, 1.0, 0.955), smoothstep(0.35, 1.0, l));
    c = mix(c, c * c * (3.0 - 2.0 * c), 0.16);
    vec2 v = (vUv - 0.5) * vec2(1.0, 0.9);
    c *= 1.0 - smoothstep(0.28, 0.86, length(v)) * (0.42 + darken);
    c += flash;
    c = mix(1.055 * pow(max(c, 0.0), vec3(1.0 / 2.4)) - 0.055, c * 12.92, step(c, vec3(0.0031308)));
    float grain = fract(sin(dot(vUv * 913.7 + fract(time * 0.017), vec2(12.9898, 78.233))) * 43758.5453);
    c += (grain - 0.5) / 255.0 * 2.5;
    gl_FragColor = vec4(c, 1.0);
  }`;

export class Post {
  constructor(THREE, renderer) {
    this.THREE = THREE;
    this.renderer = renderer;
    this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 2, 0, 0, 2], 2));
    this.quad = new THREE.Mesh(geo);
    this.quad.frustumCulled = false;
    const material = (fragmentShader, uniforms, extra = {}) =>
      new THREE.ShaderMaterial({ vertexShader: quad, fragmentShader, uniforms, depthTest: false, depthWrite: false, ...extra });
    this.down = material(down, { map: { value: null }, texel: { value: new THREE.Vector2() }, threshold: { value: 0 } });
    this.up = material(up, { map: { value: null }, texel: { value: new THREE.Vector2() }, strength: { value: 1 } }, { blending: THREE.AdditiveBlending, transparent: true });
    this.composite = material(composite, {
      scene: { value: null }, bloom: { value: null }, soft: { value: null }, depth: { value: null },
      near: { value: 10 }, far: { value: 20000 }, focus: { value: 900 }, dof: { value: 0.9 },
      exposure: { value: 1.0 }, bloomStrength: { value: 0.34 }, aberration: { value: 0 }, time: { value: 0 },
      flash: { value: 0 }, darken: { value: 0 }, aspect: { value: 16 / 9 },
      waves: { value: [new THREE.Vector4(), new THREE.Vector4(), new THREE.Vector4()] },
    });
    this.samples = 4;
    this.levels = 5;
    this.targets = null;
  }

  setQuality({ samples, levels, dof }) {
    this.samples = samples;
    this.levels = levels;
    this.composite.uniforms.dof.value = dof;
    if (this.width) this.resize(this.width, this.height, true);
  }

  /** Size in device pixels. */
  resize(width, height, force = false) {
    if (!force && width === this.width && height === this.height) return;
    const THREE = this.THREE;
    this.width = width;
    this.height = height;
    this.dispose();
    const options = { type: THREE.HalfFloatType, depthBuffer: false };
    const main = new THREE.WebGLRenderTarget(width, height, { type: THREE.HalfFloatType, samples: this.samples });
    main.depthTexture = new THREE.DepthTexture(width, height);
    const chain = [];
    let w = width;
    let h = height;
    for (let i = 0; i < this.levels; i++) {
      w = Math.max(2, w >> 1);
      h = Math.max(2, h >> 1);
      chain.push(new THREE.WebGLRenderTarget(w, h, options));
    }
    const qw = Math.max(2, width >> 2);
    const qh = Math.max(2, height >> 2);
    const half = new THREE.WebGLRenderTarget(Math.max(2, width >> 1), Math.max(2, height >> 1), options);
    const soft = new THREE.WebGLRenderTarget(qw, qh, options);
    this.targets = { main, chain, half, soft };
    this.composite.uniforms.aspect.value = width / height;
  }

  dispose() {
    if (!this.targets) return;
    const { main, chain, half, soft } = this.targets;
    for (const t of [main, ...chain, half, soft]) t.dispose();
    this.targets = null;
  }

  pass(material, target, clear = true) {
    this.quad.material = material;
    this.renderer.setRenderTarget(target);
    const auto = this.renderer.autoClear;
    this.renderer.autoClear = clear;
    this.renderer.render(this.quad, this.camera);
    this.renderer.autoClear = auto;
  }

  blit(from, to, threshold = 0) {
    this.down.uniforms.map.value = from.texture;
    this.down.uniforms.texel.value.set(1 / from.width, 1 / from.height);
    this.down.uniforms.threshold.value = threshold;
    this.pass(this.down, to);
  }

  render(scene, camera) {
    const { main, chain, half, soft } = this.targets;
    const r = this.renderer;
    r.setRenderTarget(main);
    r.render(scene, camera);
    this.blit(main, chain[0], 1.3);
    for (let i = 1; i < chain.length; i++) this.blit(chain[i - 1], chain[i]);
    for (let i = chain.length - 1; i > 0; i--) {
      this.up.uniforms.map.value = chain[i].texture;
      this.up.uniforms.texel.value.set(1 / chain[i].width, 1 / chain[i].height);
      this.pass(this.up, chain[i - 1], false);
    }
    const u = this.composite.uniforms;
    if (u.dof.value > 0) {
      this.blit(main, half);
      this.blit(half, soft);
    }
    u.scene.value = main.texture;
    u.depth.value = main.depthTexture;
    u.bloom.value = chain[0].texture;
    u.soft.value = soft.texture;
    u.near.value = camera.near;
    u.far.value = camera.far;
    this.pass(this.composite, null);
  }
}
