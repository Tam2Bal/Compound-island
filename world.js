// Compound Island — the live 3D world.
// Draws the island from the simulation state: buildings rise when they are built, Sprigs walk to work,
// ships sail to the clans, and day, night and seasons follow the game clock.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';

const CI = window.CI;
const SEASON_NAMES = ['spring', 'summer', 'autumn', 'winter'];
const C = {
  seaShallow: 0x5fcfd6, seaDeep: 0x1f6fae, foam: 0xffffff, sand: 0xf3e2bf, earth: 0xc9a77f, earthDark: 0x9c7a58,
  grassPoor: 0xcade7f, grassRich: 0x67b350, forestFloor: 0x5c9d55, river: 0x79c6e6,
  leaf1: 0x5aa565, leaf2: 0x4a8f58, leaf3: 0x77b96a, trunk: 0x9a7350,
  wall: [0xfff3e2, 0xf9dfd6, 0xe4efdc, 0xfbe9c4], roof: [0xe0927a, 0xd27b66, 0x7fa9c8, 0xc98e5a],
  brick: 0xdc8d72, brickDark: 0xc4735a, wood: 0xcfa577, woodDark: 0xa57e57, barn: 0xd4715a, barnRoof: 0x8f4a3b,
  wheat: 0xf0cc6a, white: 0xfbfaf6, glim: 0xf6ba48, glow: 0xffd98a, sail: 0xfbf2e4, stone: 0xc9c1b6,
  sprig: 0xeef7da, sprigLeaf: 0x7cc26a,
};
const SEASON = {
  spring: { leaf: [0xf2b6c9, 0x4a8f58, 0x8fcf6e], accent: null, snow: 0, wheat: 0x9fcf6a, wheatH: 0.55, grass: [0xc4e98e, 0.3], flowers: 1 },
  summer: { leaf: [0x3f8f4c, 0x357c42, 0x5aa352], accent: null, snow: 0, wheat: 0xf0cc6a, wheatH: 1.0, grass: [0x58a443, 0.32], flowers: 0 },
  autumn: { leaf: [0xe0943f, 0xc96a3a, 0xe8b54a], accent: 0xe8a04a, snow: 0, wheat: 0xd9a24a, wheatH: 0.8, grass: [0xd8c27a, 0.35], flowers: 0 },
  winter: { leaf: [0x6f9e86, 0x5d8c76, 0x82ad97], accent: 0xffffff, snow: 1, wheat: 0xe9e3d6, wheatH: 0.25, grass: [0xf4f7fb, 0.78], flowers: 0 },
};
// eff buckets for placement colours
const EFF_COL = eff => eff >= 115 ? 0x4cc07a : eff >= 95 ? 0x6aa2de : eff >= 70 ? 0xe8b25a : 0xd99a8c;
const EFF_CSS = eff => eff >= 115 ? '#26804e' : eff >= 95 ? '#3572c0' : eff >= 70 ? '#a9661a' : '#c2453b';
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const ease = t => 1 - Math.pow(1 - t, 3);

