import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { PointerLockControls } from 'three/examples/jsm/controls/PointerLockControls.js';
import { VRMLoaderPlugin, VRMUtils } from '@pixiv/three-vrm';

const statusEl = document.getElementById('status');
const aiStateEl = document.getElementById('ai-state');
const blocker = document.getElementById('blocker');
const blockerTitle = document.getElementById('blocker-title');
const interactHint = document.getElementById('interact-hint');

// Elemen Chat Gaya Minecraft di Kiri Bawah
const mcChatEl = document.getElementById('mc-chat');
const mcMessagesEl = document.getElementById('mc-chat-messages');
const mcFormEl = document.getElementById('mc-chat-form');
const mcInputEl = document.getElementById('mc-chat-input');
const mcCloseBtn = document.getElementById('mc-chat-close');

// --- 1. Scene, Camera (First Person), Renderer ---
const scene = new THREE.Scene();
const skyColor = new THREE.Color(0x9bc7ea);
scene.background = skyColor;
scene.fog = new THREE.FogExp2(0xcde2f2, 0.022);

const EYE_HEIGHT = 1.65;
const camera = new THREE.PerspectiveCamera(68, window.innerWidth / window.innerHeight, 0.08, 180);

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
document.body.appendChild(renderer.domElement);

// --- 2. PointerLockControls & Perbaikan State Saat Chat Ditutup ---
const controls = new PointerLockControls(camera, document.body);
let isChatOpen = false;

const GESTURE_POOL = [
  'cheek_right',
  'cheek_left',
  'chin_think',
  'crossed_arms',
  'hip_hand',
  'wave_hi',
  'point_scold',
  'shy_hands'
];
const MOOD_POOL = ['surprised', 'angry', 'happy', 'relaxed', 'sad'];

let activeGesture = 'none';
let gestureBlend = 0;
let lastGestureIndex = -1;
let lastMoodIndex = -1;

function pickNextGesture() {
  let idx = Math.floor(Math.random() * GESTURE_POOL.length);
  if (idx === lastGestureIndex && GESTURE_POOL.length > 1) {
    idx = (idx + 1) % GESTURE_POOL.length;
  }
  lastGestureIndex = idx;
  return GESTURE_POOL[idx];
}

function pickNextMood(preferredMood = null) {
  if (preferredMood && MOOD_POOL.includes(preferredMood)) {
    lastMoodIndex = MOOD_POOL.indexOf(preferredMood);
    return preferredMood;
  }
  let idx = Math.floor(Math.random() * MOOD_POOL.length);
  if (idx === lastMoodIndex && MOOD_POOL.length > 1) {
    idx = (idx + 1) % MOOD_POOL.length;
  }
  lastMoodIndex = idx;
  return MOOD_POOL[idx];
}

function appendChatLine(sender, text, type = 'system') {
  const div = document.createElement('div');
  div.className = `chat-line chat-${type}`;
  if (type === 'system') {
    div.textContent = text;
  } else {
    div.textContent = `<${sender}> ${text}`;
  }
  mcMessagesEl.appendChild(div);
  mcMessagesEl.scrollTop = mcMessagesEl.scrollHeight;
  return div;
}

function facePlayerImmediately() {
  if (!companionVrm) return;
  const dx = camera.position.x - companionVrm.scene.position.x;
  const dz = camera.position.z - companionVrm.scene.position.z;
  companionVrm.scene.rotation.y = Math.atan2(dx, dz);
}

function openChat() {
  if (isChatOpen) return;
  isChatOpen = true;
  mcChatEl.style.display = 'flex';
  blocker.style.display = 'none';
  interactHint.style.display = 'none';

  // Reset tombol gerak agar tidak nyangkut saat chat dibuka
  for (const k of Object.keys(keys)) {
    keys[k] = false;
  }

  // Berhenti jalan/mengikuti dan hadap player + gestur awal
  aiState = 'idle';
  activeGesture = pickNextGesture();
  facePlayerImmediately();
  setExpressionImmediate(pickNextMood('surprised'), 0.55);

  if (document.pointerLockElement) {
    document.exitPointerLock();
  }

  if (mcMessagesEl.childElementCount === 0) {
    appendChatLine(
      'Model Pertama',
      'H-hah?! Jangan klik tiba-tiba gitu dong... b-bukan berarti aku kaget atau nungguin kamu ya!',
      'tsundere'
    );
  }
  setTimeout(() => mcInputEl.focus(), 10);
}

function closeChat() {
  if (!isChatOpen) return;
  isChatOpen = false;
  activeGesture = 'none';
  mcChatEl.style.display = 'none';
  mcInputEl.blur();
  stateTimer = 1.5 + Math.random() * 1.5;

  // Tampilkan overlay klik agar player bisa mengunci mouse & gerak WASD lagi dengan pasti
  blockerTitle.textContent = 'Klik untuk Kembali Gerak (WASD & Mouse)';
  blocker.style.display = 'flex';
}

mcCloseBtn.addEventListener('click', () => closeChat());

blocker.addEventListener('click', () => {
  if (!isChatOpen) {
    controls.lock();
  }
});

renderer.domElement.addEventListener('click', () => {
  if (!isChatOpen && !controls.isLocked && !isAimingAtCompanion) {
    controls.lock();
  }
});

controls.addEventListener('lock', () => {
  if (!isChatOpen) {
    blocker.style.display = 'none';
  }
});

controls.addEventListener('unlock', () => {
  if (!isChatOpen) {
    blockerTitle.textContent = 'Klik untuk Melanjutkan (Padang Rumput Berbukit)';
    blocker.style.display = 'flex';
    interactHint.style.display = 'none';
  }
});

scene.add(controls.object);

