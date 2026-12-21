// 套色 SEPARATIONS — 主程序
// 纸 + 印版 + 影子的实时叠印台（Three.js / WebGL）

import * as THREE from '../vendor/three.module.js';
import { PLATES, INK_KINDS, resolveInkKind, formatPct } from './plates.js';
import { createAudioEngine } from './audio.js';

const $ = (sel, root = document) => root.querySelector(sel);
const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const lerp = (a, b, t) => a + (b - a) * t;
const easeOutCubic = (t) => 1 - Math.pow(1 - clamp(t), 3);
const easeInOutCubic = (t) => { t = clamp(t); return t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; };
const easeOutBack = (t, s = 1.35) => { t = clamp(t); const c3 = s + 1; return 1 + c3 * Math.pow(t - 1, 3) + s * Math.pow(t - 1, 2); };
const pad2 = (n) => String(n).padStart(2, '0');

const KIND_ORDER = { cream: 0, sage: 1, haze: 2, vermilion: 3, ink: 4 };
const SHEET_W = 3.0;
const SHEET_H = 4.0;
const PAPER_HEX = '#F2EEE4';

const state = {
  plateIdx: 0,
  currentData: null,
  dataCache: new Map(),
  metaCache: new Map(),
  pendingLoad: new Map(),
  exploded: false,
  misreg: false,
  isolated: null,
  soundOn: false,
  expT: 0,
  expTarget: 0,
  misT: 0,
  misTarget: 0,
  pointer: { x: 0, y: 0, tx: 0, ty: 0 },
  seq: null,
  reducedMotion: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
  lastPointerEvent: null,
  hoverTick: 0,
  switching: false,
  misMode: 'slip',
  misStrength: 1,
  misSlipIdx: 2,
  proofed: {},
  announcedProof: {},
  dragActive: false,
};

let renderer, scene, camera, root, clock;
let paperMesh, backdropMesh;
let baseCamZ = 10;
let audio = null;
let toastTimer = 0;

const raycaster = new THREE.Raycaster();
const pointerNdc = new THREE.Vector2();
const vAnchor = new THREE.Vector3();

const dom = {
  stage: $('#stage'),
  stageCopy: $('#stageCopy'),
  plateTabs: $('#plateTabs'),
  plateNo: $('#plateNo'),
  plateTitle: $('#plateTitle'),
  plateLatin: $('#plateLatin'),
  plateLede: $('#plateLede'),
  inkList: $('#inkList'),
  inkCount: $('#inkCount'),
  inkNote: $('#inkNote'),
  folioNum: $('#folioNum'),
  folioTotal: $('#folioTotal'),
  viewerFig: $('#viewerFig'),
  viewerReg: $('#viewerReg'),
  viewerFrame: $('#viewerFrame'),
  webgl: $('#webgl'),
  fallback: $('#fallback'),
  fallbackImg: $('#fallbackImg'),
  loading: $('#loading'),
  layerLabels: $('#layerLabels'),
  btnExplode: $('#btnExplode'),
  btnMisreg: $('#btnMisreg'),
  btnReplay: $('#btnReplay'),
  btnExport: $('#btnExport'),
  misPanel: $('#misPanel'),
  misModes: $$('.mis-mode'),
  misStrength: $('#misStrength'),
  misStrengthOut: $('#misStrengthOut'),
  btnMisRandom: $('#btnMisRandom'),
  soundToggle: $('#soundToggle'),
  soundState: $('#soundState'),
  plateIndex: $('#plateIndex'),
  factInkTotal: $('#factInkTotal'),
  toast: $('#toast'),
};

// ---------------------------------------------------------------------------
// 小工具
// ---------------------------------------------------------------------------

function toast(msg, ms = 2600) {
  dom.toast.textContent = msg;
  dom.toast.classList.add('is-show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => dom.toast.classList.remove('is-show'), ms);
}

function hexToRgb01(hex) {
  const h = String(hex || '#000000').replace('#', '');
  const n = h.length === 3 ? h.split('').map((c) => c + c).join('') : h;
  return [parseInt(n.slice(0, 2), 16) / 255, parseInt(n.slice(2, 4), 16) / 255, parseInt(n.slice(4, 6), 16) / 255];
}

function normalizeInks(metaInks) {
  return (metaInks || [])
    .map((ink, i) => {
      const kind = resolveInkKind(ink, i);
      return {
        rawIndex: i,
        kind,
        name: kind.name,
        latin: kind.latin,
        note: kind.note,
        hex: ink.hex || kind.hex,
        coverage: ink.coverage,
        file: ink.file || `ink-${i}.png`,
        shadow: ink.shadow || `shadow-${i}.png`,
        order: KIND_ORDER[kind.key] ?? i,
      };
    })
    .sort((a, b) => a.order - b.order);
}

async function fetchMeta(plate) {
  if (state.metaCache.has(plate.slug)) return state.metaCache.get(plate.slug);
  const p = fetch(`${plate.dir}/meta.json`).then((res) => {
    if (!res.ok) throw new Error(`meta ${res.status}`);
    return res.json();
  });
  state.metaCache.set(plate.slug, p);
  return p;
}

function loadImage(url) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.decoding = 'async';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`图片加载失败: ${url}`));
    img.src = url;
  });
}

function makeAlphaMask(img, targetW = 160) {
  const w = targetW;
  const h = Math.max(1, Math.round((w * img.naturalHeight) / img.naturalWidth));
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d', { willReadFrequently: true });
  ctx.drawImage(img, 0, 0, w, h);
  const d = ctx.getImageData(0, 0, w, h).data;
  const a = new Uint8Array(w * h);
  for (let i = 0; i < a.length; i++) a[i] = d[i * 4 + 3];
  return { w, h, data: a };
}

function sampleMask(mask, u, v) {
  const x = clamp(Math.floor(u * mask.w), 0, mask.w - 1);
  const y = clamp(Math.floor((1 - v) * mask.h), 0, mask.h - 1);
  return mask.data[y * mask.w + x];
}

// ---------------------------------------------------------------------------
// Three.js 初始化
// ---------------------------------------------------------------------------