export function createWorld(host, opts = {}) {
  const icons = opts.icons || {}; // good -> HTMLImageElement
  let quality = opts.quality || 'high';

  // ------------------------------------------------------------------ renderer
  const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(quality === 'high' ? Math.min(2, devicePixelRatio) : Math.min(1.5, devicePixelRatio));
  renderer.setSize(innerWidth, innerHeight);
  renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  host.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog(0xd6ecf3, 60, 150);
  const camera = new THREE.PerspectiveCamera(28, innerWidth / innerHeight, 0.5, 400);
  const fitFov = () => { const a = innerWidth / innerHeight; camera.fov = a < 1 ? Math.min(52, 28 / Math.max(0.42, a) * 0.78) : 28; camera.aspect = a; camera.updateProjectionMatrix(); }; fitFov();
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true; controls.dampingFactor = 0.08;
  controls.minPolarAngle = 0.42; controls.maxPolarAngle = 1.12; controls.minDistance = 9; controls.maxDistance = 66;
  controls.screenSpacePanning = false; controls.zoomSpeed = 0.8; controls.rotateSpeed = 0.55; controls.panSpeed = 0.9;
  controls.mouseButtons = { LEFT: THREE.MOUSE.ROTATE, MIDDLE: THREE.MOUSE.DOLLY, RIGHT: THREE.MOUSE.PAN };
  controls.touches = { ONE: THREE.TOUCH.ROTATE, TWO: THREE.TOUCH.DOLLY_PAN };

  // ------------------------------------------------------------------ lights
  const hemi = new THREE.HemisphereLight(0xdff2ff, 0xb59a74, 0.9); scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff0d8, 2.4);
  sun.castShadow = true; sun.shadow.mapSize.set(quality === 'high' ? 4096 : 2048, quality === 'high' ? 4096 : 2048);
  Object.assign(sun.shadow.camera, { left: -26, right: 26, top: 26, bottom: -26, near: 1, far: 140 });
  sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.03; sun.shadow.radius = 4;
  scene.add(sun); scene.add(sun.target);
  const fill = new THREE.DirectionalLight(0xbfdcff, 0.35); fill.position.set(-30, 20, -20); scene.add(fill);

  // ------------------------------------------------------------------ terrain data (the map is fixed: same seed every game)
  const terrain = CI.newGame('terrain').tiles;
  const HS = 1.0;
  const hexPos = (q, r) => new THREE.Vector3(HS * Math.sqrt(3) * (q + r / 2), 0, HS * 1.5 * r);
  const land = Object.values(terrain).filter(t => t.t !== 'sea');
  const isLand = (q, r) => { const t = terrain[CI.key(q, r)]; return t && t.t !== 'sea'; };
  let seed = 1234567; const rnd = () => { seed = (seed * 16807) % 2147483647; return (seed - 1) / 2147483646; };

  // ------------------------------------------------------------------ helpers
  const mats = new Map();
  function mat(color, o = {}) { const k = color + JSON.stringify(o); if (!mats.has(k)) mats.set(k, new THREE.MeshStandardMaterial({ color, flatShading: true, roughness: 0.85, metalness: 0, ...o })); return mats.get(k); }
  const at = (o, x, y, z) => { o.position.set(x, y, z); return o; };
  const mesh = (geo, m, cast = true, recv = true) => { const o = new THREE.Mesh(geo, m); o.castShadow = cast; o.receiveShadow = recv; return o; };
  function hexShape(r) { const s = new THREE.Shape(); for (let i = 0; i < 6; i++) { const a = Math.PI / 180 * (60 * i - 30); const x = r * Math.cos(a), y = r * Math.sin(a); i ? s.lineTo(x, y) : s.moveTo(x, y); } s.closePath(); return s; }
  function hexPrism(r, h, bevel) { const g = new THREE.ExtrudeGeometry(hexShape(r - bevel), { depth: h - 2 * bevel, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 1, steps: 1 }); g.rotateX(-Math.PI / 2); g.translate(0, bevel, 0); return g; }
  function gableRoof(w, d, h, over = 0.08) { const s = new THREE.Shape(); s.moveTo(-d / 2 - over, 0); s.lineTo(0, h); s.lineTo(d / 2 + over, 0); s.closePath(); const g = new THREE.ExtrudeGeometry(s, { depth: w + over * 2, bevelEnabled: false }); g.rotateY(Math.PI / 2); g.translate(-(w / 2 + over), 0, 0); return g; }
  const lerpColor = (a, b, t) => new THREE.Color(a).lerp(new THREE.Color(b), t);
  function hexRingGeo(outer, inner) {
    const sh = new THREE.Shape(), hole = new THREE.Path();
    for (let i = 0; i < 6; i++) { const a = Math.PI / 180 * (60 * i - 30); const f = i ? 'lineTo' : 'moveTo'; sh[f](outer * Math.cos(a), outer * Math.sin(a)); hole[f](inner * Math.cos(a), inner * Math.sin(a)); }
    sh.holes.push(hole); const g = new THREE.ShapeGeometry(sh); g.rotateX(Math.PI / 2); return g;
  }
  function hexLineGeo(r) { const pts = []; for (let i = 0; i <= 6; i++) { const a = Math.PI / 180 * (60 * i - 30); pts.push(new THREE.Vector3(r * Math.cos(a), 0, r * Math.sin(a))); } return new THREE.BufferGeometry().setFromPoints(pts); }
  const HEX_LINE = hexLineGeo(0.9);

  // ------------------------------------------------------------------ terrain
  const world = new THREE.Group(); scene.add(world);
  const tileTops = {}, tileTopMesh = {}, grassMeshes = [];
  const riverUniforms = { uTime: { value: 0 }, uLight: { value: 1 }, uA: { value: new THREE.Color(0x4fb9e3) }, uB: { value: new THREE.Color(0x8fdcef) }, fogColor: { value: new THREE.Color() }, fogNear: { value: 0 }, fogFar: { value: 0 } };
  const riverMat = new THREE.ShaderMaterial({ uniforms: riverUniforms, fog: true,
    vertexShader: `varying vec3 vW; varying vec3 vN;
      #include <fog_pars_vertex>
      void main(){ vec4 wp = modelMatrix*vec4(position,1.0); vW = wp.xyz; vN = normal; vec4 mvPosition = viewMatrix*wp; gl_Position = projectionMatrix*mvPosition;
      #include <fog_vertex>
      }`,
    fragmentShader: `uniform float uTime, uLight; uniform vec3 uA, uB; varying vec3 vW; varying vec3 vN;
      #include <fog_pars_fragment>
      void main(){
        float flow = sin((vW.x*0.7 + vW.z*1.2)*6.0 - uTime*2.2) * 0.5 + 0.5;
        float rip = smoothstep(0.86, 1.0, sin((vW.x*1.9 - vW.z*0.6)*9.0 + uTime*1.7) * flow);
        vec3 col = mix(uA, uB, flow*0.45) + rip*0.35;
        if (vN.y < 0.5) col = uA*0.8;
        col *= mix(0.22, 1.0, uLight);
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }` });
  for (const t of land) {
    const p = hexPos(t.q, t.r), k = CI.key(t.q, t.r);
    const base = t.t === 'river' ? 0.32 : 0.62 + (t.t === 'forest' ? 0.05 : 0) + ((t.q * 7 + t.r * 13) % 5) * 0.012;
    const h = t.coast ? base - 0.06 : base;
    tileTops[k] = h;
    const deep = mesh(hexPrism(HS * 0.975, 0.75, 0.04), mat(0x9a6e4b), false, true); deep.position.set(p.x, -1.2, p.z); world.add(deep);
    const body = mesh(hexPrism(HS * 0.985, h + 0.45, 0.05), mat(t.coast ? C.sand : 0xd8ae7e), false, true); body.position.set(p.x, -0.45, p.z); world.add(body);
    const topCol = t.t === 'river' ? C.river : t.t === 'forest' ? C.forestFloor : lerpColor(C.grassPoor, C.grassRich, clamp((t.fert - 0.7) / 0.5, 0, 1));
    const topM = t.t === 'river' ? riverMat : new THREE.MeshStandardMaterial({ color: t.coast && t.t === 'grass' ? lerpColor(topCol, C.sand, 0.35) : topCol, roughness: 0.95, flatShading: true });
    const top = mesh(hexPrism(HS * 0.975, 0.12, 0.05), topM, false, true);
    top.position.set(p.x, h - 0.06, p.z); top.userData = { t, k, baseColor: topM.color ? topM.color.clone() : null, seasonColor: topM.color ? topM.color.clone() : null }; world.add(top);
    tileTopMesh[k] = top; if (t.t !== 'river') grassMeshes.push(top);
  }
  { const m = mesh(new THREE.CylinderGeometry(15.5, 11, 3.2, 14, 1), mat(C.earthDark), false, false); m.position.y = -2.4; world.add(m); }
  const pickables = Object.values(tileTopMesh);

  // ------------------------------------------------------------------ water
  const ext = 26, MS = 256, maskCanvas = document.createElement('canvas'); maskCanvas.width = maskCanvas.height = MS;
  { const ctx = maskCanvas.getContext('2d'); ctx.fillStyle = '#000'; ctx.fillRect(0, 0, MS, MS); ctx.filter = 'blur(10px)'; ctx.fillStyle = '#fff';
    for (const t of land) { const p = hexPos(t.q, t.r); ctx.beginPath(); ctx.arc((p.x / ext * 0.5 + 0.5) * MS, (p.z / ext * 0.5 + 0.5) * MS, MS / ext * 1.05, 0, Math.PI * 2); ctx.fill(); } }
  const maskTex = new THREE.CanvasTexture(maskCanvas); maskTex.flipY = false;
  const waterUniforms = { uTime: { value: 0 }, uMask: { value: maskTex }, uExt: { value: ext },
    uShallow: { value: new THREE.Color(C.seaShallow) }, uDeep: { value: new THREE.Color(C.seaDeep) }, uFoam: { value: new THREE.Color(C.foam) },
    uTint: { value: new THREE.Color(0xffffff) }, uSunCol: { value: new THREE.Color(0xffffff) }, uHorizon: { value: new THREE.Color(0xffffff) }, uSunDir: { value: new THREE.Vector3(1, 1, 1) }, uLight: { value: 1 },
    fogColor: { value: new THREE.Color() }, fogNear: { value: 0 }, fogFar: { value: 0 } };
  const waterMat = new THREE.ShaderMaterial({ uniforms: waterUniforms, fog: true,
    vertexShader: `uniform float uTime; varying vec2 vXZ; varying vec3 vW;
      #include <fog_pars_vertex>
      void main(){ vec3 p = position;
        float w = sin(p.x*0.55 + uTime*0.9)*0.07 + cos(p.y*0.47 - uTime*0.7)*0.07 + sin((p.x+p.y)*1.3 + uTime*1.4)*0.035; p.z += w;
        vec4 wp = modelMatrix * vec4(p,1.0); vW = wp.xyz; vXZ = wp.xz; vec4 mvPosition = viewMatrix * wp; gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader: `uniform float uTime, uExt, uLight; uniform sampler2D uMask; uniform vec3 uShallow, uDeep, uFoam, uTint, uSunDir, uSunCol, uHorizon; varying vec2 vXZ; varying vec3 vW;
      #include <fog_pars_fragment>
      void main(){
        vec2 uv = vXZ / uExt * 0.5 + 0.5;
        float m = (uv.x<0.0||uv.y<0.0||uv.x>1.0||uv.y>1.0) ? 0.0 : texture2D(uMask, uv).r;
        float dist = length(vXZ);
        vec3 col = mix(uDeep, uShallow, smoothstep(0.02, 0.6, m));
        col = mix(col, uDeep*0.85, smoothstep(30.0, 70.0, dist));
        float band = sin(m*28.0 - uTime*1.6);
        float foam = smoothstep(0.82, 0.98, band) * smoothstep(0.08, 0.35, m) * (1.0 - smoothstep(0.75, 0.95, m));
        float shore = smoothstep(0.9, 0.97, m);
        col = mix(col, uShallow*1.1, smoothstep(0.3, 0.85, m)*0.65);
        col = mix(col, uFoam, max(foam*0.4, shore*0.35));
        vec3 n = normalize(cross(dFdx(vW), dFdy(vW))); if (n.y < 0.0) n = -n;
        vec3 v = normalize(cameraPosition - vW);
        float diff = clamp(dot(n, normalize(uSunDir)), 0.0, 1.0);
        col *= 0.78 + 0.32 * diff;
        float fres = pow(1.0 - max(dot(n, v), 0.0), 3.0);
        col = mix(col, uHorizon, clamp(fres * 0.55 + smoothstep(40.0, 110.0, dist) * 0.5, 0.0, 0.85));
        float spec = pow(max(dot(reflect(-normalize(uSunDir), n), v), 0.0), 80.0);
        col += uSunCol * spec * 0.55;
        col *= mix(0.35, 1.0, uLight);
        col = mix(col, col * uTint * 1.4, 1.0 - uLight);
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }` });
  const water = new THREE.Mesh(new THREE.PlaneGeometry(320, 320, 200, 200), waterMat); water.rotation.x = -Math.PI / 2; water.position.y = 0.05; scene.add(water);

  // ------------------------------------------------------------------ registry of animated parts (so removed buildings stop animating)
  let OWNER = null;
  const reg = { windows: [], smoke: [], sway: [], leaf: [], snow: [], accent: [], anim: [], wheat: [] };
  const track = (list, item) => { item.owner = OWNER; reg[list].push(item); return item; };
  const dropOwner = o => { for (const k in reg) reg[k] = reg[k].filter(x => x.owner !== o); };
  const winMat = () => { const m = new THREE.MeshStandardMaterial({ color: 0x5a4a3a, emissive: new THREE.Color(C.glow), emissiveIntensity: 0, flatShading: true }); track('windows', { m }); return m; };
  const leafM = i => { const m = new THREE.MeshStandardMaterial({ color: C.leaf2, flatShading: true, roughness: 0.9 }); track('leaf', { m, i }); return m; };
  const snowCap = o => { o.visible = false; track('snow', { o }); return o; };

  // ------------------------------------------------------------------ models
  function treeConifer(s = 1) {
    const g = new THREE.Group();
    g.add(at(mesh(new THREE.CylinderGeometry(0.05 * s, 0.07 * s, 0.3 * s, 5), mat(C.trunk)), 0, 0.15 * s, 0));
    const lm = leafM(1);
    [[0.34, 0.5, 0.42], [0.27, 0.42, 0.72], [0.18, 0.34, 0.98]].forEach(([r, h, y]) => g.add(at(mesh(new THREE.ConeGeometry(r * s, h * s, 6), lm), 0, y * s, 0)));
    g.add(snowCap(at(mesh(new THREE.ConeGeometry(0.12 * s, 0.16 * s, 6), mat(0xffffff)), 0, 1.12 * s, 0)));
    track('sway', { o: g, ph: rnd() * 6, amp: 0.025 }); return g;
  }
  function treeRound(s = 1) {
    const g = new THREE.Group();
    g.add(at(mesh(new THREE.CylinderGeometry(0.05 * s, 0.07 * s, 0.4 * s, 5), mat(C.trunk)), 0, 0.2 * s, 0));
    const lm = leafM(rnd() < 0.5 ? 0 : 2);
    const b = mesh(new THREE.IcosahedronGeometry(0.32 * s, 0), lm); b.position.y = 0.62 * s; b.scale.set(1, 1.1, 1); g.add(b);
    g.add(at(mesh(new THREE.IcosahedronGeometry(0.2 * s, 0), lm), 0.16 * s, 0.82 * s, 0.05 * s));
    track('sway', { o: g, ph: rnd() * 6, amp: 0.03 }); return g;
  }
  function makeSmoke(parent, p, scale, ctx) {
    const puffs = [];
    for (let i = 0; i < 4; i++) { const m = mesh(new THREE.IcosahedronGeometry(0.06 * scale, 0), new THREE.MeshStandardMaterial({ color: 0xffffff, transparent: true, opacity: 0.8, flatShading: true }), false, false); m.position.copy(p); m.userData.smoke = true; parent.add(m); puffs.push({ p: m, ph: i / 4, at: p.clone(), s: scale }); }
    track('smoke', { puffs, ctx });
  }
  function house(variant, ctx) {
    const g = new THREE.Group(); const w = 0.62, d = 0.5, h = 0.38;
    g.add(at(mesh(new THREE.BoxGeometry(w, h, d), mat(C.wall[variant % 4])), 0, h / 2, 0));
    g.add(at(mesh(gableRoof(w, d, 0.32), mat(C.roof[variant % 4])), 0, h, 0));
    g.add(snowCap(at(mesh(gableRoof(w * 0.98, d * 0.98, 0.33, 0.06), mat(0xffffff)), 0, h + 0.02, 0)));
    g.add(at(mesh(new THREE.BoxGeometry(0.12, 0.2, 0.02), mat(C.woodDark)), -0.1, 0.1, d / 2 + 0.005));
    g.add(at(mesh(new THREE.BoxGeometry(0.1, 0.1, 0.02), winMat()), 0.14, 0.22, d / 2 + 0.005));
    g.add(at(mesh(new THREE.BoxGeometry(0.02, 0.1, 0.1), winMat()), w / 2 + 0.005, 0.22, 0));
    g.add(at(mesh(new THREE.BoxGeometry(0.08, 0.22, 0.08), mat(C.brickDark)), -0.18, h + 0.2, -0.08));
    if (variant % 2 === 0) makeSmoke(g, new THREE.Vector3(-0.18, h + 0.33, -0.08), 0.6, ctx);
    const fl = mesh(new THREE.IcosahedronGeometry(0.07, 0), new THREE.MeshStandardMaterial({ color: 0xf5b8c8, flatShading: true })); fl.position.set(0.24, 0.05, 0.36); g.add(fl); track('accent', { m: fl.material, orig: 0xf5b8c8 });
    return g;
  }
  function warehouse() {
    const g = new THREE.Group(); const w = 0.95, d = 0.7, h = 0.48;
    g.add(at(mesh(new THREE.BoxGeometry(w, h, d), mat(C.barn)), 0, h / 2, 0));
    g.add(at(mesh(gableRoof(w, d, 0.38), mat(C.barnRoof)), 0, h, 0));
    g.add(snowCap(at(mesh(gableRoof(w * 0.98, d * 0.98, 0.39, 0.06), mat(0xffffff)), 0, h + 0.02, 0)));
    g.add(at(mesh(new THREE.BoxGeometry(0.3, 0.32, 0.02), mat(C.white)), 0, 0.16, d / 2 + 0.006));
    g.add(at(mesh(new THREE.BoxGeometry(0.02, 0.32, 0.03), mat(C.barnRoof)), 0, 0.16, d / 2 + 0.012));
    for (let i = 0; i < 3; i++) { const c = mesh(new THREE.BoxGeometry(0.16, 0.16, 0.16), mat(i % 2 ? C.wood : C.woodDark)); c.position.set(-0.45 + i * 0.05, 0.08 + (i === 2 ? 0.16 : 0), 0.36 - (i === 2 ? 0.02 : 0) - i * 0.03); c.rotation.y = i * 0.3; g.add(c); }
    g.add(at(mesh(new THREE.IcosahedronGeometry(0.08, 0), mat(0xe8dcc2)), 0.42, 0.07, 0.4));
    g.add(at(mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.5, 5), mat(C.woodDark)), 0.55, 0.25, 0.45));
    g.add(at(mesh(new THREE.BoxGeometry(0.07, 0.08, 0.07), winMat()), 0.55, 0.52, 0.45));
    return g;
  }
  function bakery(ctx) {
    const g = new THREE.Group();
    g.add(at(mesh(new THREE.BoxGeometry(0.66, 0.42, 0.56), mat(C.brick)), 0, 0.21, 0));
    g.add(at(mesh(new THREE.BoxGeometry(0.72, 0.06, 0.62), mat(C.brickDark)), 0, 0.45, 0));
    g.add(at(mesh(new THREE.SphereGeometry(0.22, 8, 5, 0, Math.PI * 2, 0, Math.PI / 2), mat(0xe4a184)), -0.1, 0.48, 0));
    g.add(snowCap(at(mesh(new THREE.SphereGeometry(0.225, 8, 5, 0, Math.PI * 2, 0, Math.PI / 3), mat(0xffffff)), -0.1, 0.49, 0)));
    g.add(at(mesh(new THREE.CylinderGeometry(0.06, 0.07, 0.42, 6), mat(C.brickDark)), 0.2, 0.68, -0.12));
    makeSmoke(g, new THREE.Vector3(0.2, 0.92, -0.12), 1.2, ctx);
    g.add(at(mesh(new THREE.BoxGeometry(0.2, 0.18, 0.02), winMat()), 0.05, 0.13, 0.285));
    const sign = mesh(new THREE.TorusGeometry(0.06, 0.025, 4, 8), mat(0xd8a35a)); sign.position.set(0.34, 0.3, 0.29); sign.rotation.y = Math.PI / 2; g.add(sign);
    const awn = mesh(new THREE.BoxGeometry(0.4, 0.03, 0.14), mat(0xf6e3c4)); awn.position.set(0.05, 0.3, 0.33); awn.rotation.x = 0.35; g.add(awn);
    return g;
  }
  function windmill(ctx) {
    const g = new THREE.Group();
    g.add(at(mesh(new THREE.CylinderGeometry(0.17, 0.27, 0.95, 8), mat(C.white)), 0, 0.475, 0));
    g.add(at(mesh(new THREE.ConeGeometry(0.24, 0.32, 8), mat(C.roof[0])), 0, 1.1, 0));
    g.add(snowCap(at(mesh(new THREE.ConeGeometry(0.2, 0.2, 8), mat(0xffffff)), 0, 1.18, 0)));
    g.add(at(mesh(new THREE.BoxGeometry(0.1, 0.18, 0.02), mat(C.woodDark)), 0, 0.09, 0.26));
    g.add(at(mesh(new THREE.BoxGeometry(0.07, 0.07, 0.02), winMat()), 0, 0.6, 0.22));
    const hub = new THREE.Group(); hub.position.set(0, 0.88, 0.22); g.add(hub);
    hub.add(mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.08, 6).rotateX(Math.PI / 2), mat(C.woodDark)));
    for (let i = 0; i < 4; i++) { const arm = new THREE.Group(); arm.rotation.z = i * Math.PI / 2; hub.add(arm);
      arm.add(at(mesh(new THREE.BoxGeometry(0.03, 0.62, 0.02), mat(C.woodDark)), 0, 0.31, 0));
      arm.add(at(mesh(new THREE.BoxGeometry(0.15, 0.46, 0.01), mat(C.sail)), 0.08, 0.36, 0.01)); }
    track('anim', { fn: (t, dt) => { hub.rotation.z -= dt * 1.3 * ctx.act; } });
    return g;
  }
  function farm(ctx) {
    const g = new THREE.Group();
    const n = 70, geo = new THREE.ConeGeometry(0.035, 0.24, 4); geo.translate(0, 0.12, 0);
    const wm = new THREE.MeshStandardMaterial({ color: C.wheat, flatShading: true, roughness: 0.8 });
    const inst = new THREE.InstancedMesh(geo, wm, n); inst.castShadow = true; inst.receiveShadow = true;
    const base = []; let i = 0;
    while (i < n) { const x = (rnd() - 0.5) * 1.5, z = (rnd() - 0.5) * 1.4; if (Math.abs(x) * 0.866 + Math.abs(z) * 0.5 > 0.72 || Math.abs(z) > 0.75) continue; if (x > 0.15 && z < -0.1) continue; base.push([x, z, rnd() * 6, 0.8 + rnd() * 0.5]); i++; }
    { const d = new THREE.Object3D(); base.forEach(([x, z, ph, sc], j) => { d.position.set(x, 0, z); d.rotation.set(0, 0, 0); d.scale.set(1, sc, 1); d.updateMatrix(); inst.setMatrixAt(j, d.matrix); }); inst.instanceMatrix.needsUpdate = true; }
    g.add(inst); track('wheat', { inst, base, mat: wm, ctx });
    const barn = new THREE.Group(); barn.position.set(0.38, 0, -0.32); g.add(barn);
    barn.add(at(mesh(new THREE.BoxGeometry(0.36, 0.26, 0.3), mat(C.barn)), 0, 0.13, 0));
    barn.add(at(mesh(gableRoof(0.36, 0.3, 0.2), mat(C.barnRoof)), 0, 0.26, 0));
    barn.add(snowCap(at(mesh(gableRoof(0.35, 0.29, 0.21, 0.05), mat(0xffffff)), 0, 0.27, 0)));
    const sc = new THREE.Group(); sc.position.set(-0.35, 0, 0.25); g.add(sc);
    sc.add(at(mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.4, 4), mat(C.woodDark)), 0, 0.2, 0));
    sc.add(at(mesh(new THREE.BoxGeometry(0.22, 0.02, 0.02), mat(C.woodDark)), 0, 0.3, 0));
    sc.add(at(mesh(new THREE.ConeGeometry(0.06, 0.08, 6), mat(0xd9b35a)), 0, 0.44, 0));
    for (let k = 0; k < 6; k++) { if (k === 1) continue; // fence with a gate
      const a1 = Math.PI / 180 * (60 * k - 30), a2 = Math.PI / 180 * (60 * (k + 1) - 30), r = 0.86;
      const x1 = r * Math.cos(a1), z1 = r * Math.sin(a1), x2 = r * Math.cos(a2), z2 = r * Math.sin(a2);
      g.add(at(mesh(new THREE.BoxGeometry(0.035, 0.16, 0.035), mat(0xb08a62)), x1, 0.08, z1));
      const rail = mesh(new THREE.BoxGeometry(0.02, 0.02, Math.hypot(x2 - x1, z2 - z1)), mat(0xc9a477)); rail.position.set((x1 + x2) / 2, 0.12, (z1 + z2) / 2); rail.lookAt(x2, 0.12, z2); g.add(rail); }
    return g;
  }
  function fishingHut(ctx) {
    const g = new THREE.Group();
    for (const [x, z] of [[-0.18, 0.12], [0.18, 0.12], [-0.18, -0.12], [0.18, -0.12]]) g.add(at(mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.3, 5), mat(C.woodDark)), x, 0.15, z));
    g.add(at(mesh(new THREE.BoxGeometry(0.5, 0.04, 0.4), mat(C.wood)), 0, 0.3, 0));
    g.add(at(mesh(new THREE.BoxGeometry(0.4, 0.26, 0.3), mat(0xb9c9cf)), 0, 0.45, 0));
    g.add(at(mesh(gableRoof(0.4, 0.3, 0.2), mat(0x6f93ad)), 0, 0.58, 0));
    g.add(snowCap(at(mesh(gableRoof(0.39, 0.29, 0.21, 0.05), mat(0xffffff)), 0, 0.59, 0)));
    g.add(at(mesh(new THREE.BoxGeometry(0.08, 0.08, 0.02), winMat()), 0.08, 0.47, 0.155));
    for (const x of [-0.42, -0.62]) g.add(at(mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.4, 4), mat(C.woodDark)), x, 0.2, 0.25));
    g.add(at(mesh(new THREE.PlaneGeometry(0.2, 0.22), new THREE.MeshStandardMaterial({ color: 0xe6dcc8, side: THREE.DoubleSide, transparent: true, opacity: 0.8 })), -0.52, 0.26, 0.25));
    const bt = boat(0.9); bt.position.set(0.55, -0.48, 0.5); g.add(bt);
    track('anim', { fn: (t, dt) => { // the boat rows out while the hut is working
      const out = ctx.act > 0.05 ? (Math.sin(t * 0.25 + ctx.ph) * 0.5 + 0.5) : 0;
      bt.position.set(0.55 + out * 0.9, -0.5 + Math.sin(t * 1.6 + 1) * 0.02, 0.5 + out * 0.5); bt.rotation.x = Math.sin(t * 1.2) * 0.05; } });
    return g;
  }
  function boat(scale = 1, sail = false) {
    const g = new THREE.Group();
    const s = new THREE.Shape(); s.moveTo(-0.32, 0); s.quadraticCurveTo(0, -0.16, 0.36, 0.02); s.lineTo(0.3, 0.1); s.lineTo(-0.3, 0.1); s.closePath();
    const hull = mesh(new THREE.ExtrudeGeometry(s, { depth: 0.18, bevelEnabled: false }).translate(0, 0, -0.09), mat(C.woodDark)); hull.scale.setScalar(scale); g.add(hull);
    if (sail) {
      g.add(at(mesh(new THREE.CylinderGeometry(0.024 * scale, 0.024 * scale, 0.9 * scale, 5), mat(C.woodDark)), 0, 0.5 * scale, 0));
      const sh = new THREE.Shape(); sh.moveTo(0, 0); sh.quadraticCurveTo(0.26, 0.3, 0.02, 0.7); sh.lineTo(0, 0.7); sh.closePath();
      const sl = mesh(new THREE.ShapeGeometry(sh), new THREE.MeshStandardMaterial({ color: C.sail, side: THREE.DoubleSide, flatShading: true })); sl.scale.setScalar(scale); sl.position.set(0.02 * scale, 0.14 * scale, 0); g.add(sl);
      const sh2 = new THREE.Shape(); sh2.moveTo(0, 0); sh2.lineTo(-0.3, 0); sh2.lineTo(0, 0.55); sh2.closePath();
      const sl2 = mesh(new THREE.ShapeGeometry(sh2), new THREE.MeshStandardMaterial({ color: 0xf0e2c8, side: THREE.DoubleSide, flatShading: true })); sl2.scale.setScalar(scale); sl2.position.set(-0.02 * scale, 0.14 * scale, 0); g.add(sl2);
      g.add(at(mesh(new THREE.BoxGeometry(0.05, 0.06, 0.05), winMat()), 0.34 * scale, 0.16 * scale, 0));
      g.userData.sails = [sl, sl2];
    }
    return g;
  }
  function woodcutter(ctx) {
    const g = new THREE.Group();
    g.add(at(mesh(new THREE.BoxGeometry(0.46, 0.3, 0.38), mat(C.woodDark)), -0.12, 0.15, 0));
    for (let i = 0; i < 4; i++) g.add(at(mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.46, 6).rotateZ(Math.PI / 2), mat(C.wood)), -0.12, 0.04 + i * 0.075, 0.195));
    g.add(at(mesh(gableRoof(0.46, 0.38, 0.22), mat(0x7e5a3c)), -0.12, 0.3, 0));
    g.add(snowCap(at(mesh(gableRoof(0.45, 0.37, 0.23, 0.05), mat(0xffffff)), -0.12, 0.31, 0)));
    for (let i = 0; i < 3; i++) g.add(at(mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.4, 6).rotateX(Math.PI / 2), mat(C.wood)), 0.28, 0.05 + i * 0.09, 0.18 - (i === 2 ? 0.05 : 0) + (i === 1 ? -0.1 : 0)));
    g.add(at(mesh(new THREE.CylinderGeometry(0.07, 0.08, 0.1, 7), mat(C.wood)), 0.2, 0.05, -0.22));
    const axe = new THREE.Group(); axe.position.set(0.2, 0.12, -0.22); g.add(axe);
    axe.add(at(mesh(new THREE.BoxGeometry(0.015, 0.16, 0.015), mat(C.woodDark)), 0, 0.08, 0));
    axe.add(at(mesh(new THREE.BoxGeometry(0.06, 0.04, 0.012), mat(0xc9cdd3, { metalness: 0.5, roughness: 0.4 })), 0.025, 0.15, 0));
    track('anim', { fn: t => { axe.rotation.z = ctx.act > 0.05 ? -0.4 - Math.max(0, Math.sin(t * 5)) * 0.9 : -0.4; } });
    const tr = treeConifer(0.9); tr.position.set(0.32, 0, -0.32); g.add(tr);
    return g;
  }
  function sawmill(ctx) {
    const g = new THREE.Group();
    for (const [x, z] of [[-0.3, -0.22], [0.3, -0.22], [-0.3, 0.22], [0.3, 0.22]]) g.add(at(mesh(new THREE.BoxGeometry(0.05, 0.4, 0.05), mat(C.woodDark)), x, 0.2, z));
    g.add(at(mesh(gableRoof(0.7, 0.54, 0.18), mat(0x8a6a4a)), 0, 0.4, 0));
    g.add(snowCap(at(mesh(gableRoof(0.69, 0.53, 0.19, 0.05), mat(0xffffff)), 0, 0.41, 0)));
    g.add(at(mesh(new THREE.BoxGeometry(0.5, 0.12, 0.2), mat(C.wood)), 0, 0.12, 0));
    const saw = mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.015, 12).rotateX(Math.PI / 2), mat(0xc9cdd3, { metalness: 0.6, roughness: 0.35 })); saw.position.set(0.05, 0.2, 0); g.add(saw);
    track('anim', { fn: (t, dt) => { saw.rotation.z -= dt * 9 * ctx.act; } });
    for (let i = 0; i < 4; i++) { const pl = mesh(new THREE.BoxGeometry(0.42, 0.03, 0.09), mat(0xe2c08f)); pl.position.set(0, 0.015 + i * 0.032, 0.36); pl.rotation.y = (i % 2) * 0.05; g.add(pl); }
    g.add(at(mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.16, 8), mat(C.woodDark)), -0.4, 0.08, 0.3));
    return g;
  }
  function seaDirOf(q, r) {
    for (const [dq, dr] of [[1, 0], [1, -1], [0, -1], [-1, 0], [-1, 1], [0, 1]]) if (!isLand(q + dq, r + dr)) return hexPos(dq, dr).normalize();
    return new THREE.Vector3(1, 0, 0);
  }
  function dock(q, r, ctx) {
    const g = new THREE.Group(); const dir = seaDirOf(q, r); const ang = Math.atan2(dir.x, dir.z);
    const pier = new THREE.Group(); pier.rotation.y = ang; g.add(pier);
    for (let i = 0; i < 6; i++) pier.add(at(mesh(new THREE.BoxGeometry(0.42, 0.04, 0.16), mat(i % 2 ? C.wood : 0xd8b282)), 0, 0, 0.2 + i * 0.17));
    for (const z of [0.3, 0.7, 1.05]) for (const x of [-0.2, 0.2]) pier.add(at(mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.7, 5), mat(C.woodDark)), x, -0.2, z));
    pier.add(at(mesh(new THREE.BoxGeometry(0.04, 0.55, 0.04), mat(C.woodDark)), -0.22, 0.27, 0.35));
    pier.add(at(mesh(new THREE.BoxGeometry(0.04, 0.04, 0.4), mat(C.woodDark)), -0.22, 0.53, 0.5));
    pier.add(at(mesh(new THREE.BoxGeometry(0.06, 0.07, 0.06), winMat()), 0.2, 0.35, 1.05));
    for (let i = 0; i < 2; i++) pier.add(at(mesh(new THREE.BoxGeometry(0.12, 0.12, 0.12), mat(i ? C.wood : C.woodDark)), 0.1 - i * 0.05, 0.08 + i * 0.12, 0.3));
    const ship = boat(1.3, true); ship.position.set(0.55, -0.55, 0.85); ship.rotation.y = Math.PI / 2; pier.add(ship);
    track('anim', { fn: t => { ship.position.y = -0.56 + Math.sin(t * 1.3) * 0.025; ship.rotation.z = Math.sin(t * 1.1) * 0.04; } });
    g.userData.moored = ship; g.userData.seaDir = dir;
    return g;
  }
  function makeModel(type, b, ctx) {
    switch (type) {
      case 'house': return house(b.id || 0, ctx);
      case 'warehouse': return warehouse(ctx);
      case 'bakery': return bakery(ctx);
      case 'mill': return windmill(ctx);
      case 'farm': return farm(ctx);
      case 'fishing': return fishingHut(ctx);
      case 'woodcutter': return woodcutter(ctx);
      case 'sawmill': return sawmill(ctx);
      case 'dock': return dock(b.q, b.r, ctx);
    }
    return new THREE.Group();
  }
  const noScale = type => type === 'farm' || type === 'dock';
  const rotFor = (type, q, r) => noScale(type) ? 0 : [0.0, Math.PI / 3, -Math.PI / 3, Math.PI][(q * 3 + r * 5 + 99) % 4] * 0.5 + 0.2;
  function scaffold() {
    const g = new THREE.Group(); const m = mat(0xc9a477), m2 = mat(0xa57e57);
    for (const [x, z] of [[-0.42, -0.36], [0.42, -0.36], [-0.42, 0.36], [0.42, 0.36]]) g.add(at(mesh(new THREE.BoxGeometry(0.035, 0.9, 0.035), m2), x, 0.45, z));
    for (const y of [0.3, 0.62]) { g.add(at(mesh(new THREE.BoxGeometry(0.88, 0.03, 0.05), m), 0, y, 0.36)); g.add(at(mesh(new THREE.BoxGeometry(0.88, 0.03, 0.05), m), 0, y, -0.36)); g.add(at(mesh(new THREE.BoxGeometry(0.05, 0.03, 0.76), m), 0.42, y, 0)); g.add(at(mesh(new THREE.BoxGeometry(0.05, 0.03, 0.76), m), -0.42, y, 0)); }
    const brace = mesh(new THREE.BoxGeometry(0.025, 0.9, 0.025), m2); brace.position.set(0, 0.45, 0.37); brace.rotation.z = 0.9; g.add(brace);
    for (let i = 0; i < 3; i++) g.add(at(mesh(new THREE.BoxGeometry(0.38, 0.03, 0.08), mat(0xe2c08f)), 0.55, 0.02 + i * 0.03, 0.2 - i * 0.02));
    return g;
  }

  // ------------------------------------------------------------------ per-tile decoration (hidden when something is built there)
  const decor = {}, springTile = {};
  const decorOf = k => decor[k] || (decor[k] = (() => { const g = new THREE.Group(); world.add(g); return g; })());
  const springFlowers = new THREE.Group(); world.add(springFlowers);
  const DIRS6 = [[1, 0], [1, -1], [0, -1], [-1, 0], [-1, 1], [0, 1]];
  const reedMat = mat(0x7fa85a), reedTip = mat(0x8a6040), lilyMat = mat(0x6fae58), lilyFlower = mat(0xf7d6e0);
  for (const t of land) {
    const k = CI.key(t.q, t.r), p = hexPos(t.q, t.r), y = tileTops[k], D = decorOf(k);
    if (t.t === 'forest') {
      const n = 3 + Math.floor(rnd() * 3);
      for (let i = 0; i < n; i++) { const a = rnd() * Math.PI * 2, r = rnd() * 0.55; const tr = (rnd() < 0.6 ? treeConifer : treeRound)(0.75 + rnd() * 0.5); tr.position.set(p.x + Math.cos(a) * r, y, p.z + Math.sin(a) * r); tr.rotation.y = rnd() * 6; D.add(tr); }
    } else if (t.t === 'grass') {
      if (rnd() < 0.18) { const tr = treeRound(0.7 + rnd() * 0.3); tr.position.set(p.x + (rnd() - 0.5) * 0.8, y, p.z + (rnd() - 0.5) * 0.8); D.add(tr); }
      if (rnd() < 0.3) { const rk = mesh(new THREE.DodecahedronGeometry(0.08 + rnd() * 0.08, 0), mat(C.stone)); rk.position.set(p.x + (rnd() - 0.5) * 1.1, y + 0.04, p.z + (rnd() - 0.5) * 1.1); rk.rotation.set(rnd(), rnd(), rnd()); D.add(rk); }
      for (let i = 0; i < 4; i++) if (rnd() < 0.5) { const c = [0xffffff, 0xf5b8c8, 0xffe08a][i % 3]; const f = mesh(new THREE.IcosahedronGeometry(0.035, 0), new THREE.MeshStandardMaterial({ color: c, flatShading: true })); track('accent', { m: f.material, orig: c }); f.position.set(p.x + (rnd() - 0.5) * 1.2, y + 0.04, p.z + (rnd() - 0.5) * 1.2); D.add(f); }
      for (let i = 0; i < 3; i++) { const tf = mesh(new THREE.ConeGeometry(0.03, 0.12, 3), mat(0x76b35d)); tf.position.set(p.x + (rnd() - 0.5) * 1.3, y + 0.06, p.z + (rnd() - 0.5) * 1.3); D.add(tf); }
      if (rnd() < 0.35) { const bu = mesh(new THREE.IcosahedronGeometry(0.11 + rnd() * 0.06, 0), new THREE.MeshStandardMaterial({ color: 0x5e9f4f, flatShading: true, roughness: 0.9 })); bu.position.set(p.x + (rnd() - 0.5) * 1.0, y + 0.06, p.z + (rnd() - 0.5) * 1.0); bu.scale.y = 0.75; D.add(bu); track('leaf', { m: bu.material, i: 2 }); }
    }
    if (t.t === 'river') {
      for (let i = 0; i < 2; i++) if (rnd() < 0.7) { const l = mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.01, 7), lilyMat, false, true); l.position.set(p.x + (rnd() - 0.5) * 1.1, y + 0.07, p.z + (rnd() - 0.5) * 1.1); world.add(l);
        if (rnd() < 0.5) world.add(at(mesh(new THREE.IcosahedronGeometry(0.035, 0), lilyFlower), l.position.x, l.position.y + 0.03, l.position.z)); }
      continue;
    }
    const nbRiver = DIRS6.filter(([dq, dr]) => { const n = terrain[CI.key(t.q + dq, t.r + dr)]; return n && n.t === 'river'; });
    for (const [dq, dr] of nbRiver) { const e = hexPos(dq, dr).multiplyScalar(0.42);
      for (let i = 0; i < 4; i++) { const h = 0.18 + rnd() * 0.14; const rd = mesh(new THREE.CylinderGeometry(0.008, 0.012, h, 3), reedMat); rd.position.set(p.x + e.x + (rnd() - 0.5) * 0.4, y + h / 2, p.z + e.z + (rnd() - 0.5) * 0.4); rd.rotation.z = (rnd() - 0.5) * 0.3; D.add(rd);
        if (rnd() < 0.5) D.add(at(mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.06, 5), reedTip), rd.position.x, y + h, rd.position.z)); } }
    if (t.coast) for (const [dq, dr] of DIRS6.filter(([dq, dr]) => !isLand(t.q + dq, t.r + dr))) if (rnd() < 0.45) {
      const e = hexPos(dq, dr).multiplyScalar(0.62 + rnd() * 0.3);
      const rk = mesh(new THREE.DodecahedronGeometry(0.1 + rnd() * 0.14, 0), mat(rnd() < 0.5 ? 0xb8b2a8 : 0xa59d92)); rk.position.set(p.x + e.x, rnd() < 0.5 ? y - 0.02 : 0.05, p.z + e.z); rk.rotation.set(rnd(), rnd(), rnd()); world.add(rk); }
    if (t.t === 'grass' && rnd() < 0.55) { // spring flower patch
      const g = new THREE.Group(); springFlowers.add(g); springTile[k] = g; const cols = [0xffffff, 0xf7b7cc, 0xffe07a, 0xc9b6f2];
      const cx = p.x + (rnd() - 0.5) * 0.8, cz = p.z + (rnd() - 0.5) * 0.8, c = cols[Math.floor(rnd() * cols.length)];
      for (let i = 0; i < 10; i++) g.add(at(mesh(new THREE.IcosahedronGeometry(0.045, 0), mat(c), false, false), cx + (rnd() - 0.5) * 0.35, y + 0.035, cz + (rnd() - 0.5) * 0.35));
    }
  }
  const setDecor = (k, on) => { if (decor[k]) decor[k].visible = on; if (springTile[k]) springTile[k].visible = on; };

  // floating buoys and rowboats
  const floaters = [];
  { const coast = land.filter(t => t.coast);
    for (let i = 0; i < 6; i++) { const t = coast[Math.floor(rnd() * coast.length)]; const sd = DIRS6.find(([dq, dr]) => !isLand(t.q + dq, t.r + dr)); if (!sd) continue;
      const p = hexPos(t.q, t.r).add(hexPos(sd[0], sd[1]).multiplyScalar(1.1 + rnd() * 0.8)); let o;
      if (i % 3 === 0) { o = boat(0.8); o.rotation.y = rnd() * 6; }
      else { o = new THREE.Group(); o.add(at(mesh(new THREE.CylinderGeometry(0.06, 0.08, 0.16, 8), mat(i % 2 ? 0xe0645a : 0xffffff)), 0, 0.08, 0)); o.add(at(mesh(new THREE.ConeGeometry(0.05, 0.1, 8), mat(0xf6ba48)), 0, 0.2, 0)); }
      o.position.set(p.x, 0.02, p.z); scene.add(o); floaters.push({ o, ph: rnd() * 6 }); } }

  // sheep that graze on free grass near the village
  const sheep = [];
  for (let i = 0; i < 4; i++) {
    const g = new THREE.Group(); const body = mesh(new THREE.IcosahedronGeometry(0.12, 0), mat(0xf8f4ea)); body.scale.set(1.3, 0.9, 1); body.position.y = 0.15; g.add(body);
    g.add(at(mesh(new THREE.BoxGeometry(0.07, 0.07, 0.08), mat(0x4a4038)), 0.15, 0.17, 0));
    for (const [x, z] of [[-0.07, -0.05], [0.07, -0.05], [-0.07, 0.05], [0.07, 0.05]]) g.add(at(mesh(new THREE.BoxGeometry(0.025, 0.08, 0.025), mat(0x4a4038)), x, 0.04, z));
    world.add(g); sheep.push({ g, ph: rnd() * 6, home: null, tile: null, i });
  }

  // ------------------------------------------------------------------ lanes along the hex edges (Sprigs walk here, paths are drawn here)
  const corners = new Map(), cornersOfTile = {}, laneEdges = [];
  const NB_DIR = [[1, 0], [0, 1], [-1, 1], [-1, 0], [0, -1], [1, -1]]; // neighbour across edge i (between corner i and i+1)
  for (const t of land) {
    if (t.t === 'river') continue;
    const k = CI.key(t.q, t.r), p = hexPos(t.q, t.r), y = tileTops[k], keys = [];
    for (let i = 0; i < 6; i++) { const a = Math.PI / 180 * (60 * i - 30); const x = p.x + HS * Math.cos(a), z = p.z + HS * Math.sin(a);
      const ck = Math.round(x * 20) + ':' + Math.round(z * 20);
      let c = corners.get(ck); if (!c) { c = { k: ck, x, z, y: -9, nb: new Map(), tiles: new Set() }; corners.set(ck, c); }
      c.y = Math.max(c.y, y); c.tiles.add(k); keys.push(ck); }
    for (let i = 0; i < 6; i++) { const a = corners.get(keys[i]), b = corners.get(keys[(i + 1) % 6]); const d = Math.hypot(a.x - b.x, a.z - b.z); a.nb.set(b.k, d); b.nb.set(a.k, d);
      const nk = CI.key(t.q + NB_DIR[i][0], t.r + NB_DIR[i][1]); const ek = [a.k, b.k].sort().join('|');
      if (!laneEdges.find(e => e.k === ek)) laneEdges.push({ k: ek, a, b, t1: k, t2: nk }); }
    cornersOfTile[k] = keys;
  }
  const pathCache = new Map();
  function lanePath(fromK, toK) {
    const ck = fromK + '>' + toK; if (pathCache.has(ck)) return pathCache.get(ck);
    const S = cornersOfTile[fromK], G = cornersOfTile[toK]; if (!S || !G) return null;
    const goal = new Set(G), dist = new Map(), prev = new Map(), open = [];
    for (const s of S) { dist.set(s, 0); open.push([0, s]); }
    let end = null;
    while (open.length) {
      let bi = 0; for (let i = 1; i < open.length; i++) if (open[i][0] < open[bi][0]) bi = i;
      const [d, u] = open.splice(bi, 1)[0]; if (d > dist.get(u)) continue;
      if (goal.has(u)) { end = u; break; }
      for (const [v, w] of corners.get(u).nb) { const nd = d + w; if (nd < (dist.has(v) ? dist.get(v) : 1e9)) { dist.set(v, nd); prev.set(v, u); open.push([nd, v]); } }
    }
    if (!end) { pathCache.set(ck, null); return null; }
    const pts = []; for (let u = end; u; u = prev.get(u)) { const c = corners.get(u); pts.unshift(new THREE.Vector3(c.x, c.y, c.z)); }
    pathCache.set(ck, pts); return pts;
  }
  const pathGroup = new THREE.Group(); world.add(pathGroup);
  const pathMat = new THREE.MeshStandardMaterial({ color: 0xead6a8, roughness: 1, flatShading: true });
  function rebuildPaths(bTiles) {
    while (pathGroup.children.length) { const c = pathGroup.children.pop(); c.geometry && c.geometry.dispose(); }
    dropOwner('lamps');
    const lampAt = new Set();
    for (const e of laneEdges) {
      const A = bTiles.get(e.t1), B = bTiles.get(e.t2);
      if (!A || !B || A === 'farm' && B === 'farm') continue;
      const len = Math.hypot(e.a.x - e.b.x, e.a.z - e.b.z) * 0.92; const y = Math.max(e.a.y, e.b.y) + 0.006;
      const s = mesh(new THREE.BoxGeometry(0.16, 0.014, len), pathMat, false, true);
      s.position.set((e.a.x + e.b.x) / 2, y, (e.a.z + e.b.z) / 2); s.lookAt(e.b.x, y, e.b.z); pathGroup.add(s);
      // a lamp post on some lane corners
      const c = e.a; const h = (Math.round(c.x * 7) * 31 + Math.round(c.z * 7) * 17) & 7;
      if (h === 0 && !lampAt.has(c.k)) { lampAt.add(c.k);
        OWNER = 'lamps'; const post = mesh(new THREE.CylinderGeometry(0.015, 0.02, 0.42, 5), mat(0x5a4a3a)); post.position.set(c.x, c.y + 0.21, c.z); pathGroup.add(post);
        const lamp = mesh(new THREE.BoxGeometry(0.06, 0.07, 0.06), winMat()); lamp.position.set(c.x, c.y + 0.45, c.z); pathGroup.add(lamp); OWNER = null; }
    }
  }

  // ------------------------------------------------------------------ clouds, birds, horizon, sky
  const clouds = [];
  for (let i = 0; i < 9; i++) {
    const g = new THREE.Group(); const cm = new THREE.MeshStandardMaterial({ color: 0xffffff, flatShading: true, roughness: 1, transparent: true, opacity: 0.95 });
    for (let j = 0; j < 4; j++) { const p = mesh(new THREE.IcosahedronGeometry(0.9 + rnd() * 0.7, 0), cm, true, false); p.position.set(j * 1.1 - 1.6, rnd() * 0.4, (rnd() - 0.5) * 0.8); p.scale.y = 0.6; g.add(p); }
    const ca = rnd() * Math.PI * 2, cr = 34 + rnd() * 30; g.position.set(Math.cos(ca) * cr, 16 + rnd() * 6, Math.sin(ca) * cr - 10); g.scale.setScalar(0.8 + rnd() * 0.8); scene.add(g); clouds.push({ g, v: 0.4 + rnd() * 0.5 });
  }
  const birds = [];
  for (let i = 0; i < 5; i++) {
    const g = new THREE.Group(); const wm = mat(0xf4f1ea, { side: THREE.DoubleSide });
    const w1 = mesh(new THREE.PlaneGeometry(0.28, 0.08), wm, false, false); w1.position.x = -0.14; const w2 = w1.clone(); w2.position.x = 0.14;
    const l = new THREE.Group(); l.add(w1); const r = new THREE.Group(); r.add(w2); g.add(l, r); scene.add(g);
    birds.push({ g, l, r, rad: 6 + rnd() * 10, h: 4 + rnd() * 3, sp: 0.15 + rnd() * 0.1, ph: rnd() * 6, cx: (rnd() - 0.5) * 10, cz: (rnd() - 0.5) * 10 });
  }
  // ------------------------------------------------------------------ the two clan islands across the water
  const CLAN_POS = { reed: new THREE.Vector3(-21, 0, -17), herons: new THREE.Vector3(22, 0, -21) };
  const clanTop = { reed: 2.2, herons: 3.4 };
  const clanCells = {};
  function clanIsland(id, R, kind) {
    const g = new THREE.Group(); g.position.copy(CLAN_POS[id]); scene.add(g); const cells = [];
    const sh = o => { o.traverse(c => { if (c.isMesh) c.castShadow = false; }); return o; };
    for (let q = -R; q <= R; q++) for (let r = -R; r <= R; r++) { const s3 = -q - r; if (Math.max(Math.abs(q), Math.abs(r), Math.abs(s3)) > R) continue;
      const ring = Math.max(Math.abs(q), Math.abs(r), Math.abs(s3)); if (ring === R && ((q * 5 + r * 3 + 40) % 3 === 0)) continue;
      const p = hexPos(q, r); let h, top, side;
      if (kind === 'reed') { h = ring === R ? 0.3 : 0.42 + ((q * 7 + r * 11 + 50) % 3) * 0.03; top = ring === R ? lerpColor(C.grassRich, C.sand, 0.45).getHex() : (q * 3 + r * 7 + 30) % 5 === 0 ? C.river : 0x7dbb55; side = ring === R ? C.sand : 0xd8ae7e; }
      else { h = 0.45 + (R - ring) * 0.42 + ((q * 5 + r * 9 + 60) % 3) * 0.06; top = ring === R ? 0xd9d2c3 : ring === 0 ? 0xc7d9a0 : 0xa9c98a; side = ring === R ? C.sand : 0xc9c1b6; }
      g.add(at(mesh(hexPrism(HS * 0.975, 0.75, 0.04), mat(0x9a6e4b), false, true), p.x, -1.2, p.z));
      g.add(at(mesh(hexPrism(HS * 0.985, h + 0.45, 0.05), mat(side), false, true), p.x, -0.45, p.z));
      const tm = new THREE.MeshStandardMaterial({ color: top, roughness: 0.95, flatShading: true });
      const tp = mesh(hexPrism(HS * 0.975, 0.12, 0.05), tm, false, true); tp.position.set(p.x, h - 0.06, p.z); g.add(tp);
      if (top !== C.river) { tp.userData.baseColor = tm.color.clone(); tp.userData.seasonColor = tm.color.clone(); grassMeshes.push(tp); }
      cells.push({ q, r, p, h, ring, water: top === C.river }); }
    const put = (o, c, sc = 1, ry = 0) => { o.position.set(c.p.x, c.h, c.p.z); o.scale.setScalar(sc); o.rotation.y = ry; g.add(sh(o)); };
    let n = 0;
    if (kind === 'reed') for (const c of cells) {
      if (c.water) { for (let i = 0; i < 7; i++) { const rd = mesh(new THREE.CylinderGeometry(0.015, 0.02, 0.45, 4), mat(0x8a7a3a), false); rd.position.set(c.p.x + (rnd() - 0.5) * 0.9, c.h + 0.2, c.p.z + (rnd() - 0.5) * 0.9); g.add(rd); g.add(at(mesh(new THREE.CylinderGeometry(0.035, 0.035, 0.12, 5), mat(0x7a4a2a), false), rd.position.x, c.h + 0.42, rd.position.z)); } continue; }
      if (c.ring >= 2) { if (rnd() < 0.45) put(treeRound(0.9), c, 1, rnd() * 6); else if (c.ring === 2 && rnd() < 0.5) g.add(at(mesh(new THREE.ConeGeometry(0.16, 0.42, 6), mat(0xe2c062), false), c.p.x, c.h + 0.21, c.p.z)); continue; }
      put(house(3, { act: 1 }), c, 1.25, n * 1.1); n++;
      g.add(at(mesh(new THREE.ConeGeometry(0.16, 0.42, 6), mat(0xe2c062), false), c.p.x + 0.42, c.h + 0.21, c.p.z + 0.3));
    } else for (const c of cells) {
      if (c.ring === 0) { const tw = new THREE.Group(); tw.add(at(mesh(new THREE.CylinderGeometry(0.2, 0.27, 1.5, 7), mat(0xfbfaf6)), 0, 0.75, 0)); tw.add(at(mesh(new THREE.ConeGeometry(0.3, 0.5, 7), mat(0x6f9fd0)), 0, 1.75, 0));
        tw.add(at(mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.18, 7), winMat()), 0, 1.42, 0)); put(tw, c, 1.2, 0); continue; }
      if (c.ring >= 2) { if (c.ring === 2 && n < 7 && rnd() < 0.55) { put(house(2, { act: 1 }), c, 1.15, n * 0.9 + 0.3); n++; continue; } if (rnd() < 0.45) put(treeConifer(1), c, 1, rnd() * 6); else if (rnd() < 0.4) g.add(at(mesh(new THREE.DodecahedronGeometry(0.3, 0), mat(C.stone), false), c.p.x, c.h + 0.12, c.p.z)); continue; }
      put(house(2, { act: 1 }), c, 1.2, n * 0.9 + 0.3); n++;
    }
    // a local boat at the island's shore
    const lb = boat(1.6, true); const sd = CLAN_POS[id].clone().negate().normalize(); lb.position.set(sd.x * (R * 1.75 + 1.2), 0.1, sd.z * (R * 1.75 + 1.2)); lb.rotation.y = Math.atan2(sd.x, sd.z); g.add(sh(lb));
    track('anim', { fn: t => { lb.position.y = 0.1 + Math.sin(t * 1.2 + R) * 0.04; lb.rotation.z = Math.sin(t + R) * 0.05; } });
    clanCells[id] = cells;
  }
  clanIsland('reed', 3, 'reed'); clanIsland('herons', 3, 'heron');
  // water mask: shallows and foam around every island
  { const E = 56, S = 512, ctx = maskCanvas.getContext('2d'); maskCanvas.width = maskCanvas.height = S; ctx.filter = 'none'; ctx.fillStyle = '#000'; ctx.fillRect(0, 0, S, S); ctx.filter = 'blur(9px)'; ctx.fillStyle = '#fff';
    const dot = (x, z) => { ctx.beginPath(); ctx.arc((x / E * 0.5 + 0.5) * S, (z / E * 0.5 + 0.5) * S, S / E * 1.05, 0, Math.PI * 2); ctx.fill(); };
    for (const t of land) { const p = hexPos(t.q, t.r); dot(p.x, p.z); }
    for (const id in clanCells) for (const c of clanCells[id]) dot(CLAN_POS[id].x + c.p.x, CLAN_POS[id].z + c.p.z);
    maskTex.needsUpdate = true; waterUniforms.uExt.value = E; }
  const ridges = [];
  for (const [rad, hgt, n, depth] of [[95, 7, 7, 0.35], [125, 11, 6, 0.6], [160, 16, 5, 0.82]]) for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + rad * 0.01 + rnd() * 0.4; if (Math.abs(Math.sin(a - 0.9)) < 0.25 && rad < 100) continue;
    const m = new THREE.MeshBasicMaterial({ color: 0x8aa, fog: false });
    const o = new THREE.Mesh(new THREE.ConeGeometry(14 + rnd() * 16, hgt * (0.6 + rnd() * 0.8), 5 + Math.floor(rnd() * 3), 1), m); o.position.set(Math.cos(a) * rad, hgt * 0.25, Math.sin(a) * rad); o.scale.z = 0.5; o.rotation.y = rnd() * 3;
    scene.add(o); ridges.push({ m, depth });
  }
  const skyUniforms = { top: { value: new THREE.Color(0x8cc6e8) }, bottom: { value: new THREE.Color(0xe6f3f7) }, sunDir: { value: new THREE.Vector3(0, 1, 0) }, sunCol: { value: new THREE.Color(0xffffff) } };
  scene.add(new THREE.Mesh(new THREE.SphereGeometry(300, 24, 12), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, uniforms: skyUniforms,
    vertexShader: 'varying vec3 d; void main(){ d = normalize(position); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
    fragmentShader: 'uniform vec3 top, bottom, sunDir, sunCol; varying vec3 d; void main(){ float h = d.y; vec3 c = mix(bottom, top, smoothstep(-0.02, 0.55, h)); float s = max(dot(d, normalize(sunDir)), 0.0); c += sunCol * (pow(s, 900.0) * 1.2 + pow(s, 24.0) * 0.28 + pow(s, 4.0) * 0.08); gl_FragColor = vec4(c, 1.0); }' })));

  // ------------------------------------------------------------------ seasonal particles (petals, fireflies, leaves, snow)
  const dotTex = (() => { const c = document.createElement('canvas'); c.width = c.height = 64; const g = c.getContext('2d'); const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.45, 'rgba(255,255,255,0.85)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 64, 64); const t = new THREE.CanvasTexture(c); return t; })();
  const PN = 600, pPos = new Float32Array(PN * 3), pPh = new Float32Array(PN);
  for (let i = 0; i < PN; i++) { pPos[i * 3] = (Math.random() - 0.5) * 34; pPos[i * 3 + 1] = Math.random() * 12; pPos[i * 3 + 2] = (Math.random() - 0.5) * 34; pPh[i] = Math.random() * 6.28; }
  const pGeo = new THREE.BufferGeometry(); pGeo.setAttribute('position', new THREE.BufferAttribute(pPos, 3));
  const pMat = new THREE.PointsMaterial({ size: 0.11, map: dotTex, transparent: true, depthWrite: false, color: 0xffffff, opacity: 0 });
  const particles = new THREE.Points(pGeo, pMat); particles.frustumCulled = false; scene.add(particles);
  const PART = { spring: { col: 0xffc4d6, size: 0.1, fall: 0.35, drift: 0.5, op: 0.85 }, summer: { col: 0xfff1a0, size: 0.09, fall: -0.02, drift: 0.25, op: 0 }, autumn: { col: 0xe8923c, size: 0.12, fall: 0.5, drift: 0.7, op: 0.85 }, winter: { col: 0xffffff, size: 0.09, fall: 0.6, drift: 0.3, op: 0.9 } };

  // ------------------------------------------------------------------ post-processing
  const composer = new EffectComposer(renderer);
  composer.setPixelRatio(renderer.getPixelRatio());
  composer.addPass(new RenderPass(scene, camera));
  let gtao = null;
  try { gtao = new GTAOPass(scene, camera, innerWidth, innerHeight); gtao.blendIntensity = 0.85; gtao.updateGtaoMaterial({ radius: 0.5, distanceExponent: 1.5, thickness: 1.0, scale: 1.2 }); composer.addPass(gtao); gtao.enabled = quality === 'high'; } catch (e) { gtao = null; }
  const bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth, innerHeight), 0.35, 0.6, 0.86); composer.addPass(bloom);
  const tilt = new ShaderPass({
    uniforms: { tDiffuse: { value: null }, res: { value: new THREE.Vector2(innerWidth, innerHeight) }, focus: { value: 0.52 }, band: { value: 0.3 }, strength: { value: 1.9 }, warmth: { value: 0.03 } },
    vertexShader: 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
    fragmentShader: `uniform sampler2D tDiffuse; uniform vec2 res; uniform float focus, band, strength, warmth; varying vec2 vUv;
      void main(){ float d = max(0.0, abs(vUv.y - focus) - band) / (1.0 - band); float r = d * strength; vec4 c = vec4(0.0); float tot = 0.0;
        for (int i = -4; i <= 4; i++) for (int j = -4; j <= 4; j++) { vec2 o = vec2(float(i), float(j)) * r / res * 1.6; float w = 1.0 - length(vec2(i,j))/6.0; if (w <= 0.0) continue; c += texture2D(tDiffuse, vUv + o) * w; tot += w; }
        c /= tot; c.rgb += vec3(warmth, warmth*0.4, -warmth*0.6); float v = smoothstep(1.15, 0.35, length(vUv - 0.5)); c.rgb *= mix(0.86, 1.0, v); gl_FragColor = c; }` });
  composer.addPass(tilt); composer.addPass(new OutputPass());

  // ------------------------------------------------------------------ buildings from the simulation
  const inst = new Map();
  let structureDirty = true;
  const groundY = k => tileTops[k] ?? 0.6;
  function addBuilding(b, animate) {
    const k = CI.key(b.q, b.r), p = hexPos(b.q, b.r);
    const ctx = { act: 0, ph: rnd() * 6 };
    OWNER = 'b' + b.id; const model = makeModel(b.type, b, ctx); OWNER = null;
    const base = noScale(b.type) ? 1 : 1.3;
    model.rotation.y = rotFor(b.type, b.q, b.r); model.scale.setScalar(base);
    const root = new THREE.Group(); root.position.set(p.x, groundY(k), p.z); root.add(model); world.add(root);
    const e = { id: b.id, b, type: b.type, q: b.q, r: b.r, k, root, model, ctx, base, done: b.done, progress: b.done ? 1 : 0, popT: -1, dropT: animate ? 0 : -1, dustT: 0, scaffold: null, prod: 0, dying: -1 };
    if (!b.done) { e.scaffold = scaffold(); e.scaffold.rotation.y = model.rotation.y; root.add(e.scaffold); }
    root.traverse(o => { o.userData.bid = b.id; });
    setDecor(k, false); inst.set(b.id, e); structureDirty = true;
    return e;
  }
  function removeBuilding(e) {
    world.remove(e.root); e.root.traverse(o => { if (o.geometry) o.geometry.dispose(); });
    dropOwner('b' + e.id); inst.delete(e.id); setDecor(e.k, true); structureDirty = true;
  }

  // ------------------------------------------------------------------ effects
  const fx = [];
  const sparkMat = new THREE.MeshBasicMaterial({ color: 0xffe08a, transparent: true });
  const dustMat = new THREE.MeshStandardMaterial({ color: 0xf1e6d2, transparent: true, opacity: 0.8, flatShading: true });
  function burst(pos, n = 14) {
    for (let i = 0; i < n; i++) { const m = new THREE.Mesh(new THREE.TetrahedronGeometry(0.05 + Math.random() * 0.04), sparkMat.clone()); m.position.copy(pos); scene.add(m);
      const a = Math.random() * Math.PI * 2, v = 1.2 + Math.random() * 1.4; fx.push({ o: m, t: 0, life: 0.9 + Math.random() * 0.4, v: new THREE.Vector3(Math.cos(a) * v, 2.2 + Math.random() * 1.6, Math.sin(a) * v), g: -5, spin: 8 }); }
    const ring = new THREE.Mesh(hexRingGeo(0.95, 0.82), new THREE.MeshBasicMaterial({ color: 0xfff4c2, transparent: true, side: THREE.DoubleSide, depthWrite: false })); ring.position.set(pos.x, pos.y - 0.25, pos.z); scene.add(ring);
    fx.push({ o: ring, t: 0, life: 0.8, ring: true });
  }
  function dust(pos, n = 5, spread = 0.5) {
    for (let i = 0; i < n; i++) { const m = new THREE.Mesh(new THREE.IcosahedronGeometry(0.06 + Math.random() * 0.06, 0), dustMat.clone()); m.position.set(pos.x + (Math.random() - 0.5) * spread, pos.y + 0.05, pos.z + (Math.random() - 0.5) * spread); scene.add(m);
      fx.push({ o: m, t: 0, life: 1.1 + Math.random() * 0.6, v: new THREE.Vector3((Math.random() - 0.5) * 0.5, 0.35 + Math.random() * 0.3, (Math.random() - 0.5) * 0.5), g: 0, grow: 1.6 }); }
  }
  const floatTexCache = new Map();
  function floatTex(icon, text, col) {
    const key = icon + '|' + text + '|' + col; if (floatTexCache.has(key)) return floatTexCache.get(key);
    const cv = document.createElement('canvas'); cv.width = 256; cv.height = 96; const g = cv.getContext('2d');
    g.font = '600 52px Outfit, Nunito, sans-serif'; const tw = text ? g.measureText(text).width : 0; const w = 76 + (text ? tw + 14 : 0), x0 = (256 - w) / 2;
    g.fillStyle = 'rgba(255,253,248,0.94)'; const r = 40; g.beginPath(); g.roundRect ? g.roundRect(x0, 8, w, 80, r) : g.rect(x0, 8, w, 80); g.fill();
    const img = icons[icon]; if (img && img.complete) g.drawImage(img, x0 + 8, 12, 72, 72);
    if (text) { g.fillStyle = col || '#2a2e3a'; g.textBaseline = 'middle'; g.fillText(text, x0 + 80, 50); }
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; floatTexCache.set(key, t); return t;
  }
  function floatIcon(pos, icon, text, col, big = false) {
    const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: floatTex(icon, text, col), transparent: true, depthTest: false, depthWrite: false, toneMapped: false }));
    const s = big ? 1.25 : 0.9; sp.scale.set(s * 256 / 96 * 0.4, s * 0.4, 1); sp.position.copy(pos); sp.renderOrder = 10; scene.add(sp);
    fx.push({ o: sp, t: 0, life: 2.0, float: true, y0: pos.y });
  }
  function updateFx(dt) {
    for (let i = fx.length - 1; i >= 0; i--) {
      const f = fx[i]; f.t += dt; const k = f.t / f.life;
      if (k >= 1) { scene.remove(f.o); f.o.geometry && f.o.geometry !== undefined && !f.o.isSprite && f.o.geometry.dispose(); f.o.material.dispose(); fx.splice(i, 1); continue; }
      if (f.float) { f.o.position.y = f.y0 + ease(Math.min(1, k * 1.4)) * 0.9; f.o.material.opacity = k < 0.15 ? k / 0.15 : k > 0.7 ? (1 - k) / 0.3 : 1; }
      else if (f.ring) { const s = 1 + k * 0.9; f.o.scale.set(s, 1, s); f.o.material.opacity = 0.9 * (1 - k); }
      else { f.v.y += f.g * dt; f.o.position.addScaledVector(f.v, dt); if (f.spin) { f.o.rotation.x += dt * f.spin; f.o.rotation.y += dt * f.spin; } if (f.grow) f.o.scale.setScalar(1 + k * f.grow); f.o.material.opacity = (f.grow ? 0.7 : 1) * (1 - k); }
    }
  }

  // ------------------------------------------------------------------ Sprigs
  const SPRIG_MAX = 34;
  const sprigBody = new THREE.SphereGeometry(0.09, 10, 8); sprigBody.scale(1, 1.25, 1);
  const sprigMat = new THREE.MeshStandardMaterial({ color: C.sprig, emissive: new THREE.Color(0xffe7a8), emissiveIntensity: 0.2, roughness: 0.6 });
  const leafGeo = new THREE.ConeGeometry(0.035, 0.12, 4); leafGeo.translate(0, 0.06, 0);
  const eyeGeo = new THREE.SphereGeometry(0.012, 6, 4), eyeMat = new THREE.MeshBasicMaterial({ color: 0x2a2e3a });
  const haloMat = new THREE.SpriteMaterial({ map: dotTex, color: 0xffd98a, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending });
  const GOOD_COL = { fish: 0x5aa7d8, wheat: 0xe3b23c, flour: 0xe8dcc2, bread: 0xc98a4e, logs: 0x9c6b45, planks: 0xe2c08f };
  const sprigs = [];
  const blobGeo = new THREE.CircleGeometry(0.1, 16).rotateX(-Math.PI / 2);
  const blobMat = new THREE.MeshBasicMaterial({ color: 0x2a3a2a, transparent: true, opacity: 0.28, depthWrite: false });
  function makeSprig() {
    const g = new THREE.Group();
    g.add(at(mesh(sprigBody, sprigMat, false, false), 0, 0.11, 0));
    const leaf = mesh(leafGeo, mat(C.sprigLeaf), false, false); leaf.position.set(0, 0.22, 0); leaf.rotation.z = -0.5; g.add(leaf);
    for (const x of [-0.035, 0.035]) g.add(at(new THREE.Mesh(eyeGeo, eyeMat), x, 0.13, 0.08));
    const crate = mesh(new THREE.BoxGeometry(0.08, 0.06, 0.08), new THREE.MeshStandardMaterial({ color: 0xffffff, flatShading: true })); crate.position.y = 0.29; crate.visible = false; crate.castShadow = false; g.add(crate);
    const shadow = new THREE.Mesh(blobGeo, blobMat); shadow.renderOrder = 1; world.add(shadow);
    const halo = new THREE.Sprite(haloMat); halo.scale.setScalar(0.5); halo.position.y = 0.13; g.add(halo);
    g.scale.setScalar(0); world.add(g);
    return { g, leaf, crate, shadow, pos: new THREE.Vector3(), path: null, s: 0, len: 0, state: 'in', at: null, tile: null, wait: 0, vis: 0, visT: 0, o: Math.random() * 0.06, ph: Math.random() * 6, role: null, goal: null, field: null };
  }
  let roleSig = '';
  function assignRoles(st) {
    const done = st.buildings.filter(b => b.done);
    const houses = done.filter(b => b.type === 'house');
    const wh = done.find(b => b.type === 'warehouse');
    const slots = []; for (const b of [...st.buildings].sort((a, b) => a.id - b.id)) for (let i = 0; i < (b.assigned || 0); i++) slots.push(b);
    const N = Math.min(SPRIG_MAX, Math.max(0, Math.floor(st.pop))), lab = CI.labour(st);
    const sig = N + '|' + houses.map(h => h.id).join(',') + '|' + slots.map(b => b.id).join(',') + '|' + (wh ? wh.id : '');
    if (sig === roleSig) return; roleSig = sig;
    while (sprigs.length < N) sprigs.push(makeSprig());
    while (sprigs.length > N) { const s = sprigs.pop(); s.dying = 0; dyingSprigs.push(s); }
    const carriers = new Set();
    sprigs.forEach((s, j) => {
      const pi = Math.floor(j * st.pop / Math.max(1, N));
      const home = houses[Math.floor(pi / 5) % Math.max(1, houses.length)] || wh || done[0];
      const job = slots[pi] || null;
      const outGood = job && CI.BUILDINGS[job.type].out ? Object.keys(CI.BUILDINGS[job.type].out)[0] : null;
      const carrier = !!(job && outGood && wh && !carriers.has(job.id) && job.type !== 'warehouse'); if (carrier) carriers.add(job.id);
      const kind = job ? 'work' : pi < lab ? 'seek' : 'home';
      s.role = { kind, home: home ? CI.key(home.q, home.r) : null, job: job ? CI.key(job.q, job.r) : null, jobType: job ? job.type : null, jobId: job ? job.id : null, carrier, good: outGood, wh: wh ? CI.key(wh.q, wh.r) : null, owl: j % 9 === 4, stroll: j % 3 === 0 };
      if (!s.tile) { s.tile = s.role.home; s.at = 'home'; s.state = 'in'; s.vis = 0; const c = cornerPos(s.tile, j); if (c) s.pos.copy(c); }
    });
  }
  const dyingSprigs = [];
  function cornerPos(k, i = 0) { const ks = cornersOfTile[k]; if (!ks) { const t = terrain[k]; if (!t) return null; const p = hexPos(t.q, t.r); return new THREE.Vector3(p.x, groundY(k), p.z); } const c = corners.get(ks[(i * 7 + 2) % 6]); return new THREE.Vector3(c.x, c.y, c.z); }
  const villageTiles = () => [...inst.values()].filter(e => e.done && e.dying < 0).map(e => e.k);
  function walk(s, toK, goal) {
    let pts = s.tile && toK ? lanePath(s.tile, toK) : null;
    if (!pts || pts.length < 1) { const c = cornerPos(toK || s.tile, sprigs.indexOf(s)); pts = [c || s.pos.clone()]; }
    pts = [s.pos.clone(), ...pts];
    let len = 0; const seg = []; for (let i = 1; i < pts.length; i++) { const d = pts[i - 1].distanceTo(pts[i]); seg.push(d); len += d; }
    s.path = pts; s.seg = seg; s.len = len; s.s = 0; s.state = 'walk'; s.goal = goal; s.destTile = toK || s.tile;
  }
  function samplePath(s) {
    let d = s.s, i = 0; while (i < s.seg.length && d > s.seg[i]) { d -= s.seg[i]; i++; }
    if (i >= s.seg.length) return s.path[s.path.length - 1].clone();
    return s.path[i].clone().lerp(s.path[i + 1], s.seg[i] ? d / s.seg[i] : 1);
  }
  function wantOf(s, dayF) {
    const work = dayF >= 0.03 + s.o && dayF < 0.64 + s.o;
    if (work) return s.role.kind === 'work' ? 'job' : s.role.kind === 'seek' || s.role.stroll ? 'wander' : 'home';
    if (s.role.owl && dayF >= 0.64 && dayF < 0.82) return 'wander';
    return 'home';
  }
  function updateSprigs(dt, gdt, dayF, t) {
    const vt = villageTiles();
    for (let j = 0; j < sprigs.length; j++) {
      const s = sprigs[j]; if (!s.role) continue;
      const want = wantOf(s, dayF);
      const move = gdt * 0.55;
      if (s.state === 'walk') {
        s.s += move; const p = samplePath(s); const dir = p.clone().sub(s.pos); dir.y = 0;
        if (dir.lengthSq() > 1e-6) s.g.rotation.y = Math.atan2(dir.x, dir.z);
        s.pos.copy(p); s.visT = 1;
        if (s.s >= s.len) { s.tile = s.destTile; arrive(s, want, vt); }
      } else if (s.state === 'in') {
        s.visT = 0;
        if (gdt > 0) {
          const placeOk = (s.at === 'home' && want === 'home' && s.tile === s.role.home) || (s.at === 'job' && want === 'job' && s.tile === s.role.job);
          if (!placeOk) leaveFor(s, want, vt);
          else if (s.at === 'job' && s.role.carrier && s.role.wh) { s.wait -= gdt; if (s.wait <= 0) { const e = inst.get(s.role.jobId); if (e && e.ctx.act > 0.2) { s.crate.visible = true; s.crate.material.color.setHex(GOOD_COL[s.role.good] || 0xffffff); walk(s, s.role.wh, 'wh'); } else s.wait = 3; } }
        }
      } else if (s.state === 'wait') {
        s.visT = 1; s.wait -= gdt;
        if (want !== 'wander' && gdt > 0) leaveFor(s, want, vt);
        else if (s.wait <= 0 && gdt > 0) walk(s, wanderTile(s, vt), 'wander');
      } else if (s.state === 'field') {
        s.visT = 1;
        if (want !== 'job' || s.tile !== s.role.job) { if (gdt > 0) leaveFor(s, want, vt); }
        else if (gdt > 0) {
          if (!s.field || s.pos.distanceTo(s.field) < 0.03) { s.wait -= gdt; if (s.wait <= 0) { const tt = terrain[s.tile]; const c = hexPos(tt.q, tt.r); const a = Math.random() * 6.28, r = Math.random() * 0.55; s.field = new THREE.Vector3(c.x + Math.cos(a) * r, groundY(s.tile), c.z + Math.sin(a) * r); s.wait = 1 + Math.random() * 3; } }
          else { const d = s.field.clone().sub(s.pos); const L = d.length(); const st2 = Math.min(L, move * 0.6); d.normalize(); s.pos.addScaledVector(d, st2); s.g.rotation.y = Math.atan2(d.x, d.z); }
        }
      }
      s.vis += (s.visT - s.vis) * Math.min(1, dt * 6);
      const bob = s.state === 'walk' && gdt > 0 ? Math.abs(Math.sin(t * 9 + s.ph)) * 0.05 : (s.state === 'field' ? Math.abs(Math.sin(t * 4 + s.ph)) * 0.02 : 0);
      s.g.position.set(s.pos.x, s.pos.y + bob, s.pos.z);
      s.shadow.position.set(s.pos.x, s.pos.y + 0.012, s.pos.z); s.shadow.scale.setScalar(Math.max(0.01, s.vis * (1 - bob * 2.5)));
      s.shadow.visible = s.g.visible; s.shadow.material.opacity = 0.28 * (1 - night * 0.6);
      s.g.scale.setScalar(1.45 * s.vis); s.g.visible = s.vis > 0.02;
      s.leaf.rotation.z = -0.5 + Math.sin(t * 6 + s.ph) * 0.12;
    }
    for (let i = dyingSprigs.length - 1; i >= 0; i--) { const s = dyingSprigs[i]; s.dying += dt; s.g.scale.setScalar(Math.max(0, 1.45 * s.vis * (1 - s.dying / 0.6))); s.shadow.scale.setScalar(Math.max(0.01, 1 - s.dying / 0.6)); if (s.dying > 0.6) { world.remove(s.g); world.remove(s.shadow); dyingSprigs.splice(i, 1); } }
  }
  function leaveFor(s, want, vt) {
    if (want === 'home') walk(s, s.role.home, 'home');
    else if (want === 'job') walk(s, s.role.job, 'job');
    else walk(s, wanderTile(s, vt), 'wander');
  }
  // job seekers hang around the warehouse; strollers stay near home
  function wanderTile(s, vt) {
    if (s.role.kind === 'seek' && s.role.wh && Math.random() < 0.6) return s.role.wh;
    if (s.role.kind === 'home' && s.role.home) { const h = terrain[s.role.home]; const near = vt.filter(k => CI.hexDist(terrain[k], h) <= 2); if (near.length) return near[Math.floor(Math.random() * near.length)]; }
    return vt[Math.floor(Math.random() * vt.length)] || s.tile;
  }
  function arrive(s, want, vt) {
    if (s.goal === 'wh') { s.crate.visible = false; s.goal = null; walk(s, s.role.job, 'job'); return; }
    if (s.goal === 'home') { s.state = 'in'; s.at = 'home'; return; }
    if (s.goal === 'job') {
      if (s.role.jobType === 'farm' || s.role.jobType === 'woodcutter') { s.state = 'field'; s.at = 'job'; s.field = null; s.wait = 0; return; }
      s.state = 'in'; s.at = 'job'; s.wait = 3 + Math.random() * 6; return;
    }
    s.state = 'wait'; s.at = 'out'; s.wait = 2 + Math.random() * 5;
  }

  // ------------------------------------------------------------------ ships at sea
  const sailing = new Map();
  function shipBoat() { const b = boat(1.7, true); b.traverse(o => { o.castShadow = true; }); scene.add(b); return { b, wakeT: 0 }; }
  // a ship leaves the dock, swings round the island at sea and ends at the clan's shore
  const routeCache = new Map();
  function routeFor(de, clan) {
    const key = de.id + clan; if (routeCache.has(key)) return routeCache.get(key);
    const dir = de.model.userData.seaDir, c0 = hexPos(de.q, de.r), R = 15.5;
    const start = new THREE.Vector3(c0.x + dir.x * 1.9, 0.1, c0.z + dir.z * 1.9);
    let s1 = start.clone().addScaledVector(dir, 3); if (Math.hypot(s1.x, s1.z) < R) s1.setLength(R); s1.y = 0.1;
    const cp = CLAN_POS[clan], end = cp.clone(); end.y = 0.1; const back = start.clone().sub(end); back.y = 0; end.addScaledVector(back.normalize(), 7.2);
    const pts = [start, s1];
    let a1 = Math.atan2(s1.z, s1.x); const a2 = Math.atan2(end.z, end.x); let da = a2 - a1; while (da > Math.PI) da -= 2 * Math.PI; while (da < -Math.PI) da += 2 * Math.PI;
    const steps = Math.floor(Math.abs(da) / 0.35); for (let i = 1; i < steps; i++) { const a = a1 + da * i / steps; pts.push(new THREE.Vector3(Math.cos(a) * R, 0.1, Math.sin(a) * R)); }
    const lastR = pts[pts.length - 1]; if (lastR.distanceTo(end) > 4) pts.push(lastR.clone().lerp(end, 0.5));
    pts.push(end);
    const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal', 0.5); routeCache.set(key, curve); return curve;
  }
  const routeDots = new THREE.Group(); routeDots.visible = false; scene.add(routeDots);
  const dotGeo = new THREE.SphereGeometry(0.16, 8, 6), dotMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.92 });
  function rebuildRouteDots() {
    while (routeDots.children.length) routeDots.remove(routeDots.children[0]);
    const de = [...inst.values()].find(e => e.type === 'dock' && e.done && e.dying < 0); if (!de) return;
    for (const clan of ['reed', 'herons']) { const c = routeFor(de, clan), L = c.getLength(), N = Math.floor(L / 1.25);
      for (let i = 2; i < N; i++) { const pt = c.getPointAt(i / N); const d = new THREE.Mesh(dotGeo, dotMat); d.scale.y = 0.35; d.position.set(pt.x, 0.32, pt.z); routeDots.add(d); } }
  }
  function updateShips(st, frac, dt, t) {
    const used = new Set();
    st.ships.forEach((s, i) => {
      const de = inst.get(s.dock); if (!de) return;
      const moored = de.model.userData.moored; if (!moored) return;
      if (s.state === 'home' || !s.trip) { moored.visible = true; return; }
      moored.visible = false; used.add(i);
      let o = sailing.get(i); if (!o) { o = shipBoat(); sailing.set(i, o); }
      const tr = s.trip, travel = tr.returnAt - tr.arriveAt, depart = tr.arriveAt - travel, now = st.tick + frac;
      let k = s.state === 'out' ? (now - depart) / travel : 1 - (now - tr.arriveAt) / travel; k = clamp(k, 0, 1);
      const curve = routeFor(de, tr.clan);
      const kk = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2; // ease in and out of port
      const p = curve.getPointAt(kk), tg = curve.getTangentAt(kk); if (s.state === 'back') tg.negate();
      o.b.position.set(p.x, 0.12 + Math.sin(t * 1.3 + i) * 0.04, p.z);
      o.b.rotation.set(0, Math.atan2(-tg.z, tg.x), Math.sin(t * 1.1 + i) * 0.05);
      o.b.visible = true;
      o.wakeT += dt; if (o.wakeT > 0.25 && o.b.visible && kk > 0.02 && kk < 0.97) { o.wakeT = 0;
        const w = new THREE.Mesh(new THREE.CircleGeometry(0.22, 8).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.55, depthWrite: false }));
        w.position.set(p.x - tg.x * 0.7, 0.16, p.z - tg.z * 0.7); scene.add(w); fx.push({ o: w, t: 0, life: 2.2, v: new THREE.Vector3(0, 0, 0), g: 0, grow: 2.2 }); }
    });
    for (const [i, o] of sailing) if (!used.has(i)) { scene.remove(o.b); sailing.delete(i); }
  }

  // ------------------------------------------------------------------ time of day + seasons
  let tod = 0.42, night = 0, seasonA = 'summer', seasonB = 'summer', seasonK = 1;
  const keyCols = [
    [0.00, 0x2c3a6b, 0x3f5c9a, 0x8aa0d8, 0.25, 0xa9b8ff], [0.20, 0xf2a46b, 0xfbd0a4, 0xf6c6a0, 0.9, 0xffb47a],
    [0.30, 0xbfe2f5, 0xf2f6ec, 0xe6f3f7, 1.15, 0xfff0d8], [0.50, 0x8cc6e8, 0xe6f3f7, 0xdcedf4, 1.3, 0xfff6e6],
    [0.70, 0xf3c38a, 0xfde4c2, 0xf5dfc4, 1.05, 0xffc888], [0.80, 0xd47f7a, 0x7b6fa8, 0xb796b8, 0.55, 0xff9a6a],
    [0.90, 0x2c3a6b, 0x3f5c9a, 0x8aa0d8, 0.25, 0xa9b8ff], [1.00, 0x2c3a6b, 0x3f5c9a, 0x8aa0d8, 0.25, 0xa9b8ff]];
  function sampleKeys(t) { let i = 0; while (i < keyCols.length - 2 && keyCols[i + 1][0] < t) i++; const a = keyCols[i], b = keyCols[i + 1]; const f = (t - a[0]) / Math.max(1e-6, b[0] - a[0]);
    return { top: lerpColor(a[1], b[1], f), bottom: lerpColor(a[2], b[2], f), light: a[4] + (b[4] - a[4]) * f, sun: lerpColor(a[5], b[5], f) }; }
  function applyTime() {
    const k = sampleKeys(tod);
    skyUniforms.top.value.copy(k.top); skyUniforms.bottom.value.copy(k.bottom); waterUniforms.uTint.value.copy(k.top); waterUniforms.uHorizon.value.copy(k.bottom);
    for (const r of ridges) r.m.color.copy(lerpColor(k.top.getHex(), k.bottom.getHex(), 0.35)).multiplyScalar(0.8).lerp(k.bottom, r.depth);
    scene.fog.color.copy(k.bottom);
    const ang = (tod - 0.25) * Math.PI * 2, el = Math.max(0.15, Math.sin(ang));
    sun.position.set(Math.cos(ang) * 45, 8 + el * 38, 26); sun.color.copy(k.sun); sun.intensity = 2.6 * k.light;
    skyUniforms.sunDir.value.copy(sun.position).normalize(); skyUniforms.sunCol.value.copy(k.sun).multiplyScalar(Math.min(1, k.light));
    waterUniforms.uSunDir.value.copy(sun.position).normalize(); waterUniforms.uSunCol.value.copy(k.sun).multiplyScalar(Math.min(1.2, k.light));
    hemi.intensity = 0.45 + 0.55 * k.light; hemi.color.copy(lerpColor(0x9fb4e6, 0xdff2ff, Math.min(1, k.light)));
    fill.intensity = 0.25 + 0.15 * (1 - k.light);
    night = 1 - clamp((k.light - 0.25) / 0.7, 0, 1);
    for (const w of reg.windows) w.m.emissiveIntensity = 0.15 + 2.0 * night;
    haloMat.opacity = 0.32 * night; sprigMat.emissiveIntensity = 0.15 + 0.22 * night;
    waterUniforms.uLight.value = clamp((k.light - 0.2) / 1.0, 0, 1); riverUniforms.uLight.value = waterUniforms.uLight.value;
    bloom.strength = 0.18 + 0.32 * night; renderer.toneMappingExposure = 0.95 + 0.25 * night;
  }
  const tmpC = new THREE.Color();
  function paintSeason() {
    const A = SEASON[seasonA], B = SEASON[seasonB], k = ease(seasonK);
    for (const l of reg.leaf) l.m.color.copy(tmpC.setHex(A.leaf[l.i])).lerp(new THREE.Color(B.leaf[l.i]), k);
    const wheatH = A.wheatH + (B.wheatH - A.wheatH) * k;
    for (const w of reg.wheat) { w.mat.color.setHex(A.wheat).lerp(new THREE.Color(B.wheat), k); w.h = wheatH; }
    const snow = A.snow + (B.snow - A.snow) * k;
    for (const s of reg.snow) { s.o.visible = snow > 0.05; s.o.scale.y = Math.max(0.01, snow); }
    const fl = A.flowers + (B.flowers - A.flowers) * k; springFlowers.visible = fl > 0.05; springFlowers.scale.y = Math.max(0.01, fl);
    for (const g of grassMeshes) {
      const a = g.userData.baseColor.clone().lerp(new THREE.Color(A.grass[0]), A.grass[1]);
      const b = g.userData.baseColor.clone().lerp(new THREE.Color(B.grass[0]), B.grass[1]);
      g.userData.seasonColor.copy(a.lerp(b, k)); if (!g.userData.tinted) g.material.color.copy(g.userData.seasonColor);
    }
    for (const a of reg.accent) { const ca = A.accent ?? a.orig, cb = B.accent ?? a.orig; a.m.color.setHex(ca).lerp(new THREE.Color(cb), k); }
    const P = PART[seasonA], Q = PART[seasonB];
    pMat.color.setHex(P.col).lerp(new THREE.Color(Q.col), k); pMat.size = P.size + (Q.size - P.size) * k;
    partOp = P.op + (Q.op - P.op) * k; partFall = P.fall + (Q.fall - P.fall) * k; partDrift = P.drift + (Q.drift - P.drift) * k; partFireflies = (seasonB === 'summer' ? k : 0) + (seasonA === 'summer' ? 1 - k : 0);
  }
  let partOp = 0, partFall = 0, partDrift = 0, partFireflies = 0;
  function updateParticles(dt, t) {
    const pos = pGeo.attributes.position.array;
    for (let i = 0; i < PN; i++) {
      const j = i * 3; pos[j + 1] -= partFall * dt * (0.7 + (i % 5) * 0.12);
      pos[j] += Math.sin(t * 0.7 + pPh[i]) * partDrift * dt; pos[j + 2] += Math.cos(t * 0.5 + pPh[i]) * partDrift * 0.6 * dt;
      if (partFireflies > 0.5) pos[j + 1] += Math.sin(t * 1.3 + pPh[i]) * 0.15 * dt;
      if (pos[j + 1] < 0.2) pos[j + 1] += 11.5; if (pos[j + 1] > 12) pos[j + 1] -= 11.5;
      if (pos[j] > 17) pos[j] -= 34; if (pos[j] < -17) pos[j] += 34; if (pos[j + 2] > 17) pos[j + 2] -= 34; if (pos[j + 2] < -17) pos[j + 2] += 34;
    }
    pGeo.attributes.position.needsUpdate = true;
    // fireflies glow at summer nights only
    pMat.opacity = partOp + partFireflies * night * 0.9;
    if (partFireflies > 0.5) pMat.size = 0.07 + 0.03 * Math.sin(t * 3);
  }

  // ------------------------------------------------------------------ overlays: placement, hover, selection, reach
  const overlay = new THREE.Group(); world.add(overlay);
  let placing = null; // { type, effs: Map(k -> eff), lines }
  const labelTex = new Map();
  function labelTexture(eff) {
    if (labelTex.has(eff)) return labelTex.get(eff);
    const cv = document.createElement('canvas'); cv.width = 256; cv.height = 112; const g = cv.getContext('2d');
    const rr = (x, y0, w, h, r) => { g.beginPath(); g.moveTo(x + r, y0); g.arcTo(x + w, y0, x + w, y0 + h, r); g.arcTo(x + w, y0 + h, x, y0 + h, r); g.arcTo(x, y0 + h, x, y0, r); g.arcTo(x, y0, x + w, y0, r); g.closePath(); };
    g.fillStyle = 'rgba(0,0,0,0.18)'; rr(10, 14, 236, 92, 46); g.fill(); g.fillStyle = EFF_CSS(eff); rr(8, 6, 240, 92, 46); g.fill();
    g.strokeStyle = 'rgba(255,255,255,0.9)'; g.lineWidth = 5; rr(10, 8, 236, 88, 44); g.stroke();
    g.fillStyle = '#fff'; g.font = '600 58px Outfit, Nunito, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(eff + '%', 128, 54);
    const tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 8;
    const m = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, toneMapped: false });
    labelTex.set(eff, m); return m;
  }
  const labelGeo = new THREE.PlaneGeometry(0.86, 0.38);
  const labels = new Map();
  let ghost = null, ghostTile = null, hoverTile = null;
  function tint(k, col, amt, emis = 0.06) {
    const m = tileTopMesh[k]; if (!m || !m.userData.seasonColor) return;
    if (!m.userData.own) { m.material = m.material.clone(); m.userData.own = true; }
    m.userData.tinted = true; m.material.color.copy(m.userData.seasonColor).lerp(new THREE.Color(col), amt);
    m.material.emissive = new THREE.Color(col); m.material.emissiveIntensity = emis;
  }
  function untint(k) { const m = tileTopMesh[k]; if (!m || !m.userData.tinted) return; m.userData.tinted = false; m.material.color.copy(m.userData.seasonColor); m.material.emissiveIntensity = 0; }
  function clearPlacement() {
    if (!placing) return;
    for (const k of placing.effs.keys()) untint(k);
    if (ghostTile) untint(ghostTile);
    for (const l of labels.values()) overlay.remove(l); labels.clear();
    while (overlay.children.length) overlay.remove(overlay.children[0]);
    if (ghost) { world.remove(ghost); dropOwner('ghost'); ghost = null; }
    placing = null; ghostTile = null;
  }
  function setPlacement(type, effs) {
    clearPlacement(); if (!type) return;
    placing = { type, effs };
    for (const [k, eff] of effs) { tint(k, EFF_COL(eff), eff >= 95 ? 0.5 : 0.38, eff >= 95 ? 0.1 : 0.04);
      const t = terrain[k], p = hexPos(t.q, t.r); const ln = new THREE.Line(HEX_LINE, new THREE.LineBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.85 })); ln.position.set(p.x, tileTops[k] + 0.072, p.z); overlay.add(ln); }
    OWNER = 'ghost'; const ctx = { act: 1, ph: 0 };
    ghost = makeModel(type, { id: 0, q: 0, r: 0, type }, ctx); OWNER = null;
    ghost.traverse(c => { if (c.isMesh) { c.material = c.material.clone(); c.material.transparent = true; c.material.opacity = 0.72; c.material.depthWrite = true; if (c.material.emissive) { c.material.emissive = new THREE.Color(0xffffff); c.material.emissiveIntensity = 0.14; } c.castShadow = false; } });
    ghost.visible = false; world.add(ghost);
  }
  function setGhost(k, valid) {
    if (!placing) return;
    if (ghostTile && ghostTile !== k) { const eff = placing.effs.get(ghostTile); if (eff != null) tint(ghostTile, EFF_COL(eff), eff >= 95 ? 0.5 : 0.38, eff >= 95 ? 0.1 : 0.04); else untint(ghostTile); }
    ghostTile = k;
    if (!k) { ghost.visible = false; updateLabels(null); return; }
    const t = terrain[k], p = hexPos(t.q, t.r);
    if (placing.type === 'dock') { world.remove(ghost); dropOwner('ghost'); OWNER = 'ghost'; ghost = makeModel('dock', { q: t.q, r: t.r }, { act: 1 }); OWNER = null; ghost.traverse(c => { if (c.isMesh) { c.material = c.material.clone(); c.material.transparent = true; c.material.opacity = 0.72; c.castShadow = false; } }); world.add(ghost); }
    ghost.visible = true; ghost.position.set(p.x, tileTops[k], p.z);
    ghost.scale.setScalar(noScale(placing.type) ? 1 : 1.3); ghost.rotation.y = rotFor(placing.type, t.q, t.r);
    ghost.traverse(c => { if (c.isMesh && c.material.emissive) { c.material.emissive.setHex(valid ? 0xffffff : 0xff5a4a); c.material.emissiveIntensity = valid ? 0.14 : 0.35; } });
    tint(k, valid ? 0xffffff : 0xe0645a, valid ? 0.62 : 0.5, valid ? 0.25 : 0.12);
    updateLabels(k);
  }
  function updateLabels(center) {
    const want = new Set();
    if (center && placing) { const c = terrain[center]; for (const [k] of placing.effs) { const t = terrain[k]; if (CI.hexDist(t, c) <= 2) want.add(k); } }
    for (const [k, m] of labels) if (!want.has(k)) { overlay.remove(m); labels.delete(k); }
    for (const k of want) if (!labels.has(k)) { const eff = placing.effs.get(k); const t = terrain[k], p = hexPos(t.q, t.r);
      const m = new THREE.Mesh(labelGeo, labelTexture(eff)); m.rotation.order = 'YXZ'; m.position.set(p.x, tileTops[k] + 0.24, p.z); m.renderOrder = 3; m.userData.k = k; overlay.add(m); labels.set(k, m); }
  }
  // hover + selection rings
  const hoverRing = new THREE.Mesh(hexRingGeo(0.96, 0.88), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.7, side: THREE.DoubleSide, depthWrite: false })); hoverRing.visible = false; world.add(hoverRing);
  const selRing = new THREE.Mesh(hexRingGeo(0.97, 0.8), new THREE.MeshBasicMaterial({ color: 0xfff4c2, side: THREE.DoubleSide, transparent: true, opacity: 0.95, depthWrite: false })); selRing.visible = false; world.add(selRing);
  const selHalo = new THREE.Mesh(hexRingGeo(0.97, 0.8), new THREE.MeshBasicMaterial({ color: 0xf6ba48, side: THREE.DoubleSide, transparent: true, opacity: 0.35, depthWrite: false })); selHalo.visible = false; world.add(selHalo);
  const reachGroup = new THREE.Group(); world.add(reachGroup);
  let selected = null;
  function setHover(k) {
    hoverTile = k;
    if (!k || placing) { hoverRing.visible = false; return; }
    const t = terrain[k], p = hexPos(t.q, t.r); hoverRing.visible = true; hoverRing.position.set(p.x, tileTops[k] + 0.075, p.z);
  }
  function setSelected(id) {
    selected = id; while (reachGroup.children.length) reachGroup.remove(reachGroup.children[0]);
    const e = id != null ? inst.get(id) : null;
    if (!e) { selRing.visible = selHalo.visible = false; return; }
    const p = hexPos(e.q, e.r), y = tileTops[e.k] + 0.078;
    selRing.position.set(p.x, y, p.z); selHalo.position.set(p.x, y - 0.004, p.z); selRing.visible = selHalo.visible = true;
    if (e.type === 'warehouse') for (const t of land) if (CI.hexDist(t, e) <= CI.BUILDINGS.warehouse.reach && t.t !== 'river') { const tp = hexPos(t.q, t.r);
      const ln = new THREE.Line(HEX_LINE, new THREE.LineBasicMaterial({ color: 0xfff4c2, transparent: true, opacity: 0.7 })); ln.position.set(tp.x, tileTops[CI.key(t.q, t.r)] + 0.07, tp.z); reachGroup.add(ln); }
  }

  // ------------------------------------------------------------------ camera
  const HOME = { pos: new THREE.Vector3(-14, 12, 19), target: new THREE.Vector3(-0.5, 0, 0.6) };
  camera.position.copy(HOME.pos); controls.target.copy(HOME.target); controls.update();
  let camAnim = null, mapSaved = null;
  function flyTo(pos, target, dur = 1.2) { camAnim = { from: camera.position.clone(), fromT: controls.target.clone(), to: pos.clone(), toT: target.clone(), t: 0, dur }; }
  function focusTile(q, r, dist = 1) {
    const p = hexPos(q, r); const y = tileTops[CI.key(q, r)] || 0.6; const off = camera.position.clone().sub(controls.target); const L = Math.min(off.length(), 22 * dist); off.setLength(L);
    const tgt = new THREE.Vector3(p.x, y * 0.5, p.z); flyTo(tgt.clone().add(off), tgt, 0.9);
  }
  const keys = new Set();
  addEventListener('keydown', e => { if (e.target && /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return; keys.add(e.key.toLowerCase()); });
  addEventListener('keyup', e => keys.delete(e.key.toLowerCase()));
  addEventListener('blur', () => keys.clear());
  function keyPan(dt) {
    let x = 0, z = 0, rot = 0;
    if (keys.has('w') || keys.has('arrowup')) z -= 1; if (keys.has('s') || keys.has('arrowdown')) z += 1;
    if (keys.has('a') || keys.has('arrowleft')) x -= 1; if (keys.has('d') || keys.has('arrowright')) x += 1;
    if (keys.has('q')) rot += 1; if (keys.has('e')) rot -= 1;
    if (!x && !z && !rot) return; camAnim = null;
    const fwd = controls.target.clone().sub(camera.position); fwd.y = 0; fwd.normalize(); const right = new THREE.Vector3(-fwd.z, 0, fwd.x);
    const sp = 9 * dt * (camera.position.distanceTo(controls.target) / 24);
    const mv = right.multiplyScalar(x * sp).add(fwd.multiplyScalar(-z * sp)); camera.position.add(mv); controls.target.add(mv);
    if (rot) { const off = camera.position.clone().sub(controls.target); off.applyAxisAngle(new THREE.Vector3(0, 1, 0), rot * dt * 1.2); camera.position.copy(controls.target).add(off); }
  }

  // ------------------------------------------------------------------ picking
  const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
  function pick(clientX, clientY) {
    ndc.set(clientX / innerWidth * 2 - 1, -(clientY / innerHeight) * 2 + 1); ray.setFromCamera(ndc, camera);
    let bid = null, bd = 1e9;
    const roots = [...inst.values()].filter(e => e.dying < 0).map(e => e.root);
    const hb = ray.intersectObjects(roots, true).find(h => h.object.isMesh && h.object.visible);
    if (hb) { bid = hb.object.userData.bid; bd = hb.distance; }
    const ht = ray.intersectObjects(pickables, false)[0];
    if (ht && ht.distance < bd - 0.01) { const k = ht.object.userData.k; const b = [...inst.values()].find(e => e.k === k && e.dying < 0); return { k, q: terrain[k].q, r: terrain[k].r, bid: b ? b.id : null }; }
    if (bid != null) { const e = inst.get(bid); return { k: e.k, q: e.q, r: e.r, bid }; }
    return null;
  }
  function project(q, r, yOff = 0.6) {
    const p = hexPos(q, r); const v = new THREE.Vector3(p.x, (tileTops[CI.key(q, r)] || 0.6) + yOff, p.z); camera.updateMatrixWorld(); v.project(camera);
    return { x: (v.x * 0.5 + 0.5) * innerWidth, y: (-v.y * 0.5 + 0.5) * innerHeight, on: v.z < 1 && Math.abs(v.x) < 1.1 && Math.abs(v.y) < 1.1 };
  }

  // ------------------------------------------------------------------ thumbnails of building types (rendered with the real models)
  const thumbCache = new Map(); let thumbR = null;
  function thumbnail(type, w = 240, h = 160) {
    const key = type + w + 'x' + h; if (thumbCache.has(key)) return thumbCache.get(key);
    if (!thumbR) { thumbR = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true }); thumbR.setPixelRatio(1); }
    const r2 = thumbR; r2.setSize(w, h); r2.toneMapping = THREE.ACESFilmicToneMapping; r2.toneMappingExposure = 1.05; r2.outputColorSpace = THREE.SRGBColorSpace; r2.shadowMap.enabled = true; r2.shadowMap.type = THREE.PCFSoftShadowMap;
    const sc = new THREE.Scene();
    sc.add(new THREE.HemisphereLight(0xfff2dd, 0xb59a74, 1.0));
    const dl = new THREE.DirectionalLight(0xffd9a8, 2.6); dl.position.set(-4, 6, 4); dl.castShadow = true; dl.shadow.mapSize.set(1024, 1024); Object.assign(dl.shadow.camera, { left: -3, right: 3, top: 3, bottom: -3 }); sc.add(dl);
    const coast = type === 'dock' || type === 'fishing';
    const tileM = mesh(hexPrism(0.975, 0.5, 0.05), new THREE.MeshStandardMaterial({ color: type === 'woodcutter' ? C.forestFloor : coast ? lerpColor(C.grassRich, C.sand, 0.35) : 0x7fbf5a, roughness: 0.95, flatShading: true }), false, true); tileM.position.y = -0.5; sc.add(tileM);
    const side = mesh(hexPrism(0.985, 0.6, 0.05), mat(coast ? C.sand : 0xd8ae7e), false, true); side.position.y = -1.08; sc.add(side);
    if (coast) { const wa = new THREE.Mesh(new THREE.CircleGeometry(3.2, 24).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: 0x5fcfd6, roughness: 0.4, flatShading: true })); wa.position.set(1.6, -0.56, 0); sc.add(wa); }
    OWNER = 'thumb'; const m = makeModel(type, { id: 2, q: 99, r: 99, type }, { act: 0, ph: 0 }); OWNER = null; dropOwner('thumb');
    m.scale.setScalar(noScale(type) ? 1 : 1.3); m.rotation.y = type === 'farm' || type === 'dock' ? 0 : 0.35; sc.add(m);
    m.traverse(o => { if (o.isMesh) { o.castShadow = true; o.receiveShadow = true; if (o.userData.smoke) o.visible = false; } });
    const wide = w / h > 1.8; const cam = new THREE.PerspectiveCamera(30, w / h, 0.1, 50);
    const fit = (type === 'dock' ? 1.25 : type === 'farm' ? 1.0 : type === 'mill' ? 0.95 : 0.9) * (wide ? (type === 'mill' ? 1.45 : 1.2) : 1);
    cam.position.set(2.0 * fit, 1.9 * fit * (wide ? 0.8 : 1), 2.7 * fit); cam.lookAt(type === 'dock' ? 0.35 : 0, (type === 'mill' ? 0.55 : 0.32) + (wide ? 0.12 : 0), type === 'dock' ? 0.3 : 0);
    r2.render(sc, cam); const url = r2.domElement.toDataURL('image/png');
    sc.traverse(o => { if (o.geometry) o.geometry.dispose(); });
    thumbCache.set(key, url); return url;
  }

  // ------------------------------------------------------------------ main update (called every frame by the game)
  const clock = new THREE.Clock();
  let lastTick = -1, sheepSig = '';
  function update(st, frac, speed, dayF) {
    const rawDt = clock.getDelta(), dt = Math.min(0.05, rawDt), t = clock.elapsedTime;
    const gdt = dt * speed; // game-scaled seconds for walking
    // buildings
    const seen = new Set(); const bTiles = new Map();
    for (const b of st.buildings) {
      seen.add(b.id); let e = inst.get(b.id);
      if (!e) e = addBuilding(b, !b.done && lastTick >= 0);
      e.b = b; bTiles.set(e.k, b.type);
      if (!b.done) e.progress = clamp((CI.TICKS_PER_DAY - b.buildLeft + frac) / CI.TICKS_PER_DAY, 0, 1);
      else if (!e.done) { e.done = true; e.progress = 1; e.popT = 0; structureDirty = true; if (e.scaffold) { e.root.remove(e.scaffold); e.scaffold.traverse(o => o.geometry && o.geometry.dispose()); e.scaffold = null; } const p = e.root.position.clone(); p.y += 0.5; burst(p); dust(e.root.position, 8, 0.9); if (api.onBuilt) api.onBuilt(b); }
      const target = !b.done || b.paused ? 0 : (b.type === 'house' || b.type === 'warehouse' || b.type === 'dock') ? 1 : clamp(b.eff ?? 0, 0, 1.25);
      e.ctx.act += (target - e.ctx.act) * Math.min(1, dt * 2);
    }
    for (const e of inst.values()) if (!seen.has(e.id) && e.dying < 0) { e.dying = 0; dust(e.root.position, 10, 0.9); }
    for (const e of [...inst.values()]) {
      const y0 = groundY(e.k);
      if (e.dying >= 0) { e.dying += dt; const k = e.dying / 0.8; e.root.position.y = y0 - ease(Math.min(1, k)) * 1.3; e.model.rotation.z = Math.sin(e.dying * 30) * 0.03 * (1 - k); if (k >= 1) removeBuilding(e); continue; }
      let sy = 1, sxz = 1;
      if (!e.done) { sy = 0.3 + 0.7 * ease(e.progress); e.dustT += dt; if (e.dustT > 0.8 && speed > 0) { e.dustT = 0; dust(e.root.position, 2, 0.8); } }
      if (e.popT >= 0) { e.popT += dt; const k = Math.min(1, e.popT / 0.55); const w = Math.sin(k * Math.PI * 2.2) * (1 - k); sy *= 1 + 0.16 * w; sxz *= 1 - 0.07 * w; if (k >= 1) e.popT = -1; }
      if (e.dropT >= 0) { e.dropT += dt; const k = Math.min(1, e.dropT / 0.38); e.root.position.y = y0 + (1 - k * k) * 1.4; if (k >= 1) { e.dropT = -1; e.root.position.y = y0; dust(e.root.position, 7, 1.0); if (api.onLanded) api.onLanded(e.b); } }
      e.model.scale.set(e.base * sxz, e.base * sy, e.base * sxz);
      if (e.scaffold) e.scaffold.visible = true;
    }
    if (structureDirty) { structureDirty = false; rebuildPaths(bTiles); pathCache.clear(); placeSheep(bTiles); routeCache.clear(); rebuildRouteDots(); }
    // production pop-ups: a small icon rises from busy buildings
    if (lastTick >= 0 && st.tick > lastTick) {
      const n = st.tick - lastTick;
      for (const e of inst.values()) { if (!e.done || e.dying >= 0) continue; const def = CI.BUILDINGS[e.type]; if (!def.out || !e.b.eff) continue;
        const g = Object.keys(def.out)[0]; e.prod += def.out[g] * e.b.eff * n / CI.TICKS_PER_DAY;
        if (e.prod >= 2) { e.prod -= 2; const p = e.root.position.clone(); p.y += 1.25; floatIcon(p, g, '+2'); } }
    }
    lastTick = st.tick;
    // world animation
    if (dayF != null) { tod = dayToTod(dayF); applyTime(); }
    if (seasonK < 1) { seasonK = Math.min(1, seasonK + dt / 3); paintSeason(); }
    waterUniforms.uTime.value = t; riverUniforms.uTime.value = t;
    for (const a of reg.anim) a.fn(t, dt);
    for (const s of reg.sway) s.o.rotation.z = Math.sin(t * 1.3 + s.ph) * s.amp;
    const dummy = tmpObj;
    for (const f of reg.wheat) { const hh = (f.h ?? 1) * (0.4 + 0.6 * Math.min(1, (f.ctx ? 0.4 + f.ctx.act : 1)));
      f.base.forEach(([x, z, ph, sc], i) => { dummy.position.set(x, 0, z); dummy.rotation.set(Math.sin(t * 1.6 + ph + x * 2) * 0.12, 0, Math.cos(t * 1.4 + ph) * 0.08); dummy.scale.set(1, sc * hh, 1); dummy.updateMatrix(); f.inst.setMatrixAt(i, dummy.matrix); });
      f.inst.instanceMatrix.needsUpdate = true; }
    for (const sm of reg.smoke) { const op = sm.ctx ? clamp(sm.ctx.act, 0, 1) : 1;
      for (const s of sm.puffs) { const k = (t * 0.35 + s.ph) % 1; s.p.position.set(s.at.x + k * 0.12, s.at.y + k * 0.55 * s.s, s.at.z); s.p.scale.setScalar(0.6 + k * 1.6); s.p.material.opacity = 0.75 * (1 - k) * op; s.p.visible = op > 0.02; } }
    assignRoles(st);
    if (dayF != null) updateSprigs(dt, gdt, dayF, t);
    updateShips(st, frac, dt, t);
    for (const sh of sheep) if (sh.home) { sh.g.visible = true; const w = Math.sin(t * 0.15 + sh.ph); sh.g.position.set(sh.home.x + w * 0.18, sh.home.y, sh.home.z + Math.cos(t * 0.11 + sh.ph) * 0.12); sh.g.rotation.y = sh.ph + w * 0.8; } else sh.g.visible = false;
    for (const f of floaters) { f.o.position.y = 0.02 + Math.sin(t * 1.5 + f.ph) * 0.04; f.o.rotation.z = Math.sin(t * 1.2 + f.ph) * 0.08; }
    for (const c of clouds) { c.g.position.x += c.v * dt; if (c.g.position.x > 70) c.g.position.x = -70; c.g.visible = Math.hypot(c.g.position.x - camera.position.x, c.g.position.z - camera.position.z) > 18; }
    for (const b of birds) { const a = t * b.sp + b.ph; b.g.position.set(b.cx + Math.cos(a) * b.rad, b.h + Math.sin(t * 0.7 + b.ph) * 0.4, b.cz + Math.sin(a) * b.rad); b.g.rotation.y = -a; const f = Math.sin(t * 9 + b.ph) * 0.6; b.l.rotation.z = f; b.r.rotation.z = -f; }
    updateParticles(dt, t); updateFx(dt);
    // overlays
    for (const m of labels.values()) { m.rotation.y = Math.atan2(camera.position.x - m.position.x, camera.position.z - m.position.z); m.rotation.x = -0.75; }
    if (selRing.visible) { const k = 1 + Math.sin(t * 3) * 0.025; selRing.scale.set(k, 1, k); selHalo.scale.set(1.12 + Math.sin(t * 3) * 0.04, 1, 1.12 + Math.sin(t * 3) * 0.04); selHalo.material.opacity = 0.28 + Math.sin(t * 3) * 0.1; }
    if (ghost && ghost.visible) ghost.position.y = (ghostTile ? tileTops[ghostTile] : 0.6) + 0.06 + Math.sin(t * 3) * 0.04;
    // camera
    keyPan(dt);
    if (camAnim) { camAnim.t = Math.min(1, camAnim.t + Math.min(0.25, rawDt) / camAnim.dur); const e = 1 - Math.pow(1 - camAnim.t, 3); camera.position.lerpVectors(camAnim.from, camAnim.to, e); controls.target.lerpVectors(camAnim.fromT, camAnim.toT, e); if (camAnim.t >= 1) camAnim = null; }
    const tg = controls.target; const L = Math.hypot(tg.x, tg.z); if (L > 11) { const f = 11 / L; const dx = tg.x * (1 - f), dz = tg.z * (1 - f); tg.x -= dx; tg.z -= dz; camera.position.x -= dx; camera.position.z -= dz; }
    controls.update();
    composer.render();
  }
  const tmpObj = new THREE.Object3D();
  function placeSheep(bTiles) {
    const free = land.filter(t => t.t === 'grass' && !bTiles.has(CI.key(t.q, t.r)) && CI.hexDist(t, { q: 0, r: 0 }) <= 6 && CI.hexDist(t, { q: 0, r: 0 }) >= 2);
    const farms = [...inst.values()].filter(e => e.type === 'farm'); const ref = farms[0] || { q: 0, r: 0 };
    free.sort((a, b) => CI.hexDist(a, ref) - CI.hexDist(b, ref) || a.q - b.q || a.r - b.r);
    sheep.forEach((sh, i) => { const t = free[i * 2 + 1] || free[i]; if (!t) { sh.home = null; return; } const k = CI.key(t.q, t.r); if (sh.tile === k) return; sh.tile = k; const p = hexPos(t.q, t.r); sh.home = new THREE.Vector3(p.x + ((i * 37) % 10 - 5) / 18, tileTops[k], p.z + ((i * 53) % 10 - 5) / 18); });
  }
  // day fraction (0 = dawn) -> sky time; nights are kept short
  function dayToTod(f) { f = ((f % 1) + 1) % 1; return f < 0.8 ? 0.22 + f / 0.8 * 0.6 : (0.82 + (f - 0.8) / 0.2 * 0.4) % 1; }

  function setSeason(name, instant) {
    if (name === seasonB && seasonK >= 1 && !instant) return;
    if (instant) { seasonA = seasonB = name; seasonK = 1; paintSeason(); return; }
    seasonA = seasonB; seasonB = name; seasonK = 0;
  }
  function setQuality(q) {
    quality = q; renderer.setPixelRatio(q === 'high' ? Math.min(2, devicePixelRatio) : Math.min(1.5, devicePixelRatio)); composer.setPixelRatio(renderer.getPixelRatio());
    renderer.setSize(innerWidth, innerHeight); composer.setSize(innerWidth, innerHeight);
    if (gtao) gtao.enabled = q === 'high';
    sun.shadow.mapSize.set(q === 'high' ? 4096 : 2048, q === 'high' ? 4096 : 2048); if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; }
  }
  addEventListener('resize', () => {
    fitFov();
    renderer.setSize(innerWidth, innerHeight); composer.setSize(innerWidth, innerHeight);
    tilt.uniforms.res.value.set(innerWidth, innerHeight); if (gtao) gtao.setSize(innerWidth, innerHeight);
  });
  function reset() { // drop every building (used when a saved game or a new game is loaded)
    for (const e of [...inst.values()]) removeBuilding(e);
    for (const s of sprigs) { world.remove(s.g); world.remove(s.shadow); } sprigs.length = 0; roleSig = '';
    for (const [, o] of sailing) scene.remove(o.b); sailing.clear();
    lastTick = -1; setSelected(null); clearPlacement();
  }

  seasonA = seasonB = 'spring'; paintSeason(); applyTime();
  const api = {
    renderer, camera, controls, canvas: renderer.domElement,
    update, reset, pick, project, setPlacement, setGhost, clearPlacement, setHover, setSelected, setSeason, setQuality,
    thumbnail, focusTile, flyHome: (instant) => { if (instant) { camAnim = null; camera.position.copy(HOME.pos); controls.target.copy(HOME.target); controls.update(); } else flyTo(HOME.pos, HOME.target, 1.2); }, intro: () => { camera.position.set(-38, 34, 52); controls.target.set(0, 0, 0); controls.update(); flyTo(HOME.pos, HOME.target, 3.2); },
    mapView: (on) => {
      routeDots.visible = on; controls.enabled = !on;
      if (on) { mapSaved = { pos: camera.position.clone(), tgt: controls.target.clone() }; controls.maxDistance = 90; flyTo(new THREE.Vector3(0, 46, 40), new THREE.Vector3(0, 0, -8), 1.3); tilt.uniforms.band.value = 0.4; tilt.uniforms.strength.value = 1.4; }
      else { controls.maxDistance = 66; if (mapSaved) flyTo(mapSaved.pos, mapSaved.tgt, 1.0); tilt.uniforms.band.value = 0.3; tilt.uniforms.strength.value = 1.9; }
    },
    anchor: (what) => { camera.updateMatrixWorld(); let v;
      if (what === 'reed' || what === 'herons') v = new THREE.Vector3(CLAN_POS[what].x, clanTop[what], CLAN_POS[what].z);
      else if (what === 'home') v = new THREE.Vector3(0, 2.0, 0);
      else if (typeof what === 'number') { const o = sailing.get(what); if (!o) return null; v = o.b.position.clone(); v.y += 1.1; }
      if (!v) return null; v.project(camera); return { x: (v.x * 0.5 + 0.5) * innerWidth, y: (-v.y * 0.5 + 0.5) * innerHeight, on: v.z < 1 }; },
    snapshot: (clan, w = 1160, h = 200) => { // a banner photo of a clan island, taken with the real renderer
      const key = 'snap' + clan + w; if (thumbCache.has(key)) return thumbCache.get(key);
      const sp = camera.position.clone(), stg = controls.target.clone(), band = tilt.uniforms.band.value;
      const cp = CLAN_POS[clan];
      const fov = camera.fov;
      camera.position.set(cp.x - 7, 5.5, cp.z + 34); camera.lookAt(cp.x - 6.8, clan === 'herons' ? 1.0 : 0.6, cp.z); tilt.uniforms.band.value = 0.5;
      composer.render();
      const cv = document.createElement('canvas'); cv.width = w; cv.height = h; const g = cv.getContext('2d');
      const src = renderer.domElement, sw = src.width, sh2 = Math.round(sw * h / w); g.drawImage(src, 0, Math.round((src.height - sh2) / 2), sw, sh2, 0, 0, w, h);
      camera.fov = fov; camera.updateProjectionMatrix(); camera.position.copy(sp); controls.target.copy(stg); camera.lookAt(stg); tilt.uniforms.band.value = band; controls.update();
      const url = cv.toDataURL('image/jpeg', 0.86); thumbCache.set(key, url); return url; },
    titleView: () => { camera.position.set(4, 30, 40); controls.target.set(0, 0, 1); controls.update(); },
    floatAt: (q, r, icon, text, col, yOff = 1.4) => { const p = hexPos(q, r); floatIcon(new THREE.Vector3(p.x, (tileTops[CI.key(q, r)] || 0.6) + yOff, p.z), icon, text, col, true); },
    effColor: EFF_CSS, onBuilt: null, onLanded: null,
    get placing() { return placing; }, get night() { return night; },
  };
  return api;
}