// --- 3. Pencahayaan Lembut ---
const hemiLight = new THREE.HemisphereLight(0xe6f2ff, 0x3b6626, 1.05);
scene.add(hemiLight);

const sunLight = new THREE.DirectionalLight(0xfff9eb, 1.35);
sunLight.position.set(16, 26, 14);
sunLight.castShadow = true;
sunLight.shadow.mapSize.set(1024, 1024);
sunLight.shadow.camera.near = 2;
sunLight.shadow.camera.far = 85;
const shadowBound = 26;
sunLight.shadow.camera.left = -shadowBound;
sunLight.shadow.camera.right = shadowBound;
sunLight.shadow.camera.top = shadowBound;
sunLight.shadow.camera.bottom = -shadowBound;
scene.add(sunLight);

// --- 4. Kontur Bukit & Tanah Ladang ---
function getTerrainHeight(x, z) {
  const distFromStart = Math.hypot(x, z + 2);
  const flatten = THREE.MathUtils.smoothstep(distFromStart, 2.0, 10.0);

  const hill1 = Math.sin(x * 0.065 + 0.6) * Math.cos(z * 0.055) * 2.4;
  const hill2 = Math.sin(x * 0.03 - z * 0.04) * 3.1;
  const ridge = Math.max(0, Math.sin(z * 0.075 + 1.2)) * 1.9;
  const micro = Math.sin(x * 0.25) * Math.cos(z * 0.25) * 0.14;

  return ((hill1 + hill2 + ridge) * flatten) + micro * 0.4;
}

const terrainGeo = new THREE.PlaneGeometry(160, 160, 128, 128);
terrainGeo.rotateX(-Math.PI / 2);
const posAttr = terrainGeo.attributes.position;
const terrainColors = new Float32Array(posAttr.count * 3);
const tempColor = new THREE.Color();

for (let i = 0; i < posAttr.count; i++) {
  const vx = posAttr.getX(i);
  const vz = posAttr.getZ(i);
  const vy = getTerrainHeight(vx, vz);
  posAttr.setY(i, vy);

  const patch = (Math.sin(vx * 0.14) * Math.cos(vz * 0.14) + 1) * 0.5;
  tempColor.setHSL(0.25 + patch * 0.03, 0.46, 0.24 + patch * 0.09);
  terrainColors[i * 3] = tempColor.r;
  terrainColors[i * 3 + 1] = tempColor.g;
  terrainColors[i * 3 + 2] = tempColor.b;
}
terrainGeo.setAttribute('color', new THREE.BufferAttribute(terrainColors, 3));
terrainGeo.computeVertexNormals();

const terrainMat = new THREE.MeshStandardMaterial({
  vertexColors: true,
  roughness: 0.95
});
const terrainMesh = new THREE.Mesh(terrainGeo, terrainMat);
terrainMesh.receiveShadow = true;
scene.add(terrainMesh);

camera.position.set(0, getTerrainHeight(0, 0) + EYE_HEIGHT, 0);

// --- 5. Awan 2D di Langit ---
function createCloudTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
  const puffs = [
    [62, 78, 28],
    [94, 60, 36],
    [134, 54, 42],
    [172, 66, 34],
    [198, 80, 24],
    [126, 78, 34]
  ];
  for (const [x, y, r] of puffs) {
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  const grad = ctx.createLinearGradient(0, 48, 0, 112);
  grad.addColorStop(0, 'rgba(255, 255, 255, 0)');
  grad.addColorStop(1, 'rgba(205, 226, 244, 0.42)');
  ctx.globalCompositeOperation = 'source-atop';
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 256, 128);
  ctx.globalCompositeOperation = 'source-over';

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

const cloudTexture = createCloudTexture();
const clouds = [];
for (let i = 0; i < 26; i++) {
  const mat = new THREE.SpriteMaterial({
    map: cloudTexture,
    transparent: true,
    opacity: 0.72 + Math.random() * 0.2,
    depthWrite: false,
    fog: false
  });
  const sprite = new THREE.Sprite(mat);
  const angle = Math.random() * Math.PI * 2;
  const dist = 38 + Math.random() * 58;
  const scale = 15 + Math.random() * 14;
  sprite.position.set(
    Math.cos(angle) * dist,
    16 + Math.random() * 16,
    Math.sin(angle) * dist
  );
  sprite.scale.set(scale * 2.1, scale * 0.88, 1);
  scene.add(sprite);
  clouds.push({ sprite, speed: 0.45 + Math.random() * 0.75 });
}

// --- 6. Rumput Bergoyang Karena Angin ---
const GRASS_COUNT = 5500;
const GRASS_RANGE = 42;

const bladeGeo = new THREE.ConeGeometry(0.055, 0.58, 3);
bladeGeo.translate(0, 0.29, 0);

const grassMat = new THREE.MeshStandardMaterial({
  color: 0xffffff,
  roughness: 0.86,
  flatShading: true
});