function initThree() {
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
  } catch (err) {
    showFallback('当前浏览器无法启用 WebGL');
    return false;
  }
  if (!renderer.getContext()) { showFallback('当前浏览器无法启用 WebGL'); return false; }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setClearColor(0x000000, 0);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  dom.webgl.appendChild(renderer.domElement);
  renderer.domElement.setAttribute('aria-hidden', 'true');

  scene = new THREE.Scene();
  camera = new THREE.PerspectiveCamera(24, 3 / 4, 0.1, 100);
  camera.position.set(0, 0, baseCamZ);

  root = new THREE.Group();
  scene.add(root);

  // 桌面上的软影
  const shadowTex = makeBackdropShadowTexture();
  backdropMesh = new THREE.Mesh(
    new THREE.PlaneGeometry(SHEET_W + 1.9, SHEET_H + 2.2),
    new THREE.MeshBasicMaterial({ map: shadowTex, transparent: true, opacity: .62, depthTest: false, depthWrite: false })
  );
  backdropMesh.position.set(0.28, -0.38, -0.9);
  backdropMesh.renderOrder = -10;
  scene.add(backdropMesh);

  // 纸张
  const paperMat = new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Vector3(...hexToRgb01(PAPER_HEX)) },
      uTime: { value: 0 },
    },
    vertexShader: /* glsl */`
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */`
      precision highp float;
      varying vec2 vUv;
      uniform vec3 uColor;
      uniform float uTime;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123); }
      float noise(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        float a = hash(i), b = hash(i + vec2(1.0, 0.0)), c = hash(i + vec2(0.0, 1.0)), d = hash(i + vec2(1.0, 1.0));
        return mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
      }
      float fbm(vec2 p) {
        float v = 0.0, a = 0.5;
        for (int i = 0; i < 4; i++) { v += a * noise(p); p *= 2.03; a *= 0.5; }
        return v;
      }
      void main() {
        vec2 uv = vUv;
        vec3 col = uColor;
        float mott = fbm(uv * vec2(3.6, 4.7) + vec2(1.7, 9.2));
        col *= 0.962 + 0.062 * mott;
        float fib = noise(vec2(uv.x * 290.0, uv.y * 38.0)) * 0.5 + noise(vec2(uv.x * 52.0, uv.y * 240.0)) * 0.5;
        col -= (fib - 0.5) * 0.032;
        // 纸张边缘微微起伏的暗部
        float edge = smoothstep(0.0, 0.055, uv.x) * smoothstep(1.0, 0.945, uv.x) * smoothstep(0.0, 0.042, uv.y) * smoothstep(1.0, 0.958, uv.y);
        col *= mix(0.955, 1.0, edge);
        // 左上角一点暖光
        col *= 1.0 + 0.018 * (1.0 - uv.x) * uv.y;
        // 极细的纤维闪点
        float speck = step(0.9975, hash(floor(uv * vec2(420.0, 560.0))));
        col -= speck * 0.03;
        gl_FragColor = vec4(col, 1.0);
      }
    `,
    transparent: true,
    depthTest: false,
    depthWrite: false,
  });
  paperMesh = new THREE.Mesh(new THREE.PlaneGeometry(SHEET_W, SHEET_H, 1, 1), paperMat);
  paperMesh.position.z = 0;
  // 透明队列里排在桌面软影（-10）之后、印版与层间影（19+）之前，纸才能盖住软影
  paperMesh.renderOrder = 2;
  root.add(paperMesh);

  clock = new THREE.Clock();
  resizeViewer();
  window.addEventListener('resize', resizeViewer);
  if (window.ResizeObserver) new ResizeObserver(resizeViewer).observe(dom.viewerFrame);

  requestAnimationFrame(renderLoop);
  return true;
}

function makeBackdropShadowTexture() {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 512;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, 512, 512);
  ctx.save();
  ctx.filter = 'blur(34px)';
  ctx.fillStyle = 'rgba(23, 22, 20, 0.62)';
  roundRect(ctx, 108, 108, 296, 296, 26);
  ctx.fill();
  ctx.filter = 'blur(14px)';
  ctx.fillStyle = 'rgba(23, 22, 20, 0.45)';
  roundRect(ctx, 132, 132, 248, 248, 16);
  ctx.fill();
  ctx.restore();
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.NoColorSpace;
  return tex;
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function resizeViewer() {
  if (!renderer) return;
  const rect = dom.viewerFrame.getBoundingClientRect();
  const w = Math.max(200, Math.round(rect.width));
  const h = Math.max(260, Math.round(rect.height));
  renderer.setSize(w, h, false);
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  const fov = THREE.MathUtils.degToRad(camera.fov);
  const fitH = (SHEET_H * 0.88) / (2 * Math.tan(fov / 2));
  const fitW = (SHEET_W * 0.88) / (2 * Math.tan(fov / 2) * camera.aspect);
  baseCamZ = Math.max(fitH, fitW) + 0.05;
  camera.position.z = baseCamZ;
}

function showFallback(msg) {
  dom.fallback.hidden = false;
  dom.webgl.style.display = 'none';
  dom.loading.classList.add('is-hidden');
  const plate = PLATES[state.plateIdx];
  dom.fallbackImg.src = plate.raw;
  dom.fallbackImg.alt = `${plate.title} — ${plate.latin}`;
  if (msg) console.warn(msg);
  $$('.ctrl').forEach((b) => { if (b !== dom.btnExport) b.disabled = true; });
}

// ---------------------------------------------------------------------------
// 印版加载
// ---------------------------------------------------------------------------

async function ensurePlateData(plate) {
  if (state.dataCache.has(plate.slug)) return state.dataCache.get(plate.slug);
  if (state.pendingLoad.has(plate.slug)) return state.pendingLoad.get(plate.slug);

  const p = (async () => {
    const meta = await fetchMeta(plate);
    const inks = normalizeInks(meta.inks);
    if (!inks.length) throw new Error('没有可用的印版');
    const [layerImgs, shadowImgs] = await Promise.all([
      Promise.all(inks.map((ink) => loadImage(`${plate.dir}/${ink.file}`))),
      Promise.all(inks.map((ink) => loadImage(`${plate.dir}/${ink.shadow}`).catch(() => null))),
    ]);

    const group = new THREE.Group();
    group.visible = false;
    const maxAniso = renderer ? renderer.capabilities.getMaxAnisotropy() : 1;
    const planeGeo = new THREE.PlaneGeometry(SHEET_W, SHEET_H);

    const layers = inks.map((ink, i) => {
      const tex = new THREE.Texture(layerImgs[i]);
      tex.colorSpace = THREE.NoColorSpace;
      tex.minFilter = THREE.LinearMipmapLinearFilter;
      tex.magFilter = THREE.LinearFilter;
      tex.generateMipmaps = true;
      tex.anisotropy = maxAniso;
      tex.needsUpdate = true;

      const mat = new THREE.ShaderMaterial({
        uniforms: {
          map: { value: tex },
          uOpacity: { value: 1 },
          uGrain: { value: 1.0 },
        },
        vertexShader: /* glsl */`
          varying vec2 vUv;
          void main() {
            vUv = uv;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: /* glsl */`
          precision highp float;
          uniform sampler2D map;
          uniform float uOpacity;
          uniform float uGrain;
          varying vec2 vUv;
          float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123); }
          void main() {
            vec4 t = texture2D(map, vUv);
            float tooth = hash(floor(vUv * vec2(1050.0, 1400.0))) * 0.6 + hash(floor(vUv * vec2(290.0, 386.0))) * 0.4;
            float a = t.a * (1.0 - uGrain * 0.16 * tooth);
            if (a < 0.004) discard;
            gl_FragColor = vec4(t.rgb, a * uOpacity);
          }
        `,
        transparent: true,
        depthTest: false,
        depthWrite: false,
        side: THREE.DoubleSide,
      });

      const mesh = new THREE.Mesh(planeGeo, mat);
      mesh.renderOrder = 20 + i * 2;
      mesh.userData.inkIndex = i;
      group.add(mesh);

      // 重影用：同一块版再压一次（共享贴图，独立透明度）
      const ghostMat = mat.clone();
      ghostMat.uniforms.uOpacity.value = 0;
      const ghostMesh = new THREE.Mesh(planeGeo, ghostMat);
      ghostMesh.renderOrder = 19 + i * 2 + 0.5;
      ghostMesh.visible = false;
      group.add(ghostMesh);

      let shadowMesh = null, shadowMat = null;
      if (shadowImgs[i]) {
        const stex = new THREE.Texture(shadowImgs[i]);
        stex.colorSpace = THREE.NoColorSpace;
        stex.minFilter = THREE.LinearMipmapLinearFilter;
        stex.magFilter = THREE.LinearFilter;
        stex.generateMipmaps = true;
        stex.needsUpdate = true;
        shadowMat = new THREE.MeshBasicMaterial({
          map: stex, transparent: true, opacity: 0, depthTest: false, depthWrite: false, color: 0xffffff,
        });
        shadowMesh = new THREE.Mesh(planeGeo, shadowMat);
        shadowMesh.renderOrder = 19 + i * 2;
        shadowMesh.scale.set(1.012, 1.012, 1);
        group.add(shadowMesh);
      }

      return {
        index: i,
        ink,
        mesh,
        mat,
        shadowMesh,
        shadowMat,
        ghostMesh,
        ghostMat,
        manual: { x: 0, y: 0 },
        alphaMask: makeAlphaMask(layerImgs[i]),
        texture: tex,
        shadowTexture: shadowMat ? shadowMat.map : null,
        // 错版的固定偏移（单位：场景单位，约 1 = 100mm）
        mis: {
          x: Math.cos(i * 2.35 + 0.5) * (0.072 + (i % 2) * 0.016),
          y: Math.sin(i * 1.9 + 1.1) * (0.06 + ((i + 1) % 2) * 0.014),
          rot: Math.sin(i * 1.3 + 0.4) * 0.009,
        },
      };
    });

    root.add(group);
    const data = { plate, meta, inks, layers, group };
    state.dataCache.set(plate.slug, data);
    return data;
  })();

  state.pendingLoad.set(plate.slug, p);
  try {
    return await p;
  } finally {
    state.pendingLoad.delete(plate.slug);
  }
}

