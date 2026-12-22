import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';

const STAR_VERTEX_SHADER = /* glsl */ `
  attribute float aSize;
  attribute float aPhase;
  attribute float aType;
  attribute float aExcite;
  attribute vec3 aColor;

  uniform float uTime;
  uniform float uPixelRatio;

  varying vec3 vColor;
  varying float vAlpha;
  varying float vType;
  varying float vExcite;
  varying float vTwinkle;

  void main() {
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    float dist = max(1.0, -mvPosition.z);

    // Rich twinkling + flowing wave along ribbon particles
    float wave = sin(uTime * (1.8 + fract(aPhase) * 2.4) + aPhase * 6.28318);
    float twinkle = 0.52 + 0.48 * wave;
    if (aType > 1.5) {
      // Flowing energy wave up the spiral Milky Way ribbons
      float pulse = 0.5 + 0.5 * sin(position.y * 0.9 - uTime * 3.4 + aPhase);
      twinkle = 0.55 + 0.65 * pulse;
    }

    vTwinkle = twinkle;
    vType = aType;
    vExcite = aExcite;

    // Scattered stars blaze into radiant champagne-gold & diamond-white
    vec3 exciteColor = mix(vec3(1.0, 0.78, 0.32), vec3(0.55, 0.92, 1.0), fract(aPhase * 3.7));
    vColor = mix(aColor, exciteColor, clamp(aExcite * 0.85, 0.0, 1.0));

    // Keep dense canopy stars jewel-sharp & richly colored; let diamonds, ribbons & scattered stars shine brighter
    float baseAlpha = aType > 0.5 ? (0.48 + 0.42 * twinkle) : (0.18 + 0.28 * twinkle);
    vAlpha = clamp(baseAlpha + aExcite * 0.52, 0.0, 1.0);

    float sizeBoost = 1.0 + aExcite * 0.65 + (aType > 0.5 && aType < 1.5 ? 0.3 * twinkle : 0.0);
    gl_PointSize = clamp(aSize * sizeBoost * uPixelRatio * (92.0 / dist), 1.0, 46.0);
    gl_Position = projectionMatrix * mvPosition;
  }
`;

const STAR_FRAGMENT_SHADER = /* glsl */ `
  varying vec3 vColor;
  varying float vAlpha;
  varying float vType;
  varying float vExcite;
  varying float vTwinkle;

  void main() {
    vec2 uv = gl_PointCoord - vec2(0.5);
    float d = length(uv);
    if (d > 0.5) discard;

    // Razor-sharp pinpoint star core + delicate subtle aura (prevents additive whiteout)
    float core = exp(-d * d * 52.0);
    float halo = exp(-d * 10.5) * 0.24;
    float intensity = core + halo;

    // Type 1: Procedural 4-point Diamond Star diffraction flares on GPU
    if (vType > 0.5 && vType < 1.5) {
      float spikeX = exp(-abs(uv.y) * 38.0) * exp(-abs(uv.x) * 5.2);
      float spikeY = exp(-abs(uv.x) * 38.0) * exp(-abs(uv.y) * 5.2);
      vec2 ruv = vec2(uv.x + uv.y, uv.x - uv.y) * 0.7071;
      float diag = (exp(-abs(ruv.y) * 48.0) * exp(-abs(ruv.x) * 9.0) +
                    exp(-abs(ruv.x) * 48.0) * exp(-abs(ruv.y) * 9.0)) * 0.34;
      intensity += (spikeX + spikeY + diag) * (0.65 + 0.4 * vTwinkle);
    }

    // Preserve rich celestial hues with a crisp hot white pinpoint center
    vec3 finalColor = mix(vColor, vec3(1.0, 0.98, 0.94), clamp(core * 0.48 + vExcite * 0.2, 0.0, 0.8));
    float alpha = clamp(intensity * vAlpha, 0.0, 1.0);

    gl_FragColor = vec4(finalColor * (0.85 + vExcite * 0.55), alpha);
  }
`;

const POLARIS_VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const POLARIS_FRAGMENT_SHADER = /* glsl */ `
  uniform float uTime;
  uniform float uReveal;
  varying vec2 vUv;

  void main() {
    vec2 uv = (vUv - 0.5) * 2.0;
    float d = length(uv);
    if (d > 1.0) discard;

    float pulse = 0.9 + 0.14 * sin(uTime * 2.7);

    // Multi-layered HDR core + golden/ice celestial corona
    float core = exp(-d * d * 42.0) * 1.9;
    float corona = exp(-d * 4.6) * 0.85;

    // Main horizontal & vertical diffraction spikes
    float rot = sin(uTime * 0.45) * 0.05;
    float c = cos(rot);
    float s = sin(rot);
    vec2 r1 = vec2(uv.x * c - uv.y * s, uv.x * s + uv.y * c);
    float crossMain = exp(-abs(r1.y) * 46.0) * exp(-abs(r1.x) * 2.4) +
                      exp(-abs(r1.x) * 46.0) * exp(-abs(r1.y) * 2.4);

    // Diagonal secondary spikes
    vec2 r2 = vec2(r1.x + r1.y, r1.x - r1.y) * 0.7071;
    float crossDiag = (exp(-abs(r2.y) * 58.0) * exp(-abs(r2.x) * 4.2) +
                       exp(-abs(r2.x) * 58.0) * exp(-abs(r2.y) * 4.2)) * 0.52;

    float glow = (core + corona + (crossMain + crossDiag) * 1.15) * pulse * uReveal;
    vec3 col = mix(vec3(0.55, 0.82, 1.0), vec3(1.0, 0.92, 0.68), smoothstep(0.65, 0.12, d));
    col = mix(col, vec3(1.0), clamp(core * 0.8, 0.0, 1.0));

    gl_FragColor = vec4(col * glow, clamp(glow, 0.0, 1.0));
  }
`;

const NEBULA_VERTEX_SHADER = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.999, 1.0);
  }