grassMat.onBeforeCompile = (shader) => {
  shader.uniforms.uTime = { value: 0 };
  shader.vertexShader = shader.vertexShader
    .replace(
      '#include <common>',
      `#include <common>
      uniform float uTime;`
    )
    .replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
      vec4 worldInst = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
      float sway = sin(uTime * 1.85 + worldInst.x * 0.32 + worldInst.z * 0.24) * 0.15;
      float gust = sin(uTime * 0.75 + worldInst.x * 0.1 + worldInst.z * 0.08) * 0.09;
      float hFactor = clamp(position.y / 0.58, 0.0, 1.0);
      transformed.x += (sway + gust) * hFactor * hFactor;
      transformed.z += sway * 0.45 * hFactor * hFactor;`
    );
  grassMat.userData.shader = shader;
};

const grassMesh = new THREE.InstancedMesh(bladeGeo, grassMat, GRASS_COUNT);
const dummy = new THREE.Object3D();

for (let i = 0; i < GRASS_COUNT; i++) {
  const x = (Math.random() - 0.5) * GRASS_RANGE * 2;
  const z = (Math.random() - 0.5) * GRASS_RANGE * 2;
  const y = getTerrainHeight(x, z);
  const scaleY = 0.65 + Math.random() * 1.1;
  const scaleXZ = 0.8 + Math.random() * 0.65;

  dummy.position.set(x, y - 0.02, z);
  dummy.rotation.set(0, Math.random() * Math.PI * 2, (Math.random() - 0.5) * 0.22);
  dummy.scale.set(scaleXZ, scaleY, scaleXZ);
  dummy.updateMatrix();
  grassMesh.setMatrixAt(i, dummy.matrix);

  tempColor.setHSL(0.22 + (Math.random() - 0.5) * 0.07, 0.48 + Math.random() * 0.18, 0.28 + Math.random() * 0.18);
  grassMesh.setColorAt(i, tempColor);
}
grassMesh.instanceMatrix.needsUpdate = true;
if (grassMesh.instanceColor) grassMesh.instanceColor.needsUpdate = true;
scene.add(grassMesh);

// --- 7. Bunga Kecil Kuning & Putih ---
const FLOWER_COUNT = 520;
const flowerStemGeo = new THREE.CylinderGeometry(0.011, 0.014, 0.3, 4);
flowerStemGeo.translate(0, 0.15, 0);
const flowerStemMat = new THREE.MeshStandardMaterial({ color: 0x3b6e22, roughness: 0.9 });
const flowerStems = new THREE.InstancedMesh(flowerStemGeo, flowerStemMat, FLOWER_COUNT);

const flowerHeadGeo = new THREE.SphereGeometry(0.065, 6, 5);
flowerHeadGeo.scale(1.15, 0.5, 1.15);
const flowerHeadMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.55 });
const flowerHeads = new THREE.InstancedMesh(flowerHeadGeo, flowerHeadMat, FLOWER_COUNT);

const flowerColors = [0xffe047, 0xfffbeb, 0xfacc15, 0xffffff, 0xfef08a, 0xe9d5ff];

for (let i = 0; i < FLOWER_COUNT; i++) {
  const clusterAngle = (i % 24) * 2.39996;
  const clusterRadius = 2 + ((i * 19) % 36);
  const cx = Math.cos(clusterAngle) * clusterRadius;
  const cz = Math.sin(clusterAngle) * clusterRadius;

  const x = cx + (Math.random() - 0.5) * 4.5;
  const z = cz + (Math.random() - 0.5) * 4.5;
  const y = getTerrainHeight(x, z);
  const s = 0.7 + Math.random() * 0.75;

  dummy.position.set(x, y, z);
  dummy.rotation.set(0, Math.random() * Math.PI * 2, (Math.random() - 0.5) * 0.16);
  dummy.scale.set(s, s, s);
  dummy.updateMatrix();
  flowerStems.setMatrixAt(i, dummy.matrix);

  dummy.position.set(x, y + 0.29 * s, z);
  dummy.rotation.set(0, Math.random() * Math.PI * 2, 0);
  dummy.scale.set(s, s, s);
  dummy.updateMatrix();
  flowerHeads.setMatrixAt(i, dummy.matrix);

  tempColor.setHex(flowerColors[i % flowerColors.length]);
  flowerHeads.setColorAt(i, tempColor);
}
flowerStems.instanceMatrix.needsUpdate = true;
flowerHeads.instanceMatrix.needsUpdate = true;
if (flowerHeads.instanceColor) flowerHeads.instanceColor.needsUpdate = true;
scene.add(flowerStems);
scene.add(flowerHeads);

// --- 8. Bebatuan Alami & Pohon Pinus/Rimbun ---
const rockColliders = [];

const rockGeo = new THREE.DodecahedronGeometry(0.9, 1);
const rockPos = rockGeo.attributes.position;
for (let i = 0; i < rockPos.count; i++) {
  const vx = rockPos.getX(i);
  const vy = rockPos.getY(i);
  const vz = rockPos.getZ(i);
  const jitter = 0.82 + 0.28 * Math.sin(vx * 4.1 + vz * 3.7);
  rockPos.setXYZ(i, vx * jitter, vy * 0.58 * jitter, vz * jitter);
}
rockGeo.computeVertexNormals();
const rockMat = new THREE.MeshStandardMaterial({ color: 0x6b7280, roughness: 0.92, flatShading: true });

const rockCoords = [
  [-5.5, -6.5, 1.1],
  [-3.8, -7.2, 0.85],
  [7.5, -11.0, 1.3],
  [-11.0, -14.0, 1.4],
  [12.0, -5.0, 0.95],
  [-8.5, 6.0, 1.15],
  [9.5, 8.5, 1.05]
];

for (const [rx, rz, rScale] of rockCoords) {
  const ry = getTerrainHeight(rx, rz);
  const rock = new THREE.Mesh(rockGeo, rockMat);
  rock.position.set(rx, ry + 0.22 * rScale, rz);
  rock.scale.setScalar(rScale);
  rock.rotation.set(0.1, Math.random() * Math.PI * 2, -0.08);
  rock.castShadow = true;
  rock.receiveShadow = true;
  scene.add(rock);
  rockColliders.push({ x: rx, z: rz, radius: 0.85 * rScale });
}

const trunkMat = new THREE.MeshStandardMaterial({ color: 0x4a3525, roughness: 0.95 });
const pineMat = new THREE.MeshStandardMaterial({ color: 0x284b26, roughness: 0.88, flatShading: true });
const leafMat = new THREE.MeshStandardMaterial({ color: 0x3b6e2c, roughness: 0.85, flatShading: true });

function createPineTree(heightScale = 1.0) {
  const group = new THREE.Group();
  const trunkH = 3.2 * heightScale;
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.14 * heightScale, 0.24 * heightScale, trunkH, 7), trunkMat);
  trunk.position.y = trunkH * 0.5;
  trunk.castShadow = true;
  group.add(trunk);

  const layers = 4;
  for (let i = 0; i < layers; i++) {
    const t = i / (layers - 1);
    const radius = (1.45 - t * 0.82) * heightScale;
    const coneH = (2.3 - t * 0.45) * heightScale;
    const cone = new THREE.Mesh(new THREE.ConeGeometry(radius, coneH, 7), pineMat);
    cone.position.y = trunkH * 0.72 + i * (1.25 * heightScale);
    cone.castShadow = true;
    cone.receiveShadow = true;
    group.add(cone);
  }
  return group;
}

function createBroadTree(scale = 1.0) {
  const group = new THREE.Group();
  const trunkH = 2.5 * scale;
  const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.16 * scale, 0.26 * scale, trunkH, 7), trunkMat);
  trunk.position.y = trunkH * 0.5;
  trunk.castShadow = true;
  group.add(trunk);

  const puffOffsets = [
    [0, trunkH + 0.9 * scale, 0, 1.65 * scale],
    [-0.9 * scale, trunkH + 0.5 * scale, 0.4 * scale, 1.2 * scale],
    [0.95 * scale, trunkH + 0.6 * scale, -0.35 * scale, 1.25 * scale],
    [0.1 * scale, trunkH + 1.55 * scale, 0.2 * scale, 1.15 * scale]
  ];
  for (const [px, py, pz, pr] of puffOffsets) {
    const crown = new THREE.Mesh(new THREE.DodecahedronGeometry(pr, 1), leafMat);
    crown.position.set(px, py, pz);
    crown.castShadow = true;
    crown.receiveShadow = true;
    group.add(crown);
  }
  return group;
}

const treePlacements = [
  { type: 'pine', x: -10, z: -18, s: 1.45 },
  { type: 'pine', x: -3.5, z: -22, s: 1.6 },
  { type: 'pine', x: 3.5, z: -24, s: 1.5 },
  { type: 'pine', x: 11, z: -19, s: 1.55 },
  { type: 'pine', x: 16, z: -15, s: 1.35 },
  { type: 'broad', x: -15, z: -12, s: 1.3 },
  { type: 'broad', x: 18, z: -9, s: 1.4 },
  { type: 'pine', x: -20, z: -8, s: 1.3 },
  { type: 'pine', x: 22, z: -3, s: 1.4 },
  { type: 'broad', x: -16, z: 7, s: 1.25 },
  { type: 'pine', x: 15, z: 12, s: 1.35 },
  { type: 'pine', x: -6, z: -29, s: 1.7 },
  { type: 'pine', x: 7, z: -31, s: 1.65 }
];

for (const tp of treePlacements) {
  const tree = tp.type === 'pine' ? createPineTree(tp.s) : createBroadTree(tp.s);
  const ty = getTerrainHeight(tp.x, tp.z);
  tree.position.set(tp.x, ty - 0.1, tp.z);
  tree.rotation.y = Math.random() * Math.PI * 2;
  scene.add(tree);
  rockColliders.push({ x: tp.x, z: tp.z, radius: 0.45 * tp.s });
}

// --- 9. Input Gerak Player ---
const keys = {};
window.addEventListener('keydown', (e) => {
  keys[e.code] = true;
  if (e.code === 'Escape' && isChatOpen) {
    closeChat();
  }
});
window.addEventListener('keyup', (e) => (keys[e.code] = false));

// --- 10. Muat VRM 1.0 (model-pertama) & Ekspresi Dinamis ---
let companionVrm = null;
const targetExpressions = {
  happy: 0,
  angry: 0,
  sad: 0,
  surprised: 0,
  relaxed: 0.35
};
const currentExpressions = {
  happy: 0,
  angry: 0,
  sad: 0,
  surprised: 0,
  relaxed: 0.35
};

function setExpressionImmediate(mood, intensity = 0.65) {
  for (const k of Object.keys(targetExpressions)) {
    targetExpressions[k] = 0;
  }
  targetExpressions[mood] = intensity;
}

function analyzeTypedTextEmotion(text) {
  const lower = text.toLowerCase();
  if (!lower.trim()) {
    return { mood: pickNextMood('relaxed'), intensity: 0.4, gesture: pickNextGesture() };
  }
  if (/(cantik|imut|lucu|manis|suka|sayang|cinta|gombal|pipi|blush)/.test(lower)) {
    return { mood: pickNextMood('surprised'), intensity: 0.75, gesture: pickNextGesture() };
  }
  if (/(marah|kesel|bodoh|benci|ngambek|jelek|payah|nyebelin|cih)/.test(lower)) {
    return { mood: pickNextMood('angry'), intensity: 0.78, gesture: pickNextGesture() };
  }
  if (/(sedih|nangis|sendiri|sepi|kecewa|maaf|galau)/.test(lower)) {
    return { mood: pickNextMood('sad'), intensity: 0.68, gesture: pickNextGesture() };
  }
  if (/(seneng|senang|bagus|keren|hebat|ayo|jalan|bunga|rumput|awan)/.test(lower)) {
    return { mood: pickNextMood('happy'), intensity: 0.68, gesture: pickNextGesture() };
  }
  return { mood: pickNextMood(), intensity: 0.55, gesture: pickNextGesture() };
}

function updateExpressions(dt) {
  if (!companionVrm || !companionVrm.expressionManager) return;
  const em = companionVrm.expressionManager;
  for (const name of Object.keys(targetExpressions)) {
    currentExpressions[name] = THREE.MathUtils.lerp(
      currentExpressions[name],
      targetExpressions[name],
      Math.min(1, 10 * dt)
    );
    em.setValue(name, currentExpressions[name]);
  }
}

const loader = new GLTFLoader();
loader.register((parser) => new VRMLoaderPlugin(parser));

loader.load(
  '/models/model-pertama.vrm',
  (gltf) => {
    const vrm = gltf.userData.vrm;
    VRMUtils.removeUnnecessaryVertices(gltf.scene);
    VRMUtils.removeUnnecessaryJoints(gltf.scene);

    vrm.scene.traverse((obj) => {
      if (obj.isMesh) {
        obj.castShadow = true;
        obj.receiveShadow = true;
      }
    });

    companionVrm = vrm;
    const startX = 1.35;
    const startZ = -2.6;
    companionVrm.scene.position.set(startX, getTerrainHeight(startX, startZ), startZ);
    scene.add(companionVrm.scene);

    if (statusEl) {
      statusEl.textContent = 'Status: model-pertama aktif';
    }
  },
  (progress) => {
    if (progress.total > 0 && statusEl) {
      const pct = Math.round((progress.loaded / progress.total) * 100);
      statusEl.textContent = `Memuat model VRM... ${pct}%`;
    }
  },
  (error) => {
    console.error('Gagal memuat VRM:', error);
    if (statusEl) {
      statusEl.textContent = 'Status: taruh model-pertama.vrm di folder public/models/';
    }
  }
);

// --- 11. Raycast Klik Model Pertama untuk Membuka Obrolan ---
const raycaster = new THREE.Raycaster();
const centerNDC = new THREE.Vector2(0, 0);
const INTERACT_MAX_DIST = 6.5;
let isAimingAtCompanion = false;

function checkCompanionAim() {
  if (!companionVrm || !controls.isLocked || isChatOpen) {
    isAimingAtCompanion = false;
    interactHint.style.display = 'none';
    return;
  }

  const dist = camera.position.distanceTo(companionVrm.scene.position);
  if (dist > INTERACT_MAX_DIST) {
    isAimingAtCompanion = false;
    interactHint.style.display = 'none';
    return;
  }

  raycaster.setFromCamera(centerNDC, camera);
  const hits = raycaster.intersectObject(companionVrm.scene, true);
  isAimingAtCompanion = hits.length > 0;
  interactHint.style.display = isAimingAtCompanion ? 'block' : 'none';
}

window.addEventListener('mousedown', (e) => {
  if (e.button !== 0 || isChatOpen) return;
  if (controls.isLocked && isAimingAtCompanion) {
    openChat();
  }
});

// --- 12. Perubahan Ekspresi & Gestur Tiap Kirim Pesan Lokal Tsundere ---
function generateLocalTsundereReply(rawMessage, chosenMood, chosenGesture) {
  const msg = rawMessage.trim();
  const lower = msg.toLowerCase();

  if (!msg) {
    return 'Hmph! Ngomong yang jelas dong, jangan diem aja!';
  }

  if (/^(halo|hai|hi|hey|pagi|siang|sore|malam|permisi)/.test(lower)) {
    const list = [
      'H-hai! Jangan nyapa tiba-tiba gitu dong... b-bukan berarti aku seneng ya!',
      'Cih, baru kelihatan? Kirain kamu udah lupa sama aku di bukit ini.',
      'Mmph... yaudah, hai. Tapi jangan ngarep aku bakal senyum lebar!'
    ];
    return list[Math.floor(Math.random() * list.length)];
  }

  if (chosenMood === 'surprised') {
    const list = [
      'A-apaan sih ngomong kayak gitu mendadak?! Pipiku nggak panas ya! B-bukan berarti aku nggak suka...',
      'Hmph! Gombal mulu dari tadi. Tapi... yaudah sih, lumayan juga.',
      'I-ih! Ngomong apaan coba?! Awas aja kalau kamu bercanda!'
    ];
    return list[Math.floor(Math.random() * list.length)];
  }

  if (chosenMood === 'angry') {
    const list = [
      'Hmph! Aku nggak marah ya! Cuma... sedikit kesel aja sama omonganmu!',
      'Cih, nyebelin banget sih. Tapi yaudah deh, aku masih mau dengerin.',
      'B-bukan berarti aku ngambek! Jangan asal nuduh gitu dong!'
    ];
    return list[Math.floor(Math.random() * list.length)];
  }

  if (chosenMood === 'sad') {
    const list = [
      'Mmph... kalau kamu kayak gitu, aku juga jadi nggak enak hati tau. Tapi... yaudah, jangan terlalu dipikirin.',
      'Hmph, jangan pasang muka lesu di tengah padang rumput kayak gini. Aku di sini kok... b-bukan karena kasihan ya!',
      'Cih, lemah banget sih. Tapi kalau mau cerita, ya... ngomong aja.'
    ];
    return list[Math.floor(Math.random() * list.length)];
  }

  if (chosenMood === 'happy') {
    const list = [
      'Hmph, yaudah deh... lumayan juga sih. Tapi jangan sampai kepedean ya!',
      'B-bukan berarti aku ikut seneng ya... cuma suasananya emang lagi pas aja.',
      'Oke! Tapi kalau kamu keasikan sendiri, jangan tinggalin aku!'
    ];
    return list[Math.floor(Math.random() * list.length)];
  }

  const general = [
    `Hmph, ngomong "${msg}" segala... yaudah deh, aku dengerin kok.`,
    `Cih, "${msg}" ya? Aneh-aneh aja kamu ini, tapi lanjutin aja kalau mau ngomong.`,
    `Mmph... soal "${msg}" ya? B-bukan berarti aku peduli banget, tapi masuk akal juga sih.`
  ];
  return general[Math.floor(Math.random() * general.length)];
}

mcFormEl.addEventListener('submit', (e) => {
  e.preventDefault();
  const userText = mcInputEl.value.trim();
  if (!userText) return;

  appendChatLine('Kamu', userText, 'player');
  mcInputEl.value = '';
  facePlayerImmediately();

  // Setiap kali player kirim pesan, ekspresi dan gestur tangan selalu berganti
  const reaction = analyzeTypedTextEmotion(userText);
  setExpressionImmediate(reaction.mood, reaction.intensity);
  activeGesture = reaction.gesture;
  gestureBlend = 0.25;

  setTimeout(() => {
    const reply = generateLocalTsundereReply(userText, reaction.mood, reaction.gesture);
    appendChatLine('Model Pertama', reply, 'tsundere');
  }, 200);
});

// --- 13. Collision Player <-> Model Pertama & Rintangan ---
const PLAYER_RADIUS = 0.42;
const COMPANION_RADIUS = 0.42;
const MIN_SEPARATION = PLAYER_RADIUS + COMPANION_RADIUS;

function pushOutOfObstacles(x, z, entityRadius) {
  let px = x;
  let pz = z;
  for (const obs of rockColliders) {
    const minDist = entityRadius + obs.radius;
    let dx = px - obs.x;
    let dz = pz - obs.z;
    const distSq = dx * dx + dz * dz;
    if (distSq < minDist * minDist) {
      const dist = Math.sqrt(distSq) || 0.0001;
      const overlap = minDist - dist;
      px += (dx / dist) * overlap;
      pz += (dz / dist) * overlap;
    }
  }
  return { x: px, z: pz };
}

function resolveCollision(moverIsPlayer = true) {
  const pushedPlayer = pushOutOfObstacles(camera.position.x, camera.position.z, PLAYER_RADIUS);
  camera.position.x = pushedPlayer.x;
  camera.position.z = pushedPlayer.z;

  if (!companionVrm) return;
  const cPos = companionVrm.scene.position;
  const pushedComp = pushOutOfObstacles(cPos.x, cPos.z, COMPANION_RADIUS);
  cPos.x = pushedComp.x;
  cPos.z = pushedComp.z;

  let dx = camera.position.x - cPos.x;
  let dz = camera.position.z - cPos.z;
  const distSq = dx * dx + dz * dz;

  if (distSq < MIN_SEPARATION * MIN_SEPARATION) {
    const dist = Math.sqrt(distSq) || 0.0001;
    const overlap = MIN_SEPARATION - dist;
    dx /= dist;
    dz /= dist;

    if (moverIsPlayer) {
      camera.position.x += dx * overlap;
      camera.position.z += dz * overlap;
    } else {
      cPos.x -= dx * overlap;
      cPos.z -= dz * overlap;
    }
  }

  cPos.y = getTerrainHeight(cPos.x, cPos.z);
  camera.position.y = getTerrainHeight(camera.position.x, camera.position.z) + EYE_HEIGHT;
}

// --- 14. AI Mandiri Pendamping & Variasi Gestur Tangan saat Interaksi ---
let aiState = 'idle';
let stateTimer = 2.5;
const wanderTarget = new THREE.Vector3(1.35, 0, -2.6);
const currentTarget = new THREE.Vector3();
const toTarget = new THREE.Vector3();

const FOLLOW_START_DIST = 4.2;
const FOLLOW_STOP_DIST = 2.1;
const WANDER_RADIUS = 3.2;
const WALK_SPEED = 1.6;
const FOLLOW_SPEED = 3.3;

let walkPhase = 0;
let walkBlend = 0;
let idleTime = 0;

function normalizeAngleDiff(angle) {
  while (angle > Math.PI) angle -= Math.PI * 2;
  while (angle < -Math.PI) angle += Math.PI * 2;
  return angle;
}

function pickRandomWanderPoint(centerX, centerZ) {
  const angle = Math.random() * Math.PI * 2;
  const r = 1.6 + Math.random() * (WANDER_RADIUS - 1.6);
  const wx = centerX + Math.cos(angle) * r;
  const wz = centerZ + Math.sin(angle) * r;
  wanderTarget.set(wx, getTerrainHeight(wx, wz), wz);
}

function applyNaturalPose(vrm, phase, blend, t, gBlend, gestureType) {
  const humanoid = vrm.humanoid;
  if (!humanoid) return;

  const leftUpperArm = humanoid.getNormalizedBoneNode('leftUpperArm');
  const rightUpperArm = humanoid.getNormalizedBoneNode('rightUpperArm');
  const leftLowerArm = humanoid.getNormalizedBoneNode('leftLowerArm');
  const rightLowerArm = humanoid.getNormalizedBoneNode('rightLowerArm');
  const leftUpperLeg = humanoid.getNormalizedBoneNode('leftUpperLeg');
  const rightUpperLeg = humanoid.getNormalizedBoneNode('rightUpperLeg');
  const leftLowerLeg = humanoid.getNormalizedBoneNode('leftLowerLeg');
  const rightLowerLeg = humanoid.getNormalizedBoneNode('rightLowerLeg');
  const spine = humanoid.getNormalizedBoneNode('spine');
  const head = humanoid.getNormalizedBoneNode('head');

  const breathe = Math.sin(t * 2.1) * 0.03;
  const legSwing = Math.sin(phase) * 0.45 * blend;
  const leftKneeBend = Math.max(0, -Math.sin(phase + 0.5)) * 0.55 * blend;
  const rightKneeBend = Math.max(0, Math.sin(phase + 0.5)) * 0.55 * blend;

  const armDownZ = 1.28;
  const armSwayZ = Math.sin(t * 1.6) * 0.03;
  const armSwingX = Math.sin(phase) * 0.35 * blend;

  let rUpperZ = armDownZ + armSwayZ;
  let rUpperX = armSwingX + breathe * 0.5;
  let rLowerY = 0.18 + Math.max(0, -armSwingX) * 0.25;
  let rLowerZ = 0;

  let lUpperZ = -(armDownZ + armSwayZ);
  let lUpperX = -armSwingX + breathe * 0.5;
  let lLowerY = -0.18 - Math.max(0, armSwingX) * 0.25;
  let lLowerZ = 0;

  let headTiltZ = Math.sin(t * 1.4) * 0.025;
  let headPitchX = breathe * 0.4;
  let headYawY = 0;

  if (gBlend > 0.001) {
    const motionWave = Math.sin(t * 5.0) * 0.06;

    if (gestureType === 'cheek_right') {
      rUpperZ = THREE.MathUtils.lerp(rUpperZ, 0.4, gBlend);
      rUpperX = THREE.MathUtils.lerp(rUpperX, -0.9 + motionWave * 0.5, gBlend);
      rLowerY = THREE.MathUtils.lerp(rLowerY, 1.38, gBlend);
      rLowerZ = THREE.MathUtils.lerp(rLowerZ, 0.55, gBlend);
      headTiltZ = THREE.MathUtils.lerp(headTiltZ, 0.14, gBlend);
    } else if (gestureType === 'cheek_left') {
      lUpperZ = THREE.MathUtils.lerp(lUpperZ, -0.4, gBlend);
      lUpperX = THREE.MathUtils.lerp(lUpperX, -0.9 + motionWave * 0.5, gBlend);
      lLowerY = THREE.MathUtils.lerp(lLowerY, -1.38, gBlend);
      lLowerZ = THREE.MathUtils.lerp(lLowerZ, -0.55, gBlend);
      headTiltZ = THREE.MathUtils.lerp(headTiltZ, -0.14, gBlend);
    } else if (gestureType === 'chin_think') {
      rUpperZ = THREE.MathUtils.lerp(rUpperZ, 0.52, gBlend);
      rUpperX = THREE.MathUtils.lerp(rUpperX, -1.04 + motionWave * 0.4, gBlend);
      rLowerY = THREE.MathUtils.lerp(rLowerY, 1.54, gBlend);
      rLowerZ = THREE.MathUtils.lerp(rLowerZ, 0.42, gBlend);
      headTiltZ = THREE.MathUtils.lerp(headTiltZ, -0.09, gBlend);
      headPitchX = THREE.MathUtils.lerp(headPitchX, 0.12, gBlend);
    } else if (gestureType === 'crossed_arms') {
      rUpperZ = THREE.MathUtils.lerp(rUpperZ, 0.74, gBlend);
      rUpperX = THREE.MathUtils.lerp(rUpperX, -0.55, gBlend);
      rLowerY = THREE.MathUtils.lerp(rLowerY, 1.18, gBlend);

      lUpperZ = THREE.MathUtils.lerp(lUpperZ, -0.74, gBlend);
      lUpperX = THREE.MathUtils.lerp(lUpperX, -0.55, gBlend);
      lLowerY = THREE.MathUtils.lerp(lLowerY, -1.18, gBlend);
      headYawY = THREE.MathUtils.lerp(headYawY, Math.sin(t * 2.2) * 0.12, gBlend);
    } else if (gestureType === 'hip_hand') {
      lUpperZ = THREE.MathUtils.lerp(lUpperZ, -0.95, gBlend);
      lUpperX = THREE.MathUtils.lerp(lUpperX, -0.15, gBlend);
      lLowerY = THREE.MathUtils.lerp(lLowerY, -0.95, gBlend);
      rUpperX = THREE.MathUtils.lerp(rUpperX, -0.25 + motionWave, gBlend);
      headTiltZ = THREE.MathUtils.lerp(headTiltZ, -0.08, gBlend);
    } else if (gestureType === 'wave_hi') {
      rUpperZ = THREE.MathUtils.lerp(rUpperZ, 0.25, gBlend);
      rUpperX = THREE.MathUtils.lerp(rUpperX, -0.45, gBlend);
      rLowerY = THREE.MathUtils.lerp(rLowerY, 0.85, gBlend);
      rLowerZ = THREE.MathUtils.lerp(rLowerZ, 0.45 + Math.sin(t * 8.0) * 0.28, gBlend);
    } else if (gestureType === 'point_scold') {
      rUpperZ = THREE.MathUtils.lerp(rUpperZ, 0.48, gBlend);
      rUpperX = THREE.MathUtils.lerp(rUpperX, -1.15 + motionWave * 0.6, gBlend);
      rLowerY = THREE.MathUtils.lerp(rLowerY, 0.25, gBlend);
      headPitchX = THREE.MathUtils.lerp(headPitchX, 0.08, gBlend);
    } else if (gestureType === 'shy_hands') {
      rUpperZ = THREE.MathUtils.lerp(rUpperZ, 0.65, gBlend);
      rUpperX = THREE.MathUtils.lerp(rUpperX, -0.72, gBlend);
      rLowerY = THREE.MathUtils.lerp(rLowerY, 1.32, gBlend);

      lUpperZ = THREE.MathUtils.lerp(lUpperZ, -0.65, gBlend);
      lUpperX = THREE.MathUtils.lerp(lUpperX, -0.72, gBlend);
      lLowerY = THREE.MathUtils.lerp(lLowerY, -1.32, gBlend);
      headPitchX = THREE.MathUtils.lerp(headPitchX, 0.14, gBlend);
    }
  }

  if (leftUpperArm) {
    leftUpperArm.rotation.z = lUpperZ;
    leftUpperArm.rotation.x = lUpperX;
  }
  if (rightUpperArm) {
    rightUpperArm.rotation.z = rUpperZ;
    rightUpperArm.rotation.x = rUpperX;
  }

  if (leftLowerArm) {
    leftLowerArm.rotation.y = lLowerY;
    leftLowerArm.rotation.z = lLowerZ;
  }
  if (rightLowerArm) {
    rightLowerArm.rotation.y = rLowerY;
    rightLowerArm.rotation.z = rLowerZ;
  }

  if (leftUpperLeg) leftUpperLeg.rotation.x = legSwing;
  if (rightUpperLeg) rightUpperLeg.rotation.x = -legSwing;
  if (leftLowerLeg) leftLowerLeg.rotation.x = -leftKneeBend;
  if (rightLowerLeg) rightLowerLeg.rotation.x = -rightKneeBend;

  if (spine) spine.rotation.x = breathe * (1 - gBlend * 0.5);
  if (head) {
    head.rotation.z = headTiltZ;
    head.rotation.x = headPitchX;
    head.rotation.y = headYawY;
  }
}

// --- 15. Loop Utama ---
const clock = new THREE.Clock();

function updatePlayer(dt) {
  if (!controls.isLocked || isChatOpen) {
    camera.position.y = getTerrainHeight(camera.position.x, camera.position.z) + EYE_HEIGHT;
    return;
  }

  const speed = 3.8;
  let forwardInput = 0;
  let rightInput = 0;

  if (keys['KeyW'] || keys['ArrowUp']) forwardInput += 1;
  if (keys['KeyS'] || keys['ArrowDown']) forwardInput -= 1;
  if (keys['KeyD'] || keys['ArrowRight']) rightInput += 1;
  if (keys['KeyA'] || keys['ArrowLeft']) rightInput -= 1;

  if (forwardInput !== 0 || rightInput !== 0) {
    const len = Math.hypot(forwardInput, rightInput);
    controls.moveForward((forwardInput / len) * speed * dt);
    controls.moveRight((rightInput / len) * speed * dt);
  }

  resolveCollision(true);
}

function updateCompanion(dt) {
  if (!companionVrm) return;

  idleTime += dt;
  const pos = companionVrm.scene.position;
  let isMoving = false;

  if (isChatOpen) {
    aiState = 'idle';
    isMoving = false;
    facePlayerImmediately();
  } else {
    const distToPlayer = Math.hypot(camera.position.x - pos.x, camera.position.z - pos.z);

    if (distToPlayer > FOLLOW_START_DIST) {
      aiState = 'follow';
    } else if (aiState === 'follow' && distToPlayer <= FOLLOW_STOP_DIST) {
      aiState = 'idle';
      stateTimer = 2.0 + Math.random() * 2.5;
    } else if (aiState !== 'follow') {
      stateTimer -= dt;
      if (stateTimer <= 0) {
        if (aiState === 'idle') {
          aiState = 'wander';
          pickRandomWanderPoint(camera.position.x, camera.position.z);
          stateTimer = 4.0 + Math.random() * 3.0;
        } else {
          aiState = 'idle';
          stateTimer = 2.5 + Math.random() * 3.5;
        }
      }
    }

    let speed = 0;
    if (aiState === 'follow') {
      currentTarget.set(camera.position.x, 0, camera.position.z);
      speed = FOLLOW_SPEED;
      isMoving = distToPlayer > FOLLOW_STOP_DIST;
    } else if (aiState === 'wander') {
      currentTarget.copy(wanderTarget);
      speed = WALK_SPEED;
      const distToWander = Math.hypot(currentTarget.x - pos.x, currentTarget.z - pos.z);
      if (distToWander < 0.35) {
        aiState = 'idle';
        stateTimer = 2.5 + Math.random() * 3.0;
        isMoving = false;
      } else {
        isMoving = true;
      }
    }

    if (isMoving) {
      toTarget.subVectors(currentTarget, pos);
      toTarget.y = 0;
      const dist = toTarget.length();
      if (dist > 0.01) {
        toTarget.normalize();
        const step = Math.min(speed * dt, dist);
        pos.x += toTarget.x * step;
        pos.z += toTarget.z * step;

        const targetYaw = Math.atan2(toTarget.x, toTarget.z);
        const diff = normalizeAngleDiff(targetYaw - companionVrm.scene.rotation.y);
        companionVrm.scene.rotation.y += diff * Math.min(1, 6 * dt);
      }
      walkPhase += dt * (aiState === 'follow' ? 9.5 : 6.0);
    }
  }

  resolveCollision(false);

  walkBlend = THREE.MathUtils.lerp(walkBlend, isMoving ? 1 : 0, 8 * dt);
  gestureBlend = THREE.MathUtils.lerp(gestureBlend, isChatOpen ? 1 : 0, 9 * dt);

  applyNaturalPose(companionVrm, walkPhase, walkBlend, idleTime, gestureBlend, activeGesture);
  updateExpressions(dt);
  companionVrm.update(dt);

  if (aiStateEl) {
    const label = isChatOpen
      ? `Diam & bicara (gestur: ${activeGesture})`
      : aiState === 'follow'
      ? 'Mengikuti player'
      : aiState === 'wander'
      ? 'Jalan-jalan di sekitar'
      : 'Diam (santai)';
    aiStateEl.textContent = `Perilaku: ${label}`;
  }
}

function updateEnvironment(dt, elapsed) {
  if (grassMat.userData.shader) {
    grassMat.userData.shader.uniforms.uTime.value = elapsed;
  }

  for (const c of clouds) {
    c.sprite.position.x += c.speed * dt;
    if (c.sprite.position.x > 90) {
      c.sprite.position.x = -90;
    }
  }
}

function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.05);
  const elapsed = clock.elapsedTime;

  updatePlayer(dt);
  updateCompanion(dt);
  updateEnvironment(dt, elapsed);
  checkCompanionAim();

  renderer.render(scene, camera);
}

animate();

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});