// ---------------------------------------------------------------------------
// 画面更新
// ---------------------------------------------------------------------------

function setPlateMetaUI(plate, data) {
  dom.plateNo.textContent = `版 ${plate.no} · PLATE ${plate.roman}`;
  dom.plateTitle.textContent = plate.title;
  dom.plateLatin.textContent = plate.latin;
  dom.plateLede.textContent = plate.lede;
  dom.folioNum.textContent = plate.no;
  if (dom.folioTotal) dom.folioTotal.textContent = pad2(PLATES.length);
  dom.viewerFig.textContent = `FIG. ${plate.no} — ${plate.title} / ${plate.latin}`;
  dom.stage.style.setProperty('--ambient', plate.ambient || 'transparent');
  $$('.tab', dom.plateTabs).forEach((b, i) => {
    b.classList.toggle('is-active', i === state.plateIdx);
    b.setAttribute('aria-selected', i === state.plateIdx ? 'true' : 'false');
  });
  document.title = `${plate.title} · 套色 SEPARATIONS`;
  if (data) renderInkList(data);
}

function renderInkList(data) {
  dom.inkList.textContent = '';
  dom.inkCount.textContent = pad2(data.layers.length);
  data.layers.forEach((L, i) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'ink-row';
    btn.style.setProperty('--c', L.ink.hex);
    btn.setAttribute('aria-pressed', 'false');
    btn.title = `${L.ink.name} — 点击单独查看这一版`;
    const sw = document.createElement('span'); sw.className = 'swatch';
    const wrap = document.createElement('span'); wrap.className = 'ink-name-wrap';
    const nm = document.createElement('span'); nm.className = 'ink-name'; nm.textContent = L.ink.name;
    const la = document.createElement('span'); la.className = 'ink-latin'; la.textContent = L.ink.latin;
    wrap.append(nm, la);
    const pc = document.createElement('span'); pc.className = 'ink-pct'; pc.textContent = formatPct(L.ink.coverage);
    btn.append(sw, wrap, pc);
    btn.addEventListener('click', () => toggleIsolate(i));
    dom.inkList.appendChild(btn);
  });
  updateInkUI();
}

function updateInkUI() {
  const rows = $$('.ink-row', dom.inkList);
  rows.forEach((row, i) => {
    const active = state.isolated === i;
    row.classList.toggle('is-active', active);
    row.classList.toggle('is-dim', state.isolated !== null && !active);
    row.setAttribute('aria-pressed', active ? 'true' : 'false');
  });
  updateInkNote();
}

function updateInkNote() {
  const note = dom.inkNote;
  const data = state.currentData;
  if (!data || state.isolated === null) {
    note.classList.add('is-empty');
    note.textContent = '';
    note.style.removeProperty('--c');
    return;
  }
  const L = data.layers[state.isolated];
  if (!L) return;
  note.classList.remove('is-empty');
  note.style.setProperty('--c', L.ink.hex);
  note.textContent = '';
  const en = document.createElement('span');
  en.className = 'note-en';
  en.textContent = `${L.ink.latin} — ${String(L.ink.hex).toUpperCase()} — ${formatPct(L.ink.coverage)}`;
  note.append(en, document.createTextNode(L.ink.note));
}

function buildLayerLabels(data) {
  dom.layerLabels.textContent = '';
  data.labels = data.layers.map((L, i) => {
    const el = document.createElement('div');
    el.className = 'layer-tag';
    el.style.setProperty('--c', L.ink.hex);
    const dot = document.createElement('span'); dot.className = 'dot';
    const no = document.createElement('span'); no.className = 'tag-no'; no.textContent = pad2(i + 1);
    const cn = document.createElement('span'); cn.className = 'tag-cn'; cn.textContent = L.ink.name;
    el.append(dot, no, cn);
    dom.layerLabels.appendChild(el);
    return el;
  });
}