`;

const NEBULA_FRAGMENT_SHADER = /* glsl */ `
  uniform float uTime;
  uniform vec2 uMouse;
  varying vec2 vUv;

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
  }

  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(hash(i + vec2(0.0, 0.0)), hash(i + vec2(1.0, 0.0)), u.x),
      mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
      u.y
    );
  }

  float fbm(vec2 p) {
    float v = 0.0;
    float a = 0.52;
    mat2 rot = mat2(0.8, 0.6, -0.6, 0.8);
    for (int i = 0; i < 5; i++) {
      v += a * noise(p);
      p = rot * p * 2.04 + vec2(1.7, 9.2);
      a *= 0.5;
    }
    return v;
  }

  void main() {
    vec2 uv = vUv;
    vec2 p = uv - 0.5 + uMouse * 0.022;

    // True astronaut-view pitch-black cosmic void
    vec3 col = mix(vec3(0.002, 0.004, 0.011), vec3(0.0, 0.0, 0.003), smoothstep(0.0, 0.9, length(p)));

    // Slowly shifting, evolving diagonal Milky Way dust plane
    float angle = -0.44 + sin(uTime * 0.04) * 0.04;
    float ca = cos(angle);
    float sa = sin(angle);
    vec2 gUv = vec2(p.x * ca - p.y * sa, p.x * sa + p.y * ca);

    float bandCore = exp(-pow(gUv.y * 4.5, 2.0));
    float bandWide = exp(-pow(gUv.y * 2.1, 2.0));

    // Continuously flowing, breathing cosmic gas & dust clouds
    float tFlow = uTime * 0.055;
    vec2 q = vec2(
      fbm(gUv * 2.8 + vec2(tFlow, -tFlow * 0.7)),
      fbm(gUv * 2.8 + vec2(5.2, 1.3) + vec2(-tFlow * 0.6, tFlow * 0.5))
    );
    float neb = fbm(gUv * 3.4 + 2.1 * q + vec2(tFlow * 0.4, 0.0));
    float dustLane = smoothstep(0.30, 0.70, fbm(gUv * 5.6 - q * 1.5 - vec2(tFlow * 0.35, 0.0)));

    // Deep, understated, cavernous real-space hues (never washes out the black void)
    vec3 deepPrussian = vec3(0.014, 0.036, 0.082);
    vec3 faintTeal = vec3(0.010, 0.048, 0.068);
    vec3 deepIndigo = vec3(0.032, 0.012, 0.064);
    vec3 faintGoldDust = vec3(0.058, 0.036, 0.016);

    float breathe = 0.78 + 0.22 * sin(uTime * 0.25 + q.x * 4.0);
    vec3 milkyWay = mix(deepPrussian, deepIndigo, smoothstep(0.25, 0.78, q.x));
    milkyWay = mix(milkyWay, faintTeal, smoothstep(0.45, 0.85, neb) * 0.55);
    milkyWay += faintGoldDust * bandCore * smoothstep(0.42, 0.85, neb) * 0.65;

    // Dark interstellar dust lanes carving realistic depth
    float dustMask = 1.0 - bandCore * dustLane * 0.78;
    col += milkyWay * bandWide * (0.28 + 0.85 * neb) * dustMask * breathe;

    gl_FragColor = vec4(col, 1.0);
  }
`;

function createRng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function getTreeBoughRadius(h: number, theta: number, baseRadius: number) {
  const coneTaper = Math.pow(1 - h, 0.92);
  const tiers = 16;
  const tierPos = (h * tiers) % 1;
  const tierFlare = 0.74 + 0.38 * Math.pow(1 - tierPos, 0.72);
  const tierIndex = Math.floor(h * tiers);
  const lobeCount = Math.max(5, Math.round(6 + (1 - h) * 8));
  const lobeWave = 0.86 + 0.18 * Math.cos(theta * lobeCount + tierIndex * 1.18);
  const radius = Math.max(0.08, baseRadius * coneTaper * tierFlare * lobeWave);
  const droopY = -0.34 * (1 - tierPos) * coneTaper * (0.6 + 0.4 * lobeWave);
  return { radius, droopY };
}

export class GpuStarTreeExperience {
  private container: HTMLElement;
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private composer: EffectComposer;
  private bloomPass: UnrealBloomPass;

  // Main Tree Group (rotates smoothly)
  private treeGroup: THREE.Group;
  private treePoints!: THREE.Points;
  private treeMaterial!: THREE.ShaderMaterial;

  // Typed-array physics state for zero-GC 60-120fps scatter simulation
  private starCount = 0;
  private basePos!: Float32Array;
  private curPos!: Float32Array;
  private vel!: Float32Array;
  private excite!: Float32Array;
  private revealDelay!: Float32Array;
  private posAttr!: THREE.BufferAttribute;
  private exciteAttr!: THREE.BufferAttribute;

  // Secondary GPU layers
  private bgPoints!: THREE.Points;
  private bgMaterial!: THREE.ShaderMaterial;
  private galaxyPoints!: THREE.Points;
  private galaxyMaterial!: THREE.ShaderMaterial;
  private nebulaMaterial!: THREE.ShaderMaterial;
  private polarisMesh!: THREE.Mesh;
  private polarisMaterial!: THREE.ShaderMaterial;

  // GPU Dynamic 3D Shooting Stars (Meteors)
  private meteors: {
    line: THREE.Line;
    pos: Float32Array;
    mat: THREE.LineBasicMaterial;
    origin: THREE.Vector3;
    dir: THREE.Vector3;
    speed: number;
    length: number;
    life: number;
    maxLife: number;
    cooldown: number;
  }[] = [];

  // GPU Lingering Mouse/Touch Stardust Trail (large pool so you can draw full hearts/shapes!)
  private trailCount = 2400;
  private trailPos!: Float32Array;
  private trailVel!: Float32Array;
  private trailLife!: Float32Array;
  private trailMaxLife!: Float32Array;
  private trailSize!: Float32Array;
  private trailBaseSize!: Float32Array;
  private trailExcite!: Float32Array;
  private trailCursor = 0;
  private trailPosAttr!: THREE.BufferAttribute;
  private trailSizeAttr!: THREE.BufferAttribute;
  private trailExciteAttr!: THREE.BufferAttribute;
  private trailMaterial!: THREE.ShaderMaterial;

  // Mobile pinch-to-zoom & pen-hold drawing state
  private activePointers = new Map<number, { x: number; y: number }>();
  private lastPinchDist = 0;
  private isDrawing = false;

  // Interaction & animation state
  private rafId = 0;
  private lastTime = 0;
  private elapsed = 0;
  private buildProgress = 0;
  private targetZoom = 18.5;
  private currentZoom = 18.5;
  private raycaster = new THREE.Raycaster();
  private mouseNdc = new THREE.Vector2(0, 0);
  private mouseActive = false;
  private hitPlane = new THREE.Plane(new THREE.Vector3(0, 0, 1), 0);
  private mouseWorld = new THREE.Vector3();
  private prevMouseWorld = new THREE.Vector3();
  private mouseWorldVel = new THREE.Vector3();
  private hasPrevMouseWorld = false;
  private localMouse = new THREE.Vector3();
  private localMouseVel = new THREE.Vector3();
  private invTreeMatrix = new THREE.Matrix4();
  private invTreeRot = new THREE.Matrix3();

  private boundResize: () => void;
  private boundPointerMove: (e: PointerEvent) => void;
  private boundPointerLeave: () => void;
  private boundPointerDown: (e: PointerEvent) => void;
  private boundPointerUp: (e: PointerEvent) => void;
  private boundWheel: (e: WheelEvent) => void;
  private boundTouchMove: (e: TouchEvent) => void;

  constructor(container: HTMLElement) {
    this.container = container;

    const width = window.innerWidth;
    const height = window.innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    // 1. Hardware-Accelerated WebGL Renderer
    this.renderer = new THREE.WebGLRenderer({
      antialias: false,
      powerPreference: 'high-performance',
      alpha: false,
    });
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(width, height);
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.95;
    this.container.appendChild(this.renderer.domElement);

    // 2. Scene & Camera (auto-framed for both desktop & portrait mobile screens)
    this.scene = new THREE.Scene();
    const aspect = width / Math.max(1, height);
    this.targetZoom = aspect < 0.85 ? 25.5 : aspect < 1.15 ? 21.5 : 18.5;
    this.currentZoom = this.targetZoom;
    this.camera = new THREE.PerspectiveCamera(46, aspect, 0.1, 160);
    this.camera.position.set(0, 0.8, this.currentZoom);

    // 3. Cinema HDR UnrealBloom Pipeline + ACES Tone Mapping OutputPass
    this.composer = new EffectComposer(this.renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloomPass = new UnrealBloomPass(new THREE.Vector2(width, height), 0.48, 0.45, 0.52);
    this.composer.addPass(this.bloomPass);
    this.composer.addPass(new OutputPass());

    this.treeGroup = new THREE.Group();
    this.scene.add(this.treeGroup);

    // 4. Build all GPU Layers
    this.buildNebulaBackdrop();
    this.buildBackgroundStarfield(dpr);
    this.buildMeteors();
    this.buildStarChristmasTree(dpr);
    this.buildGalaxyPedestal(dpr);
    this.buildPolarisCrown();
    this.buildMouseTrail(dpr);

    // 5. Event Listeners (Desktop + Mobile Touch & Pinch-to-Zoom)
    this.boundResize = this.onResize.bind(this);
    this.boundPointerMove = this.onPointerMove.bind(this);
    this.boundPointerLeave = this.onPointerLeave.bind(this);
    this.boundPointerDown = this.onPointerDown.bind(this);
    this.boundPointerUp = this.onPointerUp.bind(this);
    this.boundWheel = this.onWheel.bind(this);
    this.boundTouchMove = (e: TouchEvent) => {
      if (e.cancelable) e.preventDefault();
    };

    window.addEventListener('resize', this.boundResize);
    window.addEventListener('pointermove', this.boundPointerMove);
    window.addEventListener('pointerleave', this.boundPointerLeave);
    window.addEventListener('pointerdown', this.boundPointerDown);
    window.addEventListener('pointerup', this.boundPointerUp);
    window.addEventListener('pointercancel', this.boundPointerUp);
    this.renderer.domElement.addEventListener('wheel', this.boundWheel, { passive: false });
    this.renderer.domElement.addEventListener('touchmove', this.boundTouchMove, { passive: false });

    this.lastTime = performance.now();
    this.rafId = window.requestAnimationFrame(this.animate);
  }

  private buildNebulaBackdrop() {
    this.nebulaMaterial = new THREE.ShaderMaterial({
      vertexShader: NEBULA_VERTEX_SHADER,
      fragmentShader: NEBULA_FRAGMENT_SHADER,
      uniforms: {
        uTime: { value: 0 },
        uMouse: { value: new THREE.Vector2(0, 0) },
      },
      depthWrite: false,
      depthTest: false,
    });
    const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.nebulaMaterial);
    quad.frustumCulled = false;
    quad.renderOrder = -100;
    this.scene.add(quad);
  }

  private buildBackgroundStarfield(dpr: number) {
    const rand = createRng(999111);
    const domeCount = 6500;
    const milkyWayCount = 3500;
    const count = domeCount + milkyWayCount;
    const pos = new Float32Array(count * 3);
    const col = new Float32Array(count * 3);
    const size = new Float32Array(count);
    const phase = new Float32Array(count);
    const type = new Float32Array(count);
    const excite = new Float32Array(count);

    // Realistic astronomical star color temperatures (O/B/A/F/G/K/M)
    const palette = [
      new THREE.Color('#ffffff'), // A-type pure white
      new THREE.Color('#bae6fd'), // B-type ice blue
      new THREE.Color('#93c5fd'), // O-type deep sapphire
      new THREE.Color('#fef3c7'), // F/G-type warm white
      new THREE.Color('#fde68a'), // G-type pale gold
      new THREE.Color('#fdba74'), // K-type warm amber
      new THREE.Color('#ddd6fe'), // soft violet nebula star
    ];

    // 1. 6,500 Deep Spherical Cosmos Stars
    for (let i = 0; i < domeCount; i++) {
      const r = 26 + rand() * 72;
      const theta = rand() * Math.PI * 2;
      const phi = Math.acos(2 * rand() - 1);
      pos[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      pos[i * 3 + 1] = r * Math.cos(phi);
      pos[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);

      const c = palette[Math.floor(rand() * palette.length)];
      const mag = 0.45 + 0.55 * rand();
      col[i * 3] = c.r * mag;
      col[i * 3 + 1] = c.g * mag;
      col[i * 3 + 2] = c.b * mag;

      const isBright = rand() < 0.032;
      size[i] = isBright ? 1.85 + rand() * 1.25 : 0.36 + Math.pow(rand(), 1.9) * 1.35;
      phase[i] = rand() * 10;
      type[i] = isBright ? 1 : 2;
      excite[i] = isBright ? 0.3 : 0.12;
    }

    // 2. 3,500 Tilted Diagonal Milky Way Star Band Stars
    const tilt = -0.46;
    const ct = Math.cos(tilt);
    const st = Math.sin(tilt);
    for (let j = 0; j < milkyWayCount; j++) {
      const i = domeCount + j;
      const r = 34 + rand() * 44;
      const lon = (rand() - 0.5) * Math.PI * 2;
      // Gaussian-like concentration along the galactic equator
      const lat = (rand() + rand() + rand() - 1.5) * 0.26;
      const bx = r * Math.cos(lat) * Math.cos(lon);
      const by = r * Math.sin(lat);
      const bz = r * Math.cos(lat) * Math.sin(lon);

      pos[i * 3] = bx * ct - by * st;
      pos[i * 3 + 1] = bx * st + by * ct;
      pos[i * 3 + 2] = bz;

      const c = palette[Math.floor(rand() * palette.length)];
      const mag = 0.65 + 0.35 * rand();
      col[i * 3] = c.r * mag;
      col[i * 3 + 1] = c.g * mag;
      col[i * 3 + 2] = c.b * mag;

      const isBright = rand() < 0.022;
      size[i] = isBright ? 1.7 + rand() * 1.1 : 0.32 + Math.pow(rand(), 1.7) * 1.15;
      phase[i] = rand() * 10;
      type[i] = isBright ? 1 : 2;
      excite[i] = 0.14;
    }

    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geom.setAttribute('aColor', new THREE.BufferAttribute(col, 3));
    geom.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
    geom.setAttribute('aPhase', new THREE.BufferAttribute(phase, 1));
    geom.setAttribute('aType', new THREE.BufferAttribute(type, 1));
    geom.setAttribute('aExcite', new THREE.BufferAttribute(excite, 1));

    this.bgMaterial = new THREE.ShaderMaterial({
      vertexShader: STAR_VERTEX_SHADER,
      fragmentShader: STAR_FRAGMENT_SHADER,
      uniforms: {
        uTime: { value: 0 },
        uPixelRatio: { value: dpr },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    this.bgPoints = new THREE.Points(geom, this.bgMaterial);
    this.scene.add(this.bgPoints);
  }

  private buildMeteors() {
    for (let i = 0; i < 4; i++) {
      const pos = new Float32Array(6);
      const geom = new THREE.BufferGeometry();
      geom.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      const mat = new THREE.LineBasicMaterial({
        color: i % 2 === 0 ? 0xe0f2fe : 0xfef3c7,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      });
      const line = new THREE.Line(geom, mat);
      line.frustumCulled = false;
      this.scene.add(line);
      this.meteors.push({
        line,
        pos,
        mat,
        origin: new THREE.Vector3(),
        dir: new THREE.Vector3(1, -0.5, 0),
        speed: 38,
        length: 4.5,
        life: 0,
        maxLife: 0.9,
        cooldown: 0.8 + i * 1.9,
      });
    }
  }

  private updateMeteors(dt: number) {
    for (let i = 0; i < this.meteors.length; i++) {
      const m = this.meteors[i];
      if (m.cooldown > 0) {
        m.cooldown -= dt;
        m.mat.opacity = 0;
        if (m.cooldown <= 0) {
          // Spawn a new 3D shooting star in deep space behind the tree
          const side = Math.random() < 0.5 ? -1 : 1;
          m.origin.set(
            side * (10 + Math.random() * 18),
            4 + Math.random() * 14,
            -18 - Math.random() * 24
          );
          m.dir
            .set(-side * (0.75 + Math.random() * 0.45), -0.35 - Math.random() * 0.45, (Math.random() - 0.5) * 0.25)
            .normalize();
          m.speed = 32 + Math.random() * 26;
          m.length = 3.2 + Math.random() * 4.2;
          m.life = 0;
          m.maxLife = 0.65 + Math.random() * 0.65;
        }
        continue;
      }

      m.life += dt;
      if (m.life >= m.maxLife) {
        m.mat.opacity = 0;
        m.cooldown = 1.6 + Math.random() * 4.2;
        continue;
      }

      const t = m.life / m.maxLife;
      const dist = m.life * m.speed;
      const hx = m.origin.x + m.dir.x * dist;
      const hy = m.origin.y + m.dir.y * dist;
      const hz = m.origin.z + m.dir.z * dist;

      m.pos[0] = hx;
      m.pos[1] = hy;
      m.pos[2] = hz;
      m.pos[3] = hx - m.dir.x * m.length;
      m.pos[4] = hy - m.dir.y * m.length;
      m.pos[5] = hz - m.dir.z * m.length;
      (m.line.geometry.attributes.position as THREE.BufferAttribute).needsUpdate = true;

      m.mat.opacity = Math.sin(t * Math.PI) * 0.85;
    }
  }

  private buildStarChristmasTree(dpr: number) {
    const rand = createRng(20261225);

    const canopyCount = 18500;
    const ribbonCount = 2400;
    const trunkCount = 900;
    this.starCount = canopyCount + ribbonCount + trunkCount;

    this.basePos = new Float32Array(this.starCount * 3);
    this.curPos = new Float32Array(this.starCount * 3);
    this.vel = new Float32Array(this.starCount * 3);
    this.excite = new Float32Array(this.starCount);
    this.revealDelay = new Float32Array(this.starCount);

    const colors = new Float32Array(this.starCount * 3);
    const sizes = new Float32Array(this.starCount);
    const phases = new Float32Array(this.starCount);
    const types = new Float32Array(this.starCount);

    const treeBottomY = -5.4;
    const treeTopY = 5.6;
    const treeHeight = treeTopY - treeBottomY;
    const baseRadius = 4.35;
    const goldenAngle = Math.PI * (3 - Math.sqrt(5));

    // Rich celestial color palette (Nebula emerald-cyan rim + ice sapphire + champagne gold core + diamond white)
    const cWhite = new THREE.Color('#ffffff');
    const cIce = new THREE.Color('#7dd3fc');
    const cAqua = new THREE.Color('#2dd4bf');
    const cEmerald = new THREE.Color('#34d399');
    const cGold = new THREE.Color('#fde68a');
    const cAmber = new THREE.Color('#f59e0b');
    const cViolet = new THREE.Color('#c4b5fd');
    const cRose = new THREE.Color('#fda4af');
    const tmp = new THREE.Color();

    let idx = 0;

    // 1. 18,500 Canopy Stars
    for (let i = 0; i < canopyCount; i++) {
      const u = rand();
      const h = 1 - Math.sqrt(u);
      const theta = i * goldenAngle + (rand() - 0.5) * 0.45;
      const { radius: maxR, droopY } = getTreeBoughRadius(h, theta, baseRadius);

      const radialRatio = 0.15 + 0.88 * Math.pow(rand(), 0.52);
      const r = maxR * radialRatio;
      const x = Math.cos(theta) * r;
      const y = treeBottomY + h * treeHeight + droopY * radialRatio + (rand() - 0.5) * 0.16;
      const z = Math.sin(theta) * r;

      this.basePos[idx * 3] = x;
      this.basePos[idx * 3 + 1] = y;
      this.basePos[idx * 3 + 2] = z;

      // Start scattered in space for cosmic assembly entrance
      const birthR = 6.5 + rand() * 8.5;
      const birthA = theta + 2.2;
      this.curPos[idx * 3] = Math.cos(birthA) * birthR;
      this.curPos[idx * 3 + 1] = y + (rand() - 0.5) * 4;
      this.curPos[idx * 3 + 2] = Math.sin(birthA) * birthR;

      // Sculpted volumetric color grading
      const isDiamond = radialRatio > 0.84 && rand() < 0.013;
      if (isDiamond) {
        tmp.copy(rand() < 0.5 ? cWhite : rand() < 0.78 ? cGold : cIce);
      } else if (radialRatio > 0.86) {
        // Frosted starlight outer rim
        const pick = rand();
        if (pick < 0.42) tmp.copy(cWhite).lerp(cIce, 0.35);
        else if (pick < 0.74) tmp.copy(cIce).lerp(cAqua, rand() * 0.65);
        else if (pick < 0.9) tmp.copy(cEmerald).lerp(cAqua, 0.5);
        else tmp.copy(cViolet);
      } else if (radialRatio > 0.52) {
        // Mid-canopy emerald-sapphire nebula glow
        const pick = rand();
        if (pick < 0.45) tmp.copy(cAqua).lerp(cEmerald, rand());
        else if (pick < 0.75) tmp.copy(cIce).lerp(cViolet, rand() * 0.45);
        else if (pick < 0.92) tmp.copy(cGold).lerp(cWhite, 0.3);
        else tmp.copy(cRose);
      } else {
        // Warm luminous golden core
        tmp.copy(cGold).lerp(cAmber, rand() * 0.65);
      }

      colors[idx * 3] = tmp.r;
      colors[idx * 3 + 1] = tmp.g;
      colors[idx * 3 + 2] = tmp.b;

      sizes[idx] = isDiamond ? 1.85 + rand() * 1.15 : 0.28 + Math.pow(rand(), 1.9) * 0.78;
      phases[idx] = rand() * 10;
      types[idx] = isDiamond ? 1 : 0;
      this.revealDelay[idx] = h * 0.65 + rand() * 0.15;
      idx++;
    }

    // 2. 2,400 Dual-Helix Milky Way Spiral Ribbons
    const strands = 2;
    const perStrand = ribbonCount / strands;
    for (let s = 0; s < strands; s++) {
      const offset = s * Math.PI;
      for (let i = 0; i < perStrand; i++) {
        const t = i / (perStrand - 1);
        const h = 0.01 + Math.pow(t, 0.9) * 0.975;
        const theta = offset + t * Math.PI * 2 * 5.5;
        const { radius: maxR, droopY } = getTreeBoughRadius(h, theta, baseRadius);
        const r = maxR * 1.04 + (rand() - 0.5) * 0.18;
        const x = Math.cos(theta) * r;
        const y = treeBottomY + h * treeHeight + droopY + (rand() - 0.5) * 0.12;
        const z = Math.sin(theta) * r;

        this.basePos[idx * 3] = x;
        this.basePos[idx * 3 + 1] = y;
        this.basePos[idx * 3 + 2] = z;

        const birthR = 11 + rand() * 10;
        this.curPos[idx * 3] = Math.cos(theta + 3.0) * birthR;
        this.curPos[idx * 3 + 1] = y - 2;
        this.curPos[idx * 3 + 2] = Math.sin(theta + 3.0) * birthR;

        const isPearl = i % 26 === 0;
        if (s === 0) {
          tmp.copy(cGold).lerp(cWhite, isPearl ? 0.65 : rand() * 0.4);
        } else {
          tmp.copy(cIce).lerp(cWhite, isPearl ? 0.7 : rand() * 0.45);
        }

        colors[idx * 3] = tmp.r;
        colors[idx * 3 + 1] = tmp.g;
        colors[idx * 3 + 2] = tmp.b;

        sizes[idx] = isPearl ? 1.75 + rand() * 0.8 : 0.45 + rand() * 0.55;
        phases[idx] = t * 12;
        types[idx] = isPearl ? 1 : 2;
        this.revealDelay[idx] = h * 0.7;
        idx++;
      }
    }

    // 3. 900 Warm Golden Trunk Stardust Particles
    for (let i = 0; i < trunkCount; i++) {
      const t = rand();
      const y = treeBottomY - 1.45 + t * 1.85;
      const r = 0.44 * (1 - t * 0.25) * Math.sqrt(rand());
      const a = rand() * Math.PI * 2;
      const x = Math.cos(a) * r;
      const z = Math.sin(a) * r;

      this.basePos[idx * 3] = x;
      this.basePos[idx * 3 + 1] = y;
      this.basePos[idx * 3 + 2] = z;

      this.curPos[idx * 3] = x * 4;
      this.curPos[idx * 3 + 1] = y - 4;
      this.curPos[idx * 3 + 2] = z * 4;

      tmp.copy(cAmber).lerp(cGold, rand() * 0.65);
      colors[idx * 3] = tmp.r;
      colors[idx * 3 + 1] = tmp.g;
      colors[idx * 3 + 2] = tmp.b;

      sizes[idx] = 0.32 + rand() * 0.55;
      phases[idx] = rand() * 10;
      types[idx] = 0;
      this.revealDelay[idx] = rand() * 0.12;
      idx++;
    }

    const geom = new THREE.BufferGeometry();
    this.posAttr = new THREE.BufferAttribute(this.curPos, 3);
    this.posAttr.setUsage(THREE.DynamicDrawUsage);
    this.exciteAttr = new THREE.BufferAttribute(this.excite, 1);
    this.exciteAttr.setUsage(THREE.DynamicDrawUsage);

    geom.setAttribute('position', this.posAttr);
    geom.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
    geom.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
    geom.setAttribute('aPhase', new THREE.BufferAttribute(phases, 1));
    geom.setAttribute('aType', new THREE.BufferAttribute(types, 1));
    geom.setAttribute('aExcite', this.exciteAttr);

    this.treeMaterial = new THREE.ShaderMaterial({
      vertexShader: STAR_VERTEX_SHADER,
      fragmentShader: STAR_FRAGMENT_SHADER,
      uniforms: {
        uTime: { value: 0 },
        uPixelRatio: { value: dpr },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    this.treePoints = new THREE.Points(geom, this.treeMaterial);
    this.treeGroup.add(this.treePoints);
  }

  private buildGalaxyPedestal(dpr: number) {
    const rand = createRng(778899);
    const count = 4000;
    const pos = new Float32Array(count * 3);
    const col = new Float32Array(count * 3);
    const size = new Float32Array(count);
    const phase = new Float32Array(count);
    const type = new Float32Array(count);
    const excite = new Float32Array(count);

    const cCenter = new THREE.Color('#fde68a');
    const cMid = new THREE.Color('#38bdf8');
    const cOuter = new THREE.Color('#818cf8');
    const tmp = new THREE.Color();

    for (let i = 0; i < count; i++) {
      const radial = Math.pow(rand(), 0.72);
      const r = 0.35 + radial * 7.8;
      const arm = (i % 3) * ((Math.PI * 2) / 3);
      const swirl = radial * 4.4 + arm + (rand() - 0.5) * (0.45 + radial * 0.9);

      pos[i * 3] = Math.cos(swirl) * r;
      pos[i * 3 + 1] = -6.85 + (rand() - 0.5) * 0.14 * (1 - radial);
      pos[i * 3 + 2] = Math.sin(swirl) * r;

      if (radial < 0.35) tmp.copy(cCenter).lerp(cMid, radial / 0.35);
      else tmp.copy(cMid).lerp(cOuter, (radial - 0.35) / 0.65);

      const fade = 0.25 + 0.75 * (1 - radial);
      col[i * 3] = tmp.r * fade;
      col[i * 3 + 1] = tmp.g * fade;
      col[i * 3 + 2] = tmp.b * fade;

      size[i] = (0.22 + rand() * 0.58) * (1.15 - radial * 0.45);
      phase[i] = rand() * 10;
      type[i] = rand() < 0.015 ? 1 : 0;
      excite[i] = 0;
    }

    const geom = new THREE.BufferGeometry();
    geom.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geom.setAttribute('aColor', new THREE.BufferAttribute(col, 3));
    geom.setAttribute('aSize', new THREE.BufferAttribute(size, 1));
    geom.setAttribute('aPhase', new THREE.BufferAttribute(phase, 1));
    geom.setAttribute('aType', new THREE.BufferAttribute(type, 1));
    geom.setAttribute('aExcite', new THREE.BufferAttribute(excite, 1));

    this.galaxyMaterial = new THREE.ShaderMaterial({
      vertexShader: STAR_VERTEX_SHADER,
      fragmentShader: STAR_FRAGMENT_SHADER,
      uniforms: {
        uTime: { value: 0 },
        uPixelRatio: { value: dpr },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    this.galaxyPoints = new THREE.Points(geom, this.galaxyMaterial);
    this.scene.add(this.galaxyPoints);
  }

  private buildPolarisCrown() {
    this.polarisMaterial = new THREE.ShaderMaterial({
      vertexShader: POLARIS_VERTEX_SHADER,
      fragmentShader: POLARIS_FRAGMENT_SHADER,
      uniforms: {
        uTime: { value: 0 },
        uReveal: { value: 0 },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    this.polarisMesh = new THREE.Mesh(new THREE.PlaneGeometry(3.8, 3.8), this.polarisMaterial);
    this.polarisMesh.position.set(0, 6.15, 0);
    this.treeGroup.add(this.polarisMesh);
  }

  private buildMouseTrail(dpr: number) {
    this.trailPos = new Float32Array(this.trailCount * 3);
    this.trailVel = new Float32Array(this.trailCount * 3);
    this.trailLife = new Float32Array(this.trailCount);
    this.trailMaxLife = new Float32Array(this.trailCount);
    this.trailSize = new Float32Array(this.trailCount);
    this.trailBaseSize = new Float32Array(this.trailCount);
    this.trailExcite = new Float32Array(this.trailCount);

    const col = new Float32Array(this.trailCount * 3);
    const phase = new Float32Array(this.trailCount);
    const type = new Float32Array(this.trailCount);
    const cGold = new THREE.Color('#fde68a');
    const cIce = new THREE.Color('#7dd3fc');
    const tmp = new THREE.Color();

    for (let i = 0; i < this.trailCount; i++) {
      this.trailPos[i * 3] = 9999;
      this.trailPos[i * 3 + 1] = 9999;
      this.trailPos[i * 3 + 2] = 9999;
      this.trailLife[i] = 10;
      this.trailMaxLife[i] = 1;
      tmp.copy(i % 2 === 0 ? cGold : cIce);
      col[i * 3] = tmp.r;
      col[i * 3 + 1] = tmp.g;
      col[i * 3 + 2] = tmp.b;
      phase[i] = Math.random() * 10;
      type[i] = i % 9 === 0 ? 1 : 0;
    }

    const geom = new THREE.BufferGeometry();
    this.trailPosAttr = new THREE.BufferAttribute(this.trailPos, 3);
    this.trailPosAttr.setUsage(THREE.DynamicDrawUsage);
    this.trailSizeAttr = new THREE.BufferAttribute(this.trailSize, 1);
    this.trailSizeAttr.setUsage(THREE.DynamicDrawUsage);
    this.trailExciteAttr = new THREE.BufferAttribute(this.trailExcite, 1);
    this.trailExciteAttr.setUsage(THREE.DynamicDrawUsage);

    geom.setAttribute('position', this.trailPosAttr);
    geom.setAttribute('aColor', new THREE.BufferAttribute(col, 3));
    geom.setAttribute('aSize', this.trailSizeAttr);
    geom.setAttribute('aPhase', new THREE.BufferAttribute(phase, 1));
    geom.setAttribute('aType', new THREE.BufferAttribute(type, 1));
    geom.setAttribute('aExcite', this.trailExciteAttr);

    this.trailMaterial = new THREE.ShaderMaterial({
      vertexShader: STAR_VERTEX_SHADER,
      fragmentShader: STAR_FRAGMENT_SHADER,
      uniforms: {
        uTime: { value: 0 },
        uPixelRatio: { value: dpr },
      },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    const trailPoints = new THREE.Points(geom, this.trailMaterial);
    trailPoints.frustumCulled = false;
    this.scene.add(trailPoints);
  }

  private emitTrail(origin: THREE.Vector3, velocity: THREE.Vector3, count: number, spread = 0.22) {
    for (let k = 0; k < count; k++) {
      const i = this.trailCursor;
      this.trailCursor = (this.trailCursor + 1) % this.trailCount;

      this.trailPos[i * 3] = origin.x + (Math.random() - 0.5) * spread;
      this.trailPos[i * 3 + 1] = origin.y + (Math.random() - 0.5) * spread;
      this.trailPos[i * 3 + 2] = origin.z + (Math.random() - 0.5) * spread;

      // Near-zero drift so drawn shapes (like a heart) stay crisp and suspended in space
      this.trailVel[i * 3] = velocity.x * 0.012 + (Math.random() - 0.5) * 0.08;
      this.trailVel[i * 3 + 1] = velocity.y * 0.012 + (Math.random() - 0.5) * 0.08 + 0.02;
      this.trailVel[i * 3 + 2] = velocity.z * 0.012 + (Math.random() - 0.5) * 0.08;

      this.trailLife[i] = 0;
      this.trailMaxLife[i] = 5.5 + Math.random() * 1.8;
      const baseSz = 0.52 + Math.random() * 0.82;
      this.trailBaseSize[i] = baseSz;
      this.trailSize[i] = baseSz;
      this.trailExcite[i] = 0.88;
    }
  }

  private updateMouseWorldFromNdc() {
    this.raycaster.setFromCamera(this.mouseNdc, this.camera);
    // Keep interaction plane facing the camera through the tree's center
    const camDir = new THREE.Vector3();
    this.camera.getWorldDirection(camDir);
    this.hitPlane.setFromNormalAndCoplanarPoint(camDir.negate(), new THREE.Vector3(0, 0, 0));
    this.raycaster.ray.intersectPlane(this.hitPlane, this.mouseWorld);
  }

  private onPointerMove(e: PointerEvent) {
    if (this.activePointers.has(e.pointerId)) {
      this.activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    }

    // Two-finger pinch-to-zoom on mobile touchscreens
    if (this.activePointers.size === 2) {
      const pts = Array.from(this.activePointers.values());
      const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      if (this.lastPinchDist > 0) {
        const delta = (this.lastPinchDist - dist) * 0.045;
        this.targetZoom = Math.max(11.5, Math.min(32, this.targetZoom + delta));
      }
      this.lastPinchDist = dist;
      this.mouseActive = false;
      this.hasPrevMouseWorld = false;
      return;
    }

    this.mouseNdc.x = (e.clientX / Math.max(1, window.innerWidth)) * 2 - 1;
    this.mouseNdc.y = -(e.clientY / Math.max(1, window.innerHeight)) * 2 + 1;
    this.mouseActive = true;

    this.updateMouseWorldFromNdc();

    if (this.hasPrevMouseWorld) {
      this.mouseWorldVel.subVectors(this.mouseWorld, this.prevMouseWorld).multiplyScalar(22);
      if (this.mouseWorldVel.lengthSq() > 900) {
        this.mouseWorldVel.setLength(30);
      }
      if (this.isDrawing) {
        this.emitTrail(this.mouseWorld, this.mouseWorldVel, 5, 0.16);
      }
    }
    this.prevMouseWorld.copy(this.mouseWorld);
    this.hasPrevMouseWorld = true;
  }

  private onPointerLeave() {
    this.mouseActive = false;
    this.isDrawing = false;
    this.hasPrevMouseWorld = false;
    this.mouseWorldVel.set(0, 0, 0);
  }

  private onPointerDown(e: PointerEvent) {
    this.activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (this.activePointers.size === 2) {
      const pts = Array.from(this.activePointers.values());
      this.lastPinchDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      this.isDrawing = false;
      return;
    }

    this.mouseNdc.x = (e.clientX / Math.max(1, window.innerWidth)) * 2 - 1;
    this.mouseNdc.y = -(e.clientY / Math.max(1, window.innerHeight)) * 2 + 1;
    this.mouseActive = true;
    this.isDrawing = true;
    this.updateMouseWorldFromNdc();
    this.prevMouseWorld.copy(this.mouseWorld);
    this.hasPrevMouseWorld = true;

    // Supernova burst on tree + clean starting sparkle for drawing
    this.triggerScatterBurst(this.mouseWorld, 5.8, 17.5);
    this.emitTrail(this.mouseWorld, new THREE.Vector3(0, 0, 0), 6, 0.16);
  }

  private onPointerUp(e: PointerEvent) {
    this.activePointers.delete(e.pointerId);
    if (this.activePointers.size < 2) {
      this.lastPinchDist = 0;
    }
    if (this.activePointers.size === 0) {
      this.isDrawing = false;
      if (e.pointerType === 'touch') {
        this.mouseActive = false;
        this.hasPrevMouseWorld = false;
        this.mouseWorldVel.set(0, 0, 0);
      }
    }
  }

  private onWheel(e: WheelEvent) {
    e.preventDefault();
    this.targetZoom = Math.max(11.5, Math.min(32, this.targetZoom + e.deltaY * 0.01));
  }

  private onResize() {
    const width = window.innerWidth;
    const height = window.innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.renderer.setPixelRatio(dpr);
    this.renderer.setSize(width, height);
    this.composer.setSize(width, height);
    this.bloomPass.setSize(width, height);

    this.treeMaterial.uniforms.uPixelRatio.value = dpr;
    this.bgMaterial.uniforms.uPixelRatio.value = dpr;
    this.galaxyMaterial.uniforms.uPixelRatio.value = dpr;
    this.trailMaterial.uniforms.uPixelRatio.value = dpr;
  }

  /**
   * Blasts stars outward in 3D space around a world-space point (click supernova)
   */
  private triggerScatterBurst(worldPoint: THREE.Vector3, radius: number, strength: number) {
    this.treeGroup.updateMatrixWorld();
    this.invTreeMatrix.copy(this.treeGroup.matrixWorld).invert();
    this.localMouse.copy(worldPoint).applyMatrix4(this.invTreeMatrix);

    const lx = this.localMouse.x;
    const ly = this.localMouse.y;
    const lz = this.localMouse.z;
    const rSq = radius * radius;

    for (let i = 0; i < this.starCount; i++) {
      const i3 = i * 3;
      const dx = this.curPos[i3] - lx;
      const dy = this.curPos[i3 + 1] - ly;
      const dz = this.curPos[i3 + 2] - lz;
      const dSq = dx * dx + dy * dy + dz * dz;
      if (dSq < rSq && dSq > 0.0001) {
        const d = Math.sqrt(dSq);
        const falloff = 1 - d / radius;
        const impulse = falloff * falloff * strength;
        const invD = 1 / d;
        const nx = dx * invD;
        const ny = dy * invD;
        const nz = dz * invD;

        // Explosive radial blast + organic per-star turbulence so it disperses like a wispy galaxy, not a uniform bubble
        const turb = 0.45 + ((i * 2654435761) >>> 0) / 4294967296 * 1.35;
        const swirlSign = (i & 1) === 0 ? 1 : -1;
        this.vel[i3] += (nx * turb - nz * 0.65 * swirlSign) * impulse;
        this.vel[i3 + 1] += (ny * turb + (turb - 0.9) * 0.45) * impulse;
        this.vel[i3 + 2] += (nz * turb + nx * 0.65 * swirlSign) * impulse;
        this.excite[i] = Math.min(1.0, this.excite[i] + falloff * 1.15);
      }
    }
  }

  private animate = (now: number) => {
    const dt = Math.max(0.001, Math.min(0.04, (now - this.lastTime) / 1000));
    this.lastTime = now;
    this.elapsed += dt;

    if (this.buildProgress < 1.5) {
      this.buildProgress = Math.min(1.5, this.buildProgress + dt * 0.72);
    }

    // Smooth camera parallax + gentle orbit
    this.currentZoom += (this.targetZoom - this.currentZoom) * Math.min(1, dt * 5.5);
    const targetCamX = this.mouseActive ? this.mouseNdc.x * 2.1 : 0;
    const targetCamY = 0.65 + (this.mouseActive ? this.mouseNdc.y * 1.35 : 0);
    this.camera.position.x += (targetCamX - this.camera.position.x) * Math.min(1, dt * 3.2);
    this.camera.position.y += (targetCamY - this.camera.position.y) * Math.min(1, dt * 3.2);
    this.camera.position.z = this.currentZoom;
    this.camera.lookAt(0, 0.1, 0);

    // Rotate tree, galaxy pedestal & slowly drifting 3D deep cosmos
    this.treeGroup.rotation.y += dt * 0.22;
    this.galaxyPoints.rotation.y -= dt * 0.14;
    this.bgPoints.rotation.y += dt * 0.022;
    this.bgPoints.rotation.x += dt * 0.006;

    // Billboard Polaris star to always face the camera cleanly
    this.polarisMesh.quaternion.copy(this.camera.quaternion);
    this.polarisMesh.quaternion.premultiply(this.treeGroup.quaternion.clone().invert());

    // Update Tree Star Physics (Cosmic Assembly + Dramatic Mouse Scatter + Graceful Reform)
    this.updateTreePhysics(dt);

    // Update 3D Deep-Space Meteors & GPU Mouse Comet Trail
    this.updateMeteors(dt);
    this.updateTrails(dt);

    // Decay instantaneous mouse velocity
    this.mouseWorldVel.multiplyScalar(0.84);

    // Update Uniforms
    this.treeMaterial.uniforms.uTime.value = this.elapsed;
    this.bgMaterial.uniforms.uTime.value = this.elapsed;
    this.galaxyMaterial.uniforms.uTime.value = this.elapsed;
    this.trailMaterial.uniforms.uTime.value = this.elapsed;
    this.nebulaMaterial.uniforms.uTime.value = this.elapsed;
    this.nebulaMaterial.uniforms.uMouse.value.set(
      this.mouseActive ? this.mouseNdc.x : 0,
      this.mouseActive ? this.mouseNdc.y : 0
    );
    this.polarisMaterial.uniforms.uTime.value = this.elapsed;
    this.polarisMaterial.uniforms.uReveal.value = Math.max(0, Math.min(1, (this.buildProgress - 0.55) * 1.8));

    // Render with HDR UnrealBloom on GPU
    this.composer.render();

    this.rafId = window.requestAnimationFrame(this.animate);
  };

  private updateTreePhysics(dt: number) {
    let applyMouse = false;
    let lx = 0;
    let ly = 0;
    let lz = 0;
    let lvx = 0;
    let lvy = 0;
    let lvz = 0;
    let mouseSpeed = 0;

    if (this.mouseActive) {
      this.treeGroup.updateMatrixWorld();
      this.invTreeMatrix.copy(this.treeGroup.matrixWorld).invert();
      this.invTreeRot.setFromMatrix4(this.invTreeMatrix);
      this.localMouse.copy(this.mouseWorld).applyMatrix4(this.invTreeMatrix);
      this.localMouseVel.copy(this.mouseWorldVel).applyMatrix3(this.invTreeRot);
      lx = this.localMouse.x;
      ly = this.localMouse.y;
      lz = this.localMouse.z;
      lvx = this.localMouseVel.x;
      lvy = this.localMouseVel.y;
      lvz = this.localMouseVel.z;
      mouseSpeed = Math.hypot(lvx, lvy, lvz);
      applyMouse = true;
    }

    // Dynamic scatter radius expands when user swipes the mouse faster!
    const scatterRadius = 2.85 + Math.min(2.4, mouseSpeed * 0.12);
    const scatterRadiusSq = scatterRadius * scatterRadius;

    // Fast cosmic assembly initially so the pointed cone snaps cleanly in ~1.8s, then gentle spring for dramatic scatter
    const springK = this.buildProgress < 1.35 ? 14.5 : 2.1;
    const drag = this.buildProgress < 1.35 ? Math.pow(0.04, dt) : Math.pow(0.09, dt);
    const exciteDecay = dt * 0.72;

    const cur = this.curPos;
    const base = this.basePos;
    const vel = this.vel;
    const exc = this.excite;
    const delays = this.revealDelay;
    const build = this.buildProgress;

    for (let i = 0; i < this.starCount; i++) {
      if (build < delays[i]) continue;

      const i3 = i * 3;
      const px = cur[i3];
      const py = cur[i3 + 1];
      const pz = cur[i3 + 2];

      let vx = vel[i3];
      let vy = vel[i3 + 1];
      let vz = vel[i3 + 2];

      // 1. Mouse Scatter Force Field (dramatic dispersion + vortex swirl + swipe push)
      if (applyMouse) {
        const dx = px - lx;
        const dy = py - ly;
        // Weight Z slightly less so stars across the tree's thickness all scatter cleanly
        const dz = (pz - lz) * 0.58;
        const dSq = dx * dx + dy * dy + dz * dz;

        if (dSq < scatterRadiusSq && dSq > 0.0001) {
          const d = Math.sqrt(dSq);
          const norm = 1 - d / scatterRadius;
          const falloff = norm * norm;
          const invD = 1 / d;
          const nx = dx * invD;
          const ny = dy * invD;
          const nz = (pz - lz) * invD;

          const turb = 0.55 + ((i * 1597334677) >>> 0) / 4294967296 * 1.1;
          const blast = (26 + mouseSpeed * 1.45) * falloff * turb * dt;
          // Radial scatter + swirling vortex + directional swipe momentum
          vx += (nx * 1.05 - ny * 0.48) * blast + lvx * falloff * 0.85 * dt;
          vy += (ny * 1.05 + nx * 0.48) * blast + lvy * falloff * 0.85 * dt;
          vz += (nz * 1.1 + nx * 0.35) * blast + lvz * falloff * 0.6 * dt;

          const boost = falloff * (0.65 + Math.min(0.6, mouseSpeed * 0.04));
          if (boost > exc[i]) exc[i] = Math.min(1.0, boost);
        }
      }

      // 2. Smooth Cosmic Return Spring back to sculpted Christmas tree
      vx += (base[i3] - px) * springK * dt;
      vy += (base[i3 + 1] - py) * springK * dt;
      vz += (base[i3 + 2] - pz) * springK * dt;

      vx *= drag;
      vy *= drag;
      vz *= drag;

      cur[i3] = px + vx * dt;
      cur[i3 + 1] = py + vy * dt;
      cur[i3 + 2] = pz + vz * dt;

      vel[i3] = vx;
      vel[i3 + 1] = vy;
      vel[i3 + 2] = vz;

      if (exc[i] > 0) {
        exc[i] = Math.max(0, exc[i] - exciteDecay);
      }
    }

    this.posAttr.needsUpdate = true;
    this.exciteAttr.needsUpdate = true;
  }

  private updateTrails(dt: number) {
    for (let i = 0; i < this.trailCount; i++) {
      if (this.trailLife[i] >= this.trailMaxLife[i]) {
        this.trailSize[i] = 0;
        continue;
      }
      this.trailLife[i] += dt;
      const t = this.trailLife[i] / this.trailMaxLife[i];
      if (t >= 1) {
        this.trailPos[i * 3] = 9999;
        this.trailSize[i] = 0;
        continue;
      }
      const i3 = i * 3;
      this.trailPos[i3] += this.trailVel[i3] * dt;
      this.trailPos[i3 + 1] += this.trailVel[i3 + 1] * dt;
      this.trailPos[i3 + 2] += this.trailVel[i3 + 2] * dt;
      // Strong brake so particles lock almost immediately in place while gently twinkling
      const brake = Math.pow(0.015, dt);
      this.trailVel[i3] *= brake;
      this.trailVel[i3 + 1] *= brake;
      this.trailVel[i3 + 2] *= brake;

      // Hold bright and legible for the first 70% (~4-5s), then dissolve softly
      const holdFade = t < 0.7 ? 1.0 : 1.0 - (t - 0.7) / 0.3;
      const smoothFade = holdFade * holdFade;
      this.trailExcite[i] = smoothFade * 0.88;
      this.trailSize[i] = this.trailBaseSize[i] * (0.2 + 0.8 * smoothFade);
    }
    this.trailPosAttr.needsUpdate = true;
    this.trailSizeAttr.needsUpdate = true;
    this.trailExciteAttr.needsUpdate = true;
  }

  public dispose() {
    window.cancelAnimationFrame(this.rafId);
    window.removeEventListener('resize', this.boundResize);
    window.removeEventListener('pointermove', this.boundPointerMove);
    window.removeEventListener('pointerleave', this.boundPointerLeave);
    window.removeEventListener('pointerdown', this.boundPointerDown);
    window.removeEventListener('pointerup', this.boundPointerUp);
    window.removeEventListener('pointercancel', this.boundPointerUp);
    this.renderer.domElement.removeEventListener('wheel', this.boundWheel);
    this.renderer.domElement.removeEventListener('touchmove', this.boundTouchMove);
    this.composer.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