function updateLabels() {
  const data = state.currentData;
  if (!data || !data.labels) return;
  const rect = dom.viewerFrame.getBoundingClientRect();
  const showAll = state.exploded || state.expT > 0.08;
  const showIso = state.isolated !== null;
  if (!showAll && !showIso) {
    data.labels.forEach((el) => el.classList.remove('is-visible', 'is-dim'));
    return;
  }
  data.layers.forEach((L, i) => {
    const el = data.labels[i];
    const visible = (showIso ? (i === state.isolated || (showAll && state.expT > 0.5)) : showAll);
    const dim = state.isolated !== null && i !== state.isolated;
    if (!visible) { el.classList.remove('is-visible'); return; }
    const n = data.layers.length;
    const ay = SHEET_H / 2 - 0.34 - (n > 1 ? (i / (n - 1)) * (SHEET_H - 0.68) : 0);
    vAnchor.set(-SHEET_W / 2 - 0.07, ay, 0).applyMatrix4(L.mesh.matrixWorld).project(camera);
    const x = (vAnchor.x * 0.5 + 0.5) * rect.width;
    const y = (-vAnchor.y * 0.5 + 0.5) * rect.height;
    el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-100%, -50%)`;
    el.classList.toggle('is-visible', true);
    el.classList.toggle('is-dim', dim && !(state.isolated === i));
  });
}

function renderLoop() {
  requestAnimationFrame(renderLoop);
  if (!renderer) return;
  const now = performance.now() / 1000;
  const dt = Math.min(0.05, Math.max(0.001, clock.getDelta()));
  const t = now;

  // 平滑参数
  const kExp = 1 - Math.exp(-dt * 6.5);
  const kMis = 1 - Math.exp(-dt * 9);
  const kPtr = 1 - Math.exp(-dt * 3.6);
  state.expT += (state.expTarget - state.expT) * kExp;
  state.misT += (state.misTarget - state.misT) * kMis;
  state.pointer.x += (state.pointer.tx - state.pointer.x) * kPtr;
  state.pointer.y += (state.pointer.ty - state.pointer.y) * kPtr;

  const exp = easeInOutCubic(clamp(state.expT));
  const mis = clamp(state.misT);

  const data = state.currentData;
  if (data) {
    // 重印序列
    let seq = state.seq;
    if (seq) {
      const elapsed = now - seq.t0;
      const total = seq.total;
      if (elapsed > total) { state.seq = null; seq = null; }
    }
    const mode = state.misMode;
    const strength = state.misStrength;
    let maxShift = 0;
    data.layers.forEach((L, i) => {
      let sx = 0, sy = 0, srot = 0, sAlpha = 1;
      if (seq) {
        const elapsed = now - seq.t0;
        const p = clamp((elapsed - i * 0.115) / 0.62);
        const e = easeOutBack(p, 1.15);
        const ang = (i * 2.399 + 0.6);
        const dist = 0.26 + i * 0.03;
        sx = Math.cos(ang) * dist * (1 - e);
        sy = Math.sin(ang) * dist * (1 - e);
        srot = Math.sin(ang + 0.5) * 0.035 * (1 - e);
        sAlpha = clamp(p * 2.4);
      }
      // 错版三式：单版走位 / 整体偏斜 / 重影
      let mx = 0, my = 0, mrot = 0;
      if (mode === 'skew') {
        mx = L.mis.x * 1.25; my = L.mis.y * 1.25; mrot = L.mis.rot * 1.4;
      } else if (mode === 'slip') {
        if (i === state.misSlipIdx) { mx = 0.125; my = -0.078; mrot = 0.022; }
      }
      const jitAmp = (mode === 'slip' && i !== state.misSlipIdx) ? 0.12 : 1;
      const jx = mis * strength * mx + mis * jitAmp * 0.0035 * Math.sin(t * 1.7 + i * 1.9) + (L.manual ? L.manual.x : 0);
      const jy = mis * strength * my + mis * jitAmp * 0.003 * Math.cos(t * 1.3 + i * 1.4) + (L.manual ? L.manual.y : 0);
      const jrot = mis * strength * mrot + mis * jitAmp * 0.0012 * Math.sin(t * 1.1 + i);
      // 单版隔离
      const isIso = state.isolated === i;
      const isoLift = isIso ? 0.055 : 0;
      const z = 0.004 + i * 0.0038 + exp * (0.02 + i * 0.46) + isoLift;
      L.mesh.position.set(sx + jx, sy + jy, z);
      L.mesh.rotation.z = srot + jrot;
      let focusOpacity = 1;
      if (state.isolated !== null && !isIso) focusOpacity = 0.075;
      L.mat.uniforms.uOpacity.value = sAlpha * focusOpacity;
      // 重影：同一块版再压一次，略微错开
      if (L.ghostMesh) {
        const gAmt = (mode === 'ghost') ? mis * strength : 0;
        L.ghostMesh.visible = gAmt > 0.02;
        if (L.ghostMesh.visible) {
          L.ghostMesh.position.set(sx + jx + 0.058 * gAmt, sy + jy - 0.048 * gAmt, z - 0.0006);
          L.ghostMesh.rotation.z = srot + jrot + 0.004 * gAmt;
          L.ghostMat.uniforms.uOpacity.value = sAlpha * focusOpacity * 0.5 * Math.min(1, gAmt * 1.4);
        }
      }
      if (L.shadowMesh) {
        L.shadowMesh.position.set(L.mesh.position.x + 0.042 * exp, L.mesh.position.y - 0.05 * exp, z - 0.009);
        L.shadowMesh.rotation.z = L.mesh.rotation.z;
        L.shadowMat.opacity = 0.36 * exp * focusOpacity * sAlpha * (i === 0 ? 0.6 : 1);
      }
      // 最大偏移（mm 读数）
      const ghostMag = (mode === 'ghost') ? mis * strength * 0.075 : 0;
      const shiftMag = Math.hypot(jx, jy) + ghostMag;
      if (shiftMag > maxShift) maxShift = shiftMag;
    });

    // 整体姿态
    const px = state.pointer.x, py = state.pointer.y;
    const idleY = state.reducedMotion ? 0 : Math.sin(t * 0.35) * 0.007;
    const idleX = state.reducedMotion ? 0 : Math.cos(t * 0.28) * 0.004;
    root.rotation.set(
      -0.018 - exp * 0.078 - py * (0.05 - 0.02 * exp) + idleX,
      0.045 + exp * 0.58 + px * (0.075 - 0.026 * exp) + idleY,
      0
    );
    root.position.set(-0.66 * exp, 0.03 * exp + (state.reducedMotion ? 0 : Math.sin(t * 0.55) * 0.012), 0);
    camera.position.z = baseCamZ * (1 + 0.56 * exp);
    backdropMesh.material.opacity = 0.62 * (1 - 0.25 * exp);

    updateLabels();

    // 套印读数
    if (mis > 0.02 || maxShift > 0.004) {
      const mm = (maxShift * 60).toFixed(1);
      dom.viewerReg.textContent = `套印偏移 · ${mm} mm`;
      dom.viewerReg.classList.add('is-shifted');
    } else {
      dom.viewerReg.textContent = '套印准 · 0.0 mm';
      dom.viewerReg.classList.remove('is-shifted');
    }
  }

  // 悬停指针
  if (state.lastPointerEvent && (state.hoverTick++ % 4 === 0)) {
    const ink = pickInk(state.lastPointerEvent);
    const canDrag = state.exploded || state.expT > 0.55;
    renderer.domElement.style.cursor = state.dragActive ? 'grabbing' : ink !== null ? (canDrag ? 'grab' : 'pointer') : 'default';
  }

  renderer.render(scene, camera);
}

// ---------------------------------------------------------------------------
// 交互
// ---------------------------------------------------------------------------

function pickInk(ev) {
  const data = state.currentData;
  if (!data || !renderer) return null;
  const rect = renderer.domElement.getBoundingClientRect();
  pointerNdc.set(((ev.clientX - rect.left) / rect.width) * 2 - 1, -((ev.clientY - rect.top) / rect.height) * 2 + 1);
  raycaster.setFromCamera(pointerNdc, camera);
  const meshes = data.layers.map((L) => L.mesh);
  const hits = raycaster.intersectObjects(meshes, false);
  for (const h of hits) {
    const idx = h.object.userData.inkIndex;
    const L = data.layers[idx];
    if (h.uv && L && sampleMask(L.alphaMask, h.uv.x, h.uv.y) > 26) return idx;
  }
  return null;
}

function toggleIsolate(i) {
  if (!state.currentData) return;
  const next = state.isolated === i ? null : i;
  setIsolate(next);
}

function setIsolate(i) {
  state.isolated = i;
  updateInkUI();
  if (i !== null && state.currentData) markProof(state.currentData.plate.slug, i);
  if (audio && state.soundOn) {
    try { audio.setFocus(i); } catch (e) {}
  }
  syncUrl();
}

function setExploded(on) {
  state.exploded = on;
  state.expTarget = on ? 1 : 0;
  dom.btnExplode.setAttribute('aria-pressed', on ? 'true' : 'false');
  if (on && state.isolated !== null) { /* 保留单版，其它版淡出时仍可看到层位 */ }
}

// ---------------------------------------------------------------------------
// 错版三式 / 深链 / 验版
// ---------------------------------------------------------------------------

const MIS_MODES = ['slip', 'skew', 'ghost'];
function misModeLabel(m) { return { slip: '单版走位', skew: '整体偏斜', ghost: '重影' }[m] || m; }
function normalizeMisMode(v) {
  const s = String(v || '').toLowerCase();
  if (MIS_MODES.includes(s)) return s;
  if (s === '1' || s === 'slip' || s === '走位') return 'slip';
  if (s === '2' || s === 'skew' || s === '偏斜') return 'skew';
  if (s === '3' || s === 'ghost' || s === '重影') return 'ghost';
  return null;
}

function resetManualOffsets() {
  const data = state.currentData;
  if (!data) return;
  data.layers.forEach((L) => { if (L.manual) { L.manual.x = 0; L.manual.y = 0; } });
}

function updateMisUI() {
  dom.misModes.forEach((b) => b.setAttribute('aria-pressed', b.dataset.misMode === state.misMode ? 'true' : 'false'));
  if (dom.misStrength) dom.misStrength.value = String(state.misStrength);
  if (dom.misStrengthOut) dom.misStrengthOut.textContent = `${state.misStrength.toFixed(1)}×`;
}

function setMisMode(mode, opts = {}) {
  const m = normalizeMisMode(mode);
  if (!m) return;
  state.misMode = m;
  if (m === 'slip' && opts.pick && state.currentData) {
    const n = state.currentData.layers.length || 5;
    let k = Math.floor(Math.random() * n);
    if (k === state.misSlipIdx) k = (k + 1) % n;
    state.misSlipIdx = k;
  }
  updateMisUI();
  if (!state.misreg) setMisreg(true, { silent: true });
  if (!opts.silent && state.currentData) {
    let extra = '';
    if (m === 'slip' && state.currentData.layers[state.misSlipIdx]) extra = ` · 「${state.currentData.layers[state.misSlipIdx].ink.name}」滑开了`;
    toast(`错版 · ${misModeLabel(m)}${extra}`, 1800);
  }
  syncUrl();
}

function randomMisreg() {
  const mode = MIS_MODES[Math.floor(Math.random() * MIS_MODES.length)];
  const n = (state.currentData && state.currentData.layers.length) || 5;
  state.misMode = mode;
  state.misSlipIdx = Math.floor(Math.random() * n);
  state.misStrength = Math.round((0.7 + Math.random() * 0.9) * 10) / 10;
  updateMisUI();
  if (!state.misreg) setMisreg(true, { silent: true });
  if (audio && state.soundOn) { try { audio.trigger('snap'); } catch (e) {} }
  toast(`手气版 · ${misModeLabel(mode)} ×${state.misStrength.toFixed(1)}`, 2200);
  syncUrl();
}

function setMisreg(on, opts = {}) {
  state.misreg = on;
  state.misTarget = on ? 1 : 0;
  dom.btnMisreg.setAttribute('aria-pressed', on ? 'true' : 'false');
  if (dom.misPanel) dom.misPanel.hidden = !on;
  if (!on) resetManualOffsets();
  if (!on && audio && state.soundOn) { try { audio.trigger('snap'); } catch (e) {} }
  if (!opts.silent) syncUrl();
}

function inkFromParam(v, layers) {
  if (v == null || v === '' || !layers || !layers.length) return null;
  const n = Number(v);
  if (Number.isFinite(n) && n >= 1 && n <= layers.length) return Math.round(n) - 1;
  const key = String(v).toLowerCase();
  const idx = layers.findIndex((L) => L.ink.kind === key || L.ink.name === v || String(L.ink.latin).toLowerCase() === key);
  return idx >= 0 ? idx : null;
}

function readDeepLink() {
  const out = {};
  try {
    const q = new URLSearchParams(location.search);
    const p = parseInt(q.get('p') || q.get('plate') || '', 10);
    if (Number.isFinite(p)) out.plateIdx = clamp(p - 1, 0, PLATES.length - 1);
    if (q.get('ink') != null) out.ink = q.get('ink');
    const mis = q.get('mis') || q.get('m');
    if (mis) out.mis = mis;
    const s = parseFloat(q.get('s'));
    if (Number.isFinite(s)) out.strength = clamp(s, 0.4, 2);
  } catch (e) {}
  return out;
}

function syncUrl() {
  try {
    const url = new URL(location.href);
    ['p', 'plate', 'ink', 'mis', 'm', 's'].forEach((k) => url.searchParams.delete(k));
    url.searchParams.set('p', String(state.plateIdx + 1));
    if (state.isolated !== null) url.searchParams.set('ink', String(state.isolated + 1));
    if (state.misreg) {
      url.searchParams.set('mis', state.misMode);
      if (Math.abs(state.misStrength - 1) > 0.001) url.searchParams.set('s', state.misStrength.toFixed(1));
    }
    history.replaceState(null, '', url.pathname + url.search + url.hash);
  } catch (e) {}
}

function loadProofState() {
  try {
    const raw = JSON.parse(localStorage.getItem('taose-proofed') || '{}');
    state.proofed = raw.proofed || {};
    state.announcedProof = raw.announced || {};
  } catch (e) {}
}
function saveProofState() {
  try { localStorage.setItem('taose-proofed', JSON.stringify({ proofed: state.proofed, announced: state.announcedProof })); } catch (e) {}
}
function markProof(slug, inkIdx) {
  const key = `${slug}:${inkIdx}`;
  if (!state.proofed[key]) { state.proofed[key] = true; saveProofState(); }
  refreshProofStamps();
}
function refreshProofStamps() {
  $$('.idx-plate', dom.plateIndex).forEach((art) => {
    const slug = art.dataset.slug;
    const done = [0, 1, 2, 3, 4].every((i) => state.proofed[`${slug}:${i}`]);
    art.classList.toggle('is-proofed', done);
    if (done && !state.announcedProof[slug]) {
      state.announcedProof[slug] = true; saveProofState();
      const plate = PLATES.find((p) => p.slug === slug);
      toast(`《${plate ? plate.title : slug}》五块版都看过了 · 图录里盖了验版印`, 3200);
    }
  });
}

function startSequence() {
  const data = state.currentData;
  if (!data) return;
  const total = 0.115 * (data.layers.length - 1) + 0.62 + 0.25;
  state.seq = state.reducedMotion ? null : { t0: performance.now() / 1000, total };
  if (state.reducedMotion) {
    data.layers.forEach((L) => { L.mesh.position.set(0, 0, L.mesh.position.z); L.mesh.rotation.z = 0; });
  }
  if (audio && state.soundOn) { try { audio.trigger('whoosh'); } catch (e) {} }
}

function buildPlateTabs() {
  dom.plateTabs.textContent = '';
  PLATES.forEach((plate, i) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'tab';
    btn.setAttribute('role', 'tab');
    btn.setAttribute('aria-selected', i === 0 ? 'true' : 'false');
    const no = document.createElement('span'); no.className = 'tab-no'; no.textContent = plate.no;
    const dot = document.createElement('span'); dot.className = 'tab-dot'; dot.style.setProperty('--c', plate.tabColor || '#6E8CA6');
    const nm = document.createElement('span'); nm.className = 'tab-name'; nm.textContent = plate.title;
    btn.append(no, dot, nm);
    btn.addEventListener('click', () => switchPlate(i));
    dom.plateTabs.appendChild(btn);
  });
}

async function switchPlate(idx, opts = {}) {
  if (idx === state.plateIdx && !opts.initial && state.currentData && state.currentData.plate.slug === PLATES[idx].slug) return;
  if (state.switching) return;
  state.switching = true;
  state.plateIdx = idx;
  const plate = PLATES[idx];

  // 重置临时状态
  resetManualOffsets();
  state.isolated = null;
  state.exploded = false; state.expTarget = 0;
  state.misreg = false; state.misTarget = 0;
  dom.btnExplode.setAttribute('aria-pressed', 'false');
  dom.btnMisreg.setAttribute('aria-pressed', 'false');
  if (dom.misPanel) dom.misPanel.hidden = true;
  state.seq = null;

  // 隐藏旧组
  state.dataCache.forEach((d) => {
    if (d.group) d.group.visible = false;
    d.layers.forEach((L) => { if (L.ghostMesh) L.ghostMesh.visible = false; });
  });
  state.currentData = null;

  // 标题过渡
  if (!opts.initial) {
    dom.stageCopy.classList.add('is-swapping');
    await new Promise((r) => setTimeout(r, 170));
  }
  setPlateMetaUI(plate, state.dataCache.get(plate.slug));
  dom.stageCopy.classList.remove('is-swapping');

  dom.loading.classList.remove('is-hidden');
  try {
    const data = await ensurePlateData(plate);
    if (state.plateIdx !== idx) { state.switching = false; return; }
    state.currentData = data;
    if (!data.labels) buildLayerLabels(data);
    data.group.visible = true;
    renderInkList(data);
    dom.loading.classList.add('is-hidden');
    startSequence();
    if (audio && state.soundOn) {
      try { audio.setPlate(plate.slug, data.layers.length); audio.setFocus(null); } catch (e) {}
    }
    if (opts.initial) {
      if (opts.mis) {
        const m = normalizeMisMode(opts.mis);
        if (m) { state.misMode = m; updateMisUI(); setMisreg(true, { silent: true }); }
      }
      if (opts.ink != null) {
        const inkIdx = inkFromParam(opts.ink, data.layers);
        if (inkIdx !== null) setIsolate(inkIdx);
      }
      setTimeout(() => toast('试试点「拆版」，或点一块颜色单看一版', 3800), 1500);
    }
    syncUrl();
    // 空闲时只预载相邻两幅；窄屏 / 低内存设备不预载，省显存
    const lowMem = (navigator.deviceMemory && navigator.deviceMemory <= 4) || window.innerWidth <= 900;
    if (!lowMem) {
      const n = PLATES.length;
      setTimeout(() => { [(idx + 1) % n, (idx + n - 1) % n].forEach((j) => ensurePlateData(PLATES[j]).catch(() => {})); }, 1200);
    }
  } catch (err) {
    console.error(err);
    dom.loading.classList.add('is-hidden');
    showFallback(String(err));
    toast('印版加载失败，先看一张平面图');
  } finally {
    state.switching = false;
  }
}

function bindUI() {
  dom.btnExplode.addEventListener('click', () => setExploded(!state.exploded));
  dom.btnMisreg.addEventListener('click', () => setMisreg(!state.misreg));
  dom.misModes.forEach((b) => b.addEventListener('click', () => setMisMode(b.dataset.misMode, { pick: b.dataset.misMode === 'slip' })));
  if (dom.misStrength) dom.misStrength.addEventListener('input', () => {
    state.misStrength = clamp(parseFloat(dom.misStrength.value) || 1, 0.4, 2);
    if (dom.misStrengthOut) dom.misStrengthOut.textContent = `${state.misStrength.toFixed(1)}×`;
    syncUrl();
  });
  if (dom.btnMisRandom) dom.btnMisRandom.addEventListener('click', randomMisreg);
  dom.btnReplay.addEventListener('click', () => {
    if (state.isolated !== null) setIsolate(null);
    if (state.exploded) setExploded(false);
    if (state.misreg) setMisreg(false);
    resetManualOffsets();
    startSequence();
    syncUrl();
  });
  dom.btnExport.addEventListener('click', exportPoster);

  dom.soundToggle.addEventListener('click', async () => {
    if (!audio) {
      try { audio = createAudioEngine(); } catch (e) { audio = null; }
    }
    if (!audio) { toast('当前浏览器不支持 Web Audio'); return; }
    if (!state.soundOn) {
      try {
        await audio.start();
        const data = state.currentData;
        if (data) { audio.setPlate(data.plate.slug, data.layers.length); audio.setFocus(state.isolated); }
        state.soundOn = true;
      } catch (e) { console.warn(e); toast('声音没能启动'); }
    } else {
      try { audio.stop(); } catch (e) {}
      state.soundOn = false;
    }
    dom.soundToggle.setAttribute('aria-pressed', state.soundOn ? 'true' : 'false');
    dom.soundState.textContent = state.soundOn ? '开' : '关';
    if (state.soundOn) toast('环境声已开 · 每块印版是一层声音', 2200);
  });

  // 指针视差 + 点击选版 + 拆版后拖动单版
  let downX = 0, downY = 0, downT = 0, isDown = false, drag = null;
  const canDragPlate = () => state.exploded || state.expT > 0.55;
  dom.viewerFrame.addEventListener('pointermove', (ev) => {
    const rect = dom.viewerFrame.getBoundingClientRect();
    const nx = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
    const ny = ((ev.clientY - rect.top) / rect.height) * 2 - 1;
    state.pointer.tx = clamp(nx, -1.4, 1.4);
    state.pointer.ty = clamp(ny, -1.4, 1.4);
    state.lastPointerEvent = ev;
  });
  dom.viewerFrame.addEventListener('pointerleave', () => {
    state.pointer.tx = 0; state.pointer.ty = 0; state.lastPointerEvent = null;
  });
  dom.webgl.addEventListener('pointerdown', (ev) => {
    if (ev.button !== 0 && ev.pointerType === 'mouse') return;
    isDown = true; downX = ev.clientX; downY = ev.clientY; downT = performance.now();
    drag = null; state.dragActive = false;
    if (canDragPlate() && state.currentData) {
      const ink = pickInk(ev);
      if (ink !== null) {
        const L = state.currentData.layers[ink];
        if (L && L.manual) {
          drag = { ink, startX: ev.clientX, startY: ev.clientY, baseX: L.manual.x, baseY: L.manual.y, moved: false, pointerId: ev.pointerId };
          try { dom.webgl.setPointerCapture(ev.pointerId); } catch (e) {}
        }
      }
    }
  });
  dom.webgl.addEventListener('pointermove', (ev) => {
    if (!isDown || !drag) return;
    const dx = ev.clientX - drag.startX, dy = ev.clientY - drag.startY;
    if (!drag.moved && Math.hypot(dx, dy) < 5) return;
    drag.moved = true; state.dragActive = true;
    const data = state.currentData;
    if (!data) return;
    const L = data.layers[drag.ink];
    if (!L || !L.manual) return;
    const rect = dom.viewerFrame.getBoundingClientRect();
    const fov = THREE.MathUtils.degToRad(camera.fov);
    const worldPerPx = (2 * Math.tan(fov / 2) * camera.position.z) / Math.max(1, rect.height);
    const yawK = 1 / Math.max(0.55, Math.cos(root.rotation.y));
    L.manual.x = clamp(drag.baseX + dx * worldPerPx * yawK, -0.55, 0.55);
    L.manual.y = clamp(drag.baseY - dy * worldPerPx, -0.55, 0.55);
    ev.preventDefault();
  });
  dom.webgl.addEventListener('pointerup', (ev) => {
    const dragRef = drag;
    const wasDrag = !!(dragRef && dragRef.moved);
    drag = null; state.dragActive = false;
    try { if (dragRef) dom.webgl.releasePointerCapture(dragRef.pointerId); } catch (e) {}
    if (!isDown) return;
    isDown = false;
    if (wasDrag) {
      const L = state.currentData ? state.currentData.layers[dragRef.ink] : null;
      if (L) toast(`已挪动「${L.ink.name}」版 · 双击这块版或点重印归位`, 2000);
      syncUrl();
      return;
    }
    const dist = Math.hypot(ev.clientX - downX, ev.clientY - downY);
    if (dist > 7 || performance.now() - downT > 650) return;
    if (!state.currentData) return;
    const ink = pickInk(ev);
    if (ink === null) { if (state.isolated !== null) setIsolate(null); }
    else setIsolate(state.isolated === ink ? null : ink);
  });
  dom.webgl.addEventListener('pointercancel', () => { drag = null; isDown = false; state.dragActive = false; });
  dom.webgl.addEventListener('dblclick', (ev) => {
    if (!state.currentData) return;
    const ink = pickInk(ev);
    if (ink === null) return;
    const L = state.currentData.layers[ink];
    if (L && L.manual && (L.manual.x || L.manual.y)) {
      L.manual.x = 0; L.manual.y = 0;
      toast(`「${L.ink.name}」版已归位`, 1600);
      syncUrl();
    }
  });

  // 键盘
  window.addEventListener('keydown', (ev) => {
    const tag = (ev.target && ev.target.tagName) || '';
    if (/INPUT|TEXTAREA|SELECT/.test(tag) || ev.metaKey || ev.ctrlKey || ev.altKey) return;
    const k = ev.key.toLowerCase();
    if (k === 'arrowright') { ev.preventDefault(); switchPlate((state.plateIdx + 1) % PLATES.length); }
    else if (k === 'arrowleft') { ev.preventDefault(); switchPlate((state.plateIdx + PLATES.length - 1) % PLATES.length); }
    else if (k === 'e') setExploded(!state.exploded);
    else if (k === 'm') setMisreg(!state.misreg);
    else if (k === 'r') dom.btnReplay.click();
    else if (k === 'g') randomMisreg();
    else if (k === '1' || k === '2' || k === '3') { if (state.misreg) setMisMode(MIS_MODES[Number(k) - 1], { pick: k === '1' }); }
    else if (k === 'escape') { if (state.isolated !== null) setIsolate(null); }
  });
}

// ---------------------------------------------------------------------------
// 图录
// ---------------------------------------------------------------------------

async function buildCatalogue() {
  dom.plateIndex.textContent = '';
  let totalInks = 0;
  const metas = await Promise.all(PLATES.map((p) => fetchMeta(p).catch(() => null)));

  PLATES.forEach((plate, idx) => {
    const meta = metas[idx];
    const inks = meta ? normalizeInks(meta.inks) : [];
    totalInks += inks.length;

    const art = document.createElement('article');
    art.className = 'idx-plate';
    art.dataset.slug = plate.slug;

    const thumbLink = document.createElement('a');
    thumbLink.className = 'idx-thumb-link';
    thumbLink.href = '#stage';
    thumbLink.setAttribute('aria-label', `在印画台打开《${plate.title}》`);
    const img = document.createElement('img');
    img.src = plate.raw;
    img.alt = `${plate.title} — ${plate.latin}`;
    img.loading = 'lazy';
    thumbLink.appendChild(img);
    thumbLink.addEventListener('click', (ev) => {
      ev.preventDefault();
      switchPlate(idx);
      dom.stage.scrollIntoView({ behavior: state.reducedMotion ? 'auto' : 'smooth', block: 'start' });
    });

    const head = document.createElement('div');
    head.className = 'idx-head';
    const no = document.createElement('span'); no.className = 'idx-no'; no.textContent = `PLATE ${plate.no} / ${plate.roman}`;
    const latinMini = document.createElement('span'); latinMini.className = 'idx-latin'; latinMini.textContent = plate.latin;
    head.append(no, latinMini);

    const titleWrap = document.createElement('div');
    titleWrap.className = 'idx-title-wrap';
    const h3 = document.createElement('h3'); h3.className = 'idx-title'; h3.textContent = plate.title;
    const proofStamp = document.createElement('span'); proofStamp.className = 'idx-proof'; proofStamp.textContent = '已验五版';
    titleWrap.append(h3, proofStamp);

    const story = document.createElement('p');
    story.className = 'idx-story';
    story.textContent = plate.story;

    const record = document.createElement('p');
    record.className = 'idx-record';
    const dE = meta && meta.fidelity && Number.isFinite(Number(meta.fidelity.delta_e_2000_mean)) ? Number(meta.fidelity.delta_e_2000_mean).toFixed(2) : '—';
    record.textContent = `印数 ${plate.edition || '—'} · ${plate.printed || '2026.12'} · 分版保真 ΔE ${dE}`;

    const inkBox = document.createElement('div');
    inkBox.className = 'idx-inks';
    inks.forEach((ink) => {
      const row = document.createElement('div');
      row.className = 'idx-ink';
      row.style.setProperty('--c', ink.hex);
      const dot = document.createElement('span'); dot.className = 'idx-ink-dot';
      const nm = document.createElement('span'); nm.className = 'idx-ink-name'; nm.textContent = ink.name;
      const la = document.createElement('span'); la.className = 'idx-ink-latin'; la.textContent = ink.latin;
      const pc = document.createElement('span'); pc.className = 'idx-ink-pct'; pc.textContent = formatPct(ink.coverage);
      row.append(dot, nm, la, pc);
      inkBox.appendChild(row);
    });

    art.append(thumbLink, head, titleWrap, story, record, inkBox);
    dom.plateIndex.appendChild(art);
  });
  dom.factInkTotal.textContent = String(totalInks || '—');
  refreshProofStamps();
}

// ---------------------------------------------------------------------------
// 导出海报
// ---------------------------------------------------------------------------

async function exportPoster() {
  const plate = PLATES[state.plateIdx];
  const data = state.currentData || state.dataCache.get(plate.slug);
  if (!data) { toast('印版还没调好，稍等一下'); return; }
  const btn = dom.btnExport;
  btn.disabled = true;
  try {
    const [img, noise] = await Promise.all([
      loadImage(plate.raw),
      loadImage('assets/noise.png').catch(() => null),
      ensureFonts([plate.title, plate.latin, plate.lede, '套色', 'SEPARATIONS', ...data.inks.map((x) => x.name + x.latin)]),
    ]);

    const W = 1600, H = 2380, M = 112;
    const canvas = document.createElement('canvas');
    canvas.width = W; canvas.height = H;
    const ctx = canvas.getContext('2d');

    // 纸
    ctx.fillStyle = PAPER_HEX;
    ctx.fillRect(0, 0, W, H);
    if (noise) {
      const pat = ctx.createPattern(noise, 'repeat');
      if (pat) { ctx.save(); ctx.globalAlpha = .55; ctx.fillStyle = pat; ctx.fillRect(0, 0, W, H); ctx.restore(); }
    }

    const INK = '#171614', INK2 = '#4B463D', INK3 = '#6E6757', LINE = '#CFC8B7', HAZE = '#40586B', VERM = '#B0402C';

    // 页眉
    drawRegMark(ctx, M + 28, 132, 25);
    ctx.fillStyle = INK;
    ctx.font = '700 36px "Noto Serif SC", serif';
    ctx.textBaseline = 'alphabetic';
    ctx.fillText('套色', M + 76, 145);
    ctx.font = '400 15px "Azeret Mono", monospace';
    setLS(ctx, '5px');
    ctx.fillStyle = INK3;
    ctx.fillText('SEPARATIONS', M + 170, 142);
    ctx.textAlign = 'right';
    ctx.font = '400 13px "Azeret Mono", monospace';
    setLS(ctx, '3px');
    ctx.fillText('卷一 · 试印本 / VOL. I — PROOF EDITION', W - M, 141);
    ctx.textAlign = 'left';
    setLS(ctx, '0px');
    ctx.strokeStyle = INK; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(M, 178); ctx.lineTo(W - M, 178); ctx.stroke();

    // 画
    const imgW = 1040;
    const imgH = Math.round(imgW * img.height / img.width);
    const ix = (W - imgW) / 2, iy = 230;
    ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, ix, iy, imgW, imgH);
    ctx.strokeStyle = 'rgba(23,22,20,.28)'; ctx.lineWidth = 1;
    ctx.strokeRect(ix - .5, iy - .5, imgW + 1, imgH + 1);
    drawCropMarks(ctx, ix, iy, imgW, imgH, 20, 'rgba(110,103,87,.75)');

    // 图注
    const yCap = iy + imgH + 42;
    ctx.font = '400 13px "Azeret Mono", monospace';
    setLS(ctx, '3px');
    ctx.fillStyle = INK3;
    ctx.fillText(`FIG. ${plate.no} — ${plate.title} / ${plate.latin}`, M, yCap);
    ctx.textAlign = 'right';
    ctx.fillText(`初版 · 2026 · ${plate.no} / ${pad2(PLATES.length)}`, W - M, yCap);
    ctx.textAlign = 'left';
    setLS(ctx, '0px');

    // 标题
    const yTitle = yCap + 150;
    ctx.fillStyle = INK;
    ctx.font = '700 94px "Noto Serif SC", serif';
    setLS(ctx, '6px');
    ctx.fillText(plate.title, M - 4, yTitle);
    ctx.font = 'italic 400 40px "EB Garamond", serif';
    ctx.fillStyle = HAZE;
    setLS(ctx, '8px');
    ctx.fillText(plate.latin, M + 2, yTitle + 66);
    setLS(ctx, '0px');

    // 题记
    ctx.font = '400 26px "Noto Serif SC", serif';
    ctx.fillStyle = INK2;
    setLS(ctx, '1.5px');
    const yLede = yTitle + 142;
    const lines = wrapText(ctx, plate.lede, 1080);
    lines.slice(0, 3).forEach((line, i) => ctx.fillText(line, M, yLede + i * 46));
    setLS(ctx, '0px');

    // 色版条
    const yInks = yLede + 46 * Math.min(3, lines.length) + 42;
    let x = M;
    ctx.font = '400 15px "Azeret Mono", monospace';
    data.inks.forEach((inkObj) => {
      ctx.fillStyle = inkObj.hex;
      ctx.beginPath(); ctx.arc(x + 8, yInks - 5, 8, 0, Math.PI * 2); ctx.fill();
      ctx.strokeStyle = 'rgba(23,22,20,.16)'; ctx.lineWidth = 1; ctx.stroke();
      ctx.fillStyle = INK;
      ctx.font = '400 20px "Noto Serif SC", serif';
      const nm = inkObj.name;
      ctx.fillText(nm, x + 26, yInks);
      const nw = ctx.measureText(nm).width;
      ctx.font = '400 13px "Azeret Mono", monospace';
      ctx.fillStyle = INK3;
      const pct = formatPct(inkObj.coverage);
      ctx.fillText(pct, x + 34 + nw, yInks - 1);
      const pw = ctx.measureText(pct).width;
      x += 34 + nw + pw + 38;
    });

    // 页脚
    const yRule = H - 172;
    ctx.strokeStyle = LINE; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.moveTo(M, yRule); ctx.lineTo(W - M, yRule); ctx.stroke();
    ctx.fillStyle = INK2;
    ctx.font = '400 20px "Noto Serif SC", serif';
    ctx.fillText('套色 SEPARATIONS — 六幅可拆版重印的复古套色画', M, yRule + 62);
    ctx.textAlign = 'right';
    ctx.font = '400 13px "Azeret Mono", monospace';
    setLS(ctx, '3px');
    ctx.fillStyle = INK3;
    ctx.fillText(`PLATE ${plate.no} / ${pad2(PLATES.length)} · MMXXVI`, W - M, yRule + 60);
    ctx.textAlign = 'left';
    setLS(ctx, '0px');
    ctx.fillStyle = VERM;
    ctx.font = '400 13px "Azeret Mono", monospace';
    setLS(ctx, '2px');
    ctx.fillText('纸 #F2EEE4 · 墨 ' + data.inks.map((x) => String(x.hex).toUpperCase()).join(' / '), M, yRule + 96);
    setLS(ctx, '0px');

    const blob = await new Promise((res) => canvas.toBlob(res, 'image/png'));
    if (!blob) throw new Error('导出失败');
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `套色-${plate.no}-${plate.title}.png`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    toast(`已收下《${plate.title}》海报 · 1600 × 2380`);
  } catch (err) {
    console.error(err);
    toast('导出没有成功：' + (err && err.message ? err.message : '请再试一次'), 4200);
  } finally {
    btn.disabled = false;
  }
}

function setLS(ctx, v) { if ('letterSpacing' in ctx) ctx.letterSpacing = v; }

function drawRegMark(ctx, cx, cy, r) {
  ctx.save();
  ctx.lineWidth = 4;
  ctx.strokeStyle = '#6E8CA6';
  ctx.beginPath(); ctx.arc(cx - 4, cy + 4, r, 0, Math.PI * 2); ctx.stroke();
  ctx.strokeStyle = '#B0402C';
  ctx.beginPath(); ctx.arc(cx + 4, cy - 3, r, 0, Math.PI * 2); ctx.stroke();
  ctx.strokeStyle = '#E5D3A3';
  ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.stroke();
  ctx.strokeStyle = '#171614';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.moveTo(cx, cy - r - 12); ctx.lineTo(cx, cy + r + 12);
  ctx.moveTo(cx - r - 12, cy); ctx.lineTo(cx + r + 12, cy);
  ctx.stroke();
  ctx.restore();
}

function drawCropMarks(ctx, x, y, w, h, len, color) {
  ctx.save();
  ctx.strokeStyle = color; ctx.lineWidth = 1;
  const off = 8;
  const seg = (x1, y1, x2, y2) => { ctx.beginPath(); ctx.moveTo(x1, y1); ctx.lineTo(x2, y2); ctx.stroke(); };
  seg(x - off - len, y, x - off, y); seg(x, y - off - len, x, y - off);
  seg(x + w + off, y, x + w + off + len, y); seg(x + w, y - off - len, x + w, y - off);
  seg(x - off - len, y + h, x - off, y + h); seg(x, y + h + off, x, y + h + off + len);
  seg(x + w + off, y + h, x + w + off + len, y + h); seg(x + w, y + h + off, x + w, y + h + off + len);
  ctx.restore();
}

function wrapText(ctx, text, maxWidth) {
  const lines = [];
  let cur = '';
  for (const ch of text) {
    const test = cur + ch;
    if (ctx.measureText(test).width > maxWidth && cur) {
      lines.push(cur);
      cur = ch;
    } else cur = test;
  }
  if (cur) lines.push(cur);
  return lines;
}

async function ensureFonts(texts) {
  try {
    const sample = texts.join('');
    const specs = [
      '700 94px "Noto Serif SC"', '400 26px "Noto Serif SC"', '400 20px "Noto Serif SC"',
      'italic 400 40px "EB Garamond"', '400 15px "Azeret Mono"', '400 13px "Azeret Mono"',
    ];
    await Promise.all(specs.map((s) => document.fonts.load(s, sample)));
    await document.fonts.ready;
  } catch (e) {}
}

// ---------------------------------------------------------------------------
// 启动
// ---------------------------------------------------------------------------

async function init() {
  loadProofState();
  buildPlateTabs();
  bindUI();

  try { audio = createAudioEngine(); } catch (e) { audio = null; }

  const deep = readDeepLink();
  if (deep.strength != null) state.misStrength = deep.strength;
  const deepMis = deep.mis ? normalizeMisMode(deep.mis) : null;
  if (deepMis) state.misMode = deepMis;
  updateMisUI();
  const startIdx = deep.plateIdx != null ? deep.plateIdx : 0;

  const ok = initThree();
  if (!ok) {
    // 无 WebGL 时仍把文案与图录撑起来
    setPlateMetaUI(PLATES[startIdx], null);
    const meta = await fetchMeta(PLATES[startIdx]).catch(() => null);
    if (meta) {
      const data = { plate: PLATES[startIdx], meta, inks: normalizeInks(meta.inks), layers: [] };
      state.currentData = data;
      renderInkList(data);
      state.currentData.layers = [];
    }
    buildCatalogue();
    return;
  }

  setPlateMetaUI(PLATES[startIdx], null);
  await switchPlate(startIdx, { initial: true, ink: deep.ink, mis: deepMis });
  buildCatalogue();
}

init();
