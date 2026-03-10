import * as THREE from "https://unpkg.com/three@0.163.0/build/three.module.js";

const seedText = decodeURIComponent(location.hash.slice(1) || "A2-823244d7@0");
document.getElementById("seed").textContent = seedText;

class RNG {
  constructor(seed) {
    this.state = 2166136261;
    for (let i = 0; i < seed.length; i++) {
      this.state ^= seed.charCodeAt(i);
      this.state = Math.imul(this.state, 16777619);
    }
    this.state >>>= 0;
  }

  next() {
    this.state += 0x6d2b79f5;
    let t = this.state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
}

class Noise2D {
  constructor(seed) {
    this.rng = new RNG(seed);
    this.cache = new Map();
  }

  val(ix, iy) {
    const key = `${ix},${iy}`;
    if (!this.cache.has(key)) {
      this.cache.set(key, this.rng.next() * 2 - 1);
    }
    return this.cache.get(key);
  }

  smooth(x, y) {
    const x0 = Math.floor(x);
    const y0 = Math.floor(y);
    const x1 = x0 + 1;
    const y1 = y0 + 1;

    const sx = x - x0;
    const sy = y - y0;

    const fade = (t) => t * t * (3 - 2 * t);
    const u = fade(sx);
    const v = fade(sy);

    const n00 = this.val(x0, y0);
    const n10 = this.val(x1, y0);
    const n01 = this.val(x0, y1);
    const n11 = this.val(x1, y1);

    const nx0 = n00 + (n10 - n00) * u;
    const nx1 = n01 + (n11 - n01) * u;
    return nx0 + (nx1 - nx0) * v;
  }

  fbm(x, y, octaves = 4) {
    let freq = 1;
    let amp = 1;
    let total = 0;
    let norm = 0;
    for (let i = 0; i < octaves; i++) {
      total += this.smooth(x * freq, y * freq) * amp;
      norm += amp;
      freq *= 2;
      amp *= 0.5;
    }
    return total / norm;
  }
}

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x8ec2eb);
scene.fog = new THREE.Fog(0x8ec2eb, 45, 560);

const camera = new THREE.PerspectiveCamera(72, window.innerWidth / window.innerHeight, 0.1, 2000);

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.06;
renderer.physicallyCorrectLights = true;
document.body.appendChild(renderer.domElement);

const hemi = new THREE.HemisphereLight(0xd8f2ff, 0x547551, 1.08);
scene.add(hemi);

const sun = new THREE.DirectionalLight(0xfff6d8, 1.25);
sun.position.set(45, 65, -12);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.near = 2;
sun.shadow.camera.far = 260;
sun.shadow.camera.left = -70;
sun.shadow.camera.right = 70;
sun.shadow.camera.top = 70;
sun.shadow.camera.bottom = -70;
scene.add(sun);
scene.add(sun.target);

const roadMat = new THREE.MeshStandardMaterial({ color: 0x2f333b, roughness: 0.94 });
const grassMat = new THREE.MeshStandardMaterial({ roughness: 1, vertexColors: true });
const centerLineMat = new THREE.MeshStandardMaterial({ color: 0xf7e8a8, roughness: 0.9 });
const edgeLineMat = new THREE.MeshStandardMaterial({ color: 0xe6eef8, roughness: 0.88 });
const trunkMat = new THREE.MeshStandardMaterial({ color: 0x6e4d2f, roughness: 0.9 });
const leafMat = new THREE.MeshStandardMaterial({ color: 0x3d6f3b, roughness: 0.95 });
const poleMat = new THREE.MeshStandardMaterial({ color: 0xcfd9e8, roughness: 0.6, metalness: 0.3 });
const signMat = new THREE.MeshStandardMaterial({ color: 0xe8f2ff, roughness: 0.6 });
const rockMat = new THREE.MeshStandardMaterial({ color: 0x8e8f96, roughness: 0.96 });
const railMat = new THREE.MeshStandardMaterial({ color: 0xd8dee9, roughness: 0.5, metalness: 0.35 });
const flowerMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.82, vertexColors: true });

const noise = new Noise2D(seedText);

const ROAD_WIDTH = 7;
const SHOULDER = 1.5;
const SEGMENT = 6;
const CHUNK_SEGS = 20;
const KEEP_AHEAD = 11;
const KEEP_BEHIND = 3;
const CHUNK_LEN = CHUNK_SEGS * SEGMENT;

const roadChunks = new Map();
const terrainChunks = new Map();
const decoChunks = new Map();

const tempObj = new THREE.Object3D();
const vA = new THREE.Vector3();
const vB = new THREE.Vector3();
const vC = new THREE.Vector3();
const vD = new THREE.Vector3();
const vE = new THREE.Vector3();
const vF = new THREE.Vector3();

function roadCenterX(z) {
  const n1 = noise.fbm(z * 0.0025, 10.7, 5) * 16;
  const n2 = noise.fbm(z * 0.0008, 2.1, 3) * 28;
  return n1 + n2;
}

function roadHeadingAt(z) {
  const dz = 2.2;
  const dx = roadCenterX(z + dz) - roadCenterX(z - dz);
  return Math.atan2(dx, dz * 2);
}

function roadBankAt(z) {
  const raw = noise.fbm(z * 0.0016, 71.2, 4) * 0.18;
  return THREE.MathUtils.clamp(raw, -0.14, 0.14);
}

function groundHeight(x, z) {
  const roadX = roadCenterX(z);
  const d = Math.abs(x - roadX);
  const dist = Math.max(0, d - ROAD_WIDTH * 0.5);
  const hills = noise.fbm(x * 0.03, z * 0.03, 5) * 5 + noise.fbm(x * 0.007, z * 0.007, 4) * 12;
  const valley = -Math.exp(-dist * 0.25) * 1.4;
  return hills + valley;
}

function createRoadChunk(idx) {
  const z0 = idx * CHUNK_LEN;
  const group = new THREE.Group();
  const verts = [];
  const indices = [];

  for (let i = 0; i <= CHUNK_SEGS; i++) {
    const z = z0 + i * SEGMENT;
    const cx = roadCenterX(z);
    const left = cx - ROAD_WIDTH * 0.5 - SHOULDER;
    const right = cx + ROAD_WIDTH * 0.5 + SHOULDER;
    const half = (right - left) * 0.5;
    const bank = Math.tan(roadBankAt(z));
    const yL = groundHeight(left, z) + 0.04 - bank * half;
    const yR = groundHeight(right, z) + 0.04 + bank * half;

    verts.push(left, yL, z, right, yR, z);

    if (i < CHUNK_SEGS) {
      const a = i * 2;
      const b = a + 1;
      const c = a + 2;
      const d = a + 3;
      indices.push(a, c, b, c, d, b);
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(verts, 3));
  geo.setIndex(indices);
  geo.computeVertexNormals();

  const roadMesh = new THREE.Mesh(geo, roadMat);
  roadMesh.receiveShadow = true;
  group.add(roadMesh);

  const edgeVerts = [];
  const edgeIndices = [];
  const edgeHalf = 0.08;
  for (let i = 0; i <= CHUNK_SEGS; i++) {
    const z = z0 + i * SEGMENT;
    const cx = roadCenterX(z);
    const leftCenter = cx - ROAD_WIDTH * 0.5 - SHOULDER + 0.24;
    const rightCenter = cx + ROAD_WIDTH * 0.5 + SHOULDER - 0.24;
    const edgeHalfWidth = (ROAD_WIDTH * 0.5 + SHOULDER - 0.24);
    const bank = Math.tan(roadBankAt(z));
    const yL = groundHeight(leftCenter, z) + 0.07 - bank * edgeHalfWidth;
    const yR = groundHeight(rightCenter, z) + 0.07 + bank * edgeHalfWidth;

    edgeVerts.push(leftCenter - edgeHalf, yL, z, leftCenter + edgeHalf, yL, z);
    edgeVerts.push(rightCenter - edgeHalf, yR, z, rightCenter + edgeHalf, yR, z);

    if (i < CHUNK_SEGS) {
      const a = i * 4;
      edgeIndices.push(a, a + 4, a + 1, a + 4, a + 5, a + 1);
      edgeIndices.push(a + 2, a + 6, a + 3, a + 6, a + 7, a + 3);
    }
  }
  const edgeGeo = new THREE.BufferGeometry();
  edgeGeo.setAttribute("position", new THREE.Float32BufferAttribute(edgeVerts, 3));
  edgeGeo.setIndex(edgeIndices);
  edgeGeo.computeVertexNormals();
  const edgeMesh = new THREE.Mesh(edgeGeo, edgeLineMat);
  edgeMesh.receiveShadow = true;
  group.add(edgeMesh);

  const dashCount = Math.max(6, Math.floor(CHUNK_LEN / 12));
  const dashGeo = new THREE.BoxGeometry(0.18, 0.02, 2.6);
  const dashes = new THREE.InstancedMesh(dashGeo, centerLineMat, dashCount);
  dashes.receiveShadow = true;
  for (let i = 0; i < dashCount; i++) {
    const z = z0 + 5 + i * (CHUNK_LEN / dashCount);
    const cx = roadCenterX(z);
    const y = groundHeight(cx, z) + 0.08;
    const yaw = roadHeadingAt(z);
    tempObj.position.set(cx, y, z);
    tempObj.rotation.set(0, yaw, 0);
    tempObj.scale.setScalar(1);
    tempObj.updateMatrix();
    dashes.setMatrixAt(i, tempObj.matrix);
  }
  dashes.instanceMatrix.needsUpdate = true;
  group.add(dashes);

  scene.add(group);
  roadChunks.set(idx, group);
}

function createTerrainChunk(idx) {
  const z0 = idx * CHUNK_LEN;
  const width = 180;
  const xSeg = 40;
  const geo = new THREE.PlaneGeometry(width, CHUNK_LEN, xSeg, CHUNK_SEGS);
  geo.rotateX(-Math.PI / 2);

  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const roadTint = new THREE.Color(0x7fa864);
  const hillTint = new THREE.Color(0x5d7f49);
  const farTint = new THREE.Color(0x89ad73);
  const mixed = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i) + z0 + CHUNK_LEN * 0.5;
    const worldX = x + roadCenterX(z) * 0.05;
    const h = groundHeight(worldX, z);
    pos.setY(i, h);

    const roadDist = Math.abs(worldX - roadCenterX(z));
    const tRoad = THREE.MathUtils.clamp(1 - roadDist / 42, 0, 1);
    const tHill = THREE.MathUtils.clamp((h + 3) / 18, 0, 1);
    mixed.copy(farTint).lerp(roadTint, tRoad).lerp(hillTint, tHill * 0.5);
    colors[i * 3] = mixed.r;
    colors[i * 3 + 1] = mixed.g;
    colors[i * 3 + 2] = mixed.b;
  }

  pos.needsUpdate = true;
  geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();

  const mesh = new THREE.Mesh(geo, grassMat);
  mesh.position.z = z0 + CHUNK_LEN * 0.5;
  mesh.receiveShadow = true;
  scene.add(mesh);
  terrainChunks.set(idx, mesh);
}

function createDecoChunk(idx) {
  const rng = new RNG(`${seedText}:${idx}`);
  const group = new THREE.Group();

  const treeCount = 26;
  const signCount = 5;
  const rockCount = 12;
  const flowerCount = 46;
  const railCount = 8;

  const trunks = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.14, 0.2, 1.6, 7), trunkMat, treeCount);
  const leaves = new THREE.InstancedMesh(new THREE.ConeGeometry(0.95, 2.4, 8), leafMat, treeCount);
  trunks.castShadow = true;
  trunks.receiveShadow = true;
  leaves.castShadow = true;

  for (let i = 0; i < treeCount; i++) {
    const side = rng.next() > 0.5 ? 1 : -1;
    const z = idx * CHUNK_LEN + rng.next() * CHUNK_LEN;
    const edge = ROAD_WIDTH * 0.5 + 7 + rng.next() * 35;
    const x = roadCenterX(z) + side * edge;
    const y = groundHeight(x, z);
    const scale = 0.85 + rng.next() * 1.2;

    tempObj.position.set(x, y + 0.8 * scale, z);
    tempObj.rotation.y = rng.next() * Math.PI * 2;
    tempObj.scale.setScalar(scale);
    tempObj.updateMatrix();
    trunks.setMatrixAt(i, tempObj.matrix);

    tempObj.position.set(x, y + 2.15 * scale, z);
    tempObj.rotation.y = rng.next() * Math.PI * 2;
    tempObj.scale.set(scale, scale * (1 + rng.next() * 0.2), scale);
    tempObj.updateMatrix();
    leaves.setMatrixAt(i, tempObj.matrix);
  }

  trunks.instanceMatrix.needsUpdate = true;
  leaves.instanceMatrix.needsUpdate = true;

  const poles = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.06, 0.06, 1.7, 6), poleMat, signCount);
  const boards = new THREE.InstancedMesh(new THREE.BoxGeometry(0.85, 0.46, 0.08), signMat, signCount);
  poles.castShadow = true;
  boards.castShadow = true;

  for (let i = 0; i < signCount; i++) {
    const side = rng.next() > 0.5 ? 1 : -1;
    const z = idx * CHUNK_LEN + 8 + i * (CHUNK_LEN / signCount) + rng.next() * 4;
    const x = roadCenterX(z) + side * (ROAD_WIDTH * 0.5 + 1.5);
    const y = groundHeight(x, z);
    const yaw = roadHeadingAt(z) + (side < 0 ? Math.PI : 0);

    tempObj.position.set(x, y + 0.86, z);
    tempObj.rotation.set(0, yaw, 0);
    tempObj.scale.setScalar(1);
    tempObj.updateMatrix();
    poles.setMatrixAt(i, tempObj.matrix);

    tempObj.position.set(x, y + 1.62, z);
    tempObj.rotation.set(0, yaw, 0);
    tempObj.scale.set(1, 1, 1);
    tempObj.updateMatrix();
    boards.setMatrixAt(i, tempObj.matrix);
  }

  poles.instanceMatrix.needsUpdate = true;
  boards.instanceMatrix.needsUpdate = true;

  const rocks = new THREE.InstancedMesh(new THREE.DodecahedronGeometry(0.5, 0), rockMat, rockCount);
  rocks.castShadow = true;
  rocks.receiveShadow = true;
  for (let i = 0; i < rockCount; i++) {
    const side = rng.next() > 0.5 ? 1 : -1;
    const z = idx * CHUNK_LEN + rng.next() * CHUNK_LEN;
    const x = roadCenterX(z) + side * (ROAD_WIDTH * 0.5 + 5 + rng.next() * 18);
    const y = groundHeight(x, z);
    const scale = 0.45 + rng.next() * 0.95;
    tempObj.position.set(x, y + 0.2 * scale, z);
    tempObj.rotation.set(rng.next() * 0.5, rng.next() * Math.PI * 2, rng.next() * 0.5);
    tempObj.scale.set(scale * 1.2, scale, scale);
    tempObj.updateMatrix();
    rocks.setMatrixAt(i, tempObj.matrix);
  }
  rocks.instanceMatrix.needsUpdate = true;

  const flowers = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.12, 0), flowerMat, flowerCount);
  flowers.castShadow = false;
  const flowerColors = [new THREE.Color(0xf5d978), new THREE.Color(0xfff3c3), new THREE.Color(0xbde2ff)];
  for (let i = 0; i < flowerCount; i++) {
    const side = rng.next() > 0.5 ? 1 : -1;
    const z = idx * CHUNK_LEN + rng.next() * CHUNK_LEN;
    const x = roadCenterX(z) + side * (ROAD_WIDTH * 0.5 + 3 + rng.next() * 16);
    const y = groundHeight(x, z);
    const scale = 0.8 + rng.next() * 1.5;
    tempObj.position.set(x, y + 0.1, z);
    tempObj.rotation.set(0, rng.next() * Math.PI * 2, 0);
    tempObj.scale.setScalar(scale);
    tempObj.updateMatrix();
    flowers.setMatrixAt(i, tempObj.matrix);
    flowers.setColorAt(i, flowerColors[Math.floor(rng.next() * flowerColors.length)]);
  }
  flowers.instanceMatrix.needsUpdate = true;
  if (flowers.instanceColor) flowers.instanceColor.needsUpdate = true;

  const rails = new THREE.InstancedMesh(new THREE.BoxGeometry(4.5, 0.14, 0.14), railMat, railCount);
  rails.castShadow = true;
  rails.receiveShadow = true;
  for (let i = 0; i < railCount; i++) {
    const side = i % 2 === 0 ? 1 : -1;
    const z = idx * CHUNK_LEN + 10 + i * (CHUNK_LEN / railCount);
    const x = roadCenterX(z) + side * (ROAD_WIDTH * 0.5 + 1.9);
    const y = groundHeight(x, z) + 0.68;
    const yaw = roadHeadingAt(z);
    tempObj.position.set(x, y, z);
    tempObj.rotation.set(0, yaw, 0);
    tempObj.scale.set(1, 1, 1);
    tempObj.updateMatrix();
    rails.setMatrixAt(i, tempObj.matrix);
  }
  rails.instanceMatrix.needsUpdate = true;

  group.add(trunks, leaves, poles, boards, rocks, flowers, rails);
  scene.add(group);
  decoChunks.set(idx, group);
}

function removeChunk(map, idx) {
  const obj = map.get(idx);
  if (!obj) return;
  scene.remove(obj);

  if (obj.isMesh || obj.isInstancedMesh) {
    obj.geometry.dispose();
  }

  if (obj.isGroup) {
    for (const child of obj.children) {
      if (child.geometry) child.geometry.dispose();
    }
  }

  map.delete(idx);
}

function ensureChunks(centerZ) {
  const current = Math.floor(centerZ / CHUNK_LEN);

  for (let i = current - KEEP_BEHIND; i <= current + KEEP_AHEAD; i++) {
    if (!roadChunks.has(i)) createRoadChunk(i);
    if (!terrainChunks.has(i)) createTerrainChunk(i);
    if (!decoChunks.has(i)) createDecoChunk(i);
  }

  for (const idx of [...roadChunks.keys()]) {
    if (idx < current - KEEP_BEHIND || idx > current + KEEP_AHEAD) removeChunk(roadChunks, idx);
  }
  for (const idx of [...terrainChunks.keys()]) {
    if (idx < current - KEEP_BEHIND || idx > current + KEEP_AHEAD) removeChunk(terrainChunks, idx);
  }
  for (const idx of [...decoChunks.keys()]) {
    if (idx < current - KEEP_BEHIND || idx > current + KEEP_AHEAD) removeChunk(decoChunks, idx);
  }
}

const car = {
  z: 0,
  speed: 16,
  lateralOffset: 0,
  lateralVel: 0,
  steer: 0,
  headingOffset: 0,
  roll: 0,
  pitch: 0,
  suspension: 0,
  nitro: 100,
  grip: 1,
};

const input = {
  left: false,
  right: false,
  throttle: false,
  brake: false,
  boost: false,
};

const carRoot = new THREE.Group();
scene.add(carRoot);

const body = new THREE.Mesh(
  new THREE.BoxGeometry(1.45, 0.54, 2.65),
  new THREE.MeshStandardMaterial({ color: 0xc25031, roughness: 0.45, metalness: 0.12 })
);
body.position.y = 0.76;
body.castShadow = true;
carRoot.add(body);

const cabin = new THREE.Mesh(
  new THREE.BoxGeometry(1.15, 0.42, 1.2),
  new THREE.MeshStandardMaterial({ color: 0xdef0ff, roughness: 0.18, metalness: 0.1 })
);
cabin.position.set(0, 1.08, -0.12);
cabin.castShadow = true;
carRoot.add(cabin);

const wheelGeo = new THREE.CylinderGeometry(0.29, 0.29, 0.26, 18);
const wheelMat = new THREE.MeshStandardMaterial({ color: 0x22262b, roughness: 0.92 });
function addWheel(x, z) {
  const wheel = new THREE.Mesh(wheelGeo, wheelMat);
  wheel.rotation.z = Math.PI * 0.5;
  wheel.position.set(x, 0.33, z);
  wheel.castShadow = true;
  carRoot.add(wheel);
  return wheel;
}
const wheels = [addWheel(-0.66, 0.88), addWheel(0.66, 0.88), addWheel(-0.66, -0.88), addWheel(0.66, -0.88)];
const rearWheelLocal = [new THREE.Vector3(-0.66, 0.2, -0.88), new THREE.Vector3(0.66, 0.2, -0.88)];

const skidMaxSegments = 1800;
const skidPositions = new Float32Array(skidMaxSegments * 6);
const skidGeo = new THREE.BufferGeometry();
skidGeo.setAttribute("position", new THREE.BufferAttribute(skidPositions, 3));
skidGeo.setDrawRange(0, 0);
const skidLines = new THREE.LineSegments(
  skidGeo,
  new THREE.LineBasicMaterial({ color: 0x1a1a1a, transparent: true, opacity: 0.45 })
);
skidLines.frustumCulled = false;
scene.add(skidLines);
let skidIndex = 0;
let skidCount = 0;
const rearPrev = [new THREE.Vector3(), new THREE.Vector3()];
let rearPrevValid = false;

function pushSkid(a, b) {
  const i = skidIndex * 6;
  skidPositions[i] = a.x;
  skidPositions[i + 1] = a.y + 0.01;
  skidPositions[i + 2] = a.z;
  skidPositions[i + 3] = b.x;
  skidPositions[i + 4] = b.y + 0.01;
  skidPositions[i + 5] = b.z;

  skidIndex = (skidIndex + 1) % skidMaxSegments;
  skidCount = Math.min(skidCount + 1, skidMaxSegments);
  skidGeo.attributes.position.needsUpdate = true;
  skidGeo.setDrawRange(0, skidCount * 2);
}

const trafficCars = [];
function makeTrafficCar(color) {
  const g = new THREE.Group();
  const carBody = new THREE.Mesh(
    new THREE.BoxGeometry(1.36, 0.5, 2.45),
    new THREE.MeshStandardMaterial({ color, roughness: 0.5, metalness: 0.1 })
  );
  carBody.position.y = 0.74;
  carBody.castShadow = true;
  g.add(carBody);

  const carCabin = new THREE.Mesh(
    new THREE.BoxGeometry(1.04, 0.32, 1.0),
    new THREE.MeshStandardMaterial({ color: 0xd8e5f0, roughness: 0.2, metalness: 0.12 })
  );
  carCabin.position.set(0, 1.0, -0.06);
  carCabin.castShadow = true;
  g.add(carCabin);

  scene.add(g);
  return g;
}

const trafficRng = new RNG(`${seedText}:traffic`);
const trafficColors = [0x547aa1, 0x78825e, 0xa45d4d, 0x94949a, 0x546f84];
for (let i = 0; i < 10; i++) {
  const lane = (trafficRng.next() > 0.5 ? 1 : -1) * (1 + trafficRng.next() * 1.6);
  const z = 80 + i * 56 + trafficRng.next() * 36;
  const speed = 20 + trafficRng.next() * 22;
  const mesh = makeTrafficCar(trafficColors[i % trafficColors.length]);
  trafficCars.push({ mesh, lane, z, speed });
}

function respawnTraffic(t, playerZ) {
  t.z = playerZ + 200 + trafficRng.next() * 380;
  t.lane = (trafficRng.next() > 0.5 ? 1 : -1) * (0.8 + trafficRng.next() * 2.2);
  t.speed = 18 + trafficRng.next() * 22;
}

const rainCount = 700;
const rainGeo = new THREE.BufferGeometry();
const rainPos = new Float32Array(rainCount * 3);
const rainVel = new Float32Array(rainCount);
const rainLocalX = new Float32Array(rainCount);
const rainLocalZ = new Float32Array(rainCount);
const rainRng = new RNG(`${seedText}:rain`);
for (let i = 0; i < rainCount; i++) {
  rainLocalX[i] = (rainRng.next() - 0.5) * 90;
  rainLocalZ[i] = (rainRng.next() - 0.5) * 140;
  rainPos[i * 3] = rainLocalX[i];
  rainPos[i * 3 + 1] = rainRng.next() * 24;
  rainPos[i * 3 + 2] = rainLocalZ[i];
  rainVel[i] = 18 + rainRng.next() * 24;
}
rainGeo.setAttribute("position", new THREE.BufferAttribute(rainPos, 3));
const rain = new THREE.Points(
  rainGeo,
  new THREE.PointsMaterial({ color: 0xb9d8ff, size: 0.11, transparent: true, opacity: 0.72 })
);
rain.visible = false;
scene.add(rain);

const skyDay = new THREE.Color(0x8ec2eb);
const skyNight = new THREE.Color(0x0e1932);
const fogDay = new THREE.Color(0x8ec2eb);
const fogNight = new THREE.Color(0x121e39);

let timeCycle = 0;
let weatherTimer = 0;
let weather = "clear";

function pickWeather() {
  const r = trafficRng.next();
  if (r < 0.55) weather = "clear";
  else if (r < 0.82) weather = "mist";
  else weather = "rain";
}

function updateWeather(x, z, dt) {
  timeCycle += dt * 0.018;
  const dayFactor = Math.max(0, Math.sin(timeCycle * Math.PI * 2) * 0.5 + 0.5);

  scene.background.copy(skyNight).lerp(skyDay, dayFactor);
  scene.fog.color.copy(fogNight).lerp(fogDay, dayFactor);

  weatherTimer -= dt;
  if (weatherTimer <= 0) {
    weatherTimer = 24 + trafficRng.next() * 26;
    pickWeather();
  }

  let fogNear = 35;
  let fogFar = 560;
  if (weather === "mist") {
    fogNear = 18;
    fogFar = 250;
  }
  if (weather === "rain") {
    fogNear = 25;
    fogFar = 350;
  }

  scene.fog.near = fogNear;
  scene.fog.far = fogFar;

  sun.intensity = (0.18 + dayFactor * 1.12) * (weather === "rain" ? 0.55 : 1);
  hemi.intensity = (0.24 + dayFactor * 0.92) * (weather === "mist" ? 0.88 : 1);

  rain.visible = weather === "rain";
  if (rain.visible) {
    for (let i = 0; i < rainCount; i++) {
      const p = i * 3;
      rainPos[p + 1] -= rainVel[i] * dt;
      rainLocalZ[i] -= (8 + car.speed * 0.28) * dt;
      if (rainPos[p + 1] < 0 || rainLocalZ[i] < -85) {
        rainPos[p + 1] = 14 + rainRng.next() * 16;
        rainLocalX[i] = (rainRng.next() - 0.5) * 90;
        rainLocalZ[i] = 70 + rainRng.next() * 70;
      }

      rainPos[p] = x + rainLocalX[i];
      rainPos[p + 2] = z + rainLocalZ[i];
    }
    rainGeo.attributes.position.needsUpdate = true;
  }

  return dayFactor;
}

function resetCar() {
  car.z = 0;
  car.speed = 16;
  car.lateralOffset = 0;
  car.lateralVel = 0;
  car.steer = 0;
  car.headingOffset = 0;
  car.roll = 0;
  car.pitch = 0;
  car.suspension = 0;
  car.nitro = 100;
  car.grip = 1;
}

function setControl(name, active) {
  input[name] = active;
  const btn = document.querySelector(`[data-control="${name}"]`);
  if (btn) btn.classList.toggle("active", active);
}

const keyToControl = new Map([
  ["KeyA", "left"],
  ["ArrowLeft", "left"],
  ["a", "left"],
  ["A", "left"],
  ["KeyD", "right"],
  ["ArrowRight", "right"],
  ["d", "right"],
  ["D", "right"],
  ["KeyW", "throttle"],
  ["ArrowUp", "throttle"],
  ["w", "throttle"],
  ["W", "throttle"],
  ["KeyS", "brake"],
  ["ArrowDown", "brake"],
  ["s", "brake"],
  ["S", "brake"],
  ["Space", "brake"],
  ["ShiftLeft", "boost"],
  ["ShiftRight", "boost"],
]);

function getControlFromEvent(e) {
  return keyToControl.get(e.code) || keyToControl.get(e.key);
}

addEventListener("keydown", (e) => {
  const control = getControlFromEvent(e);
  if (control) {
    e.preventDefault();
    setControl(control, true);
    return;
  }
  if (e.code === "KeyR" || e.key === "r" || e.key === "R") {
    resetCar();
  }
});

addEventListener("keyup", (e) => {
  const control = getControlFromEvent(e);
  if (!control) return;
  e.preventDefault();
  setControl(control, false);
});

addEventListener("blur", () => {
  setControl("left", false);
  setControl("right", false);
  setControl("throttle", false);
  setControl("brake", false);
  setControl("boost", false);
});

const touchBtns = document.querySelectorAll(".touch-btn");
for (const btn of touchBtns) {
  const name = btn.dataset.control;
  btn.addEventListener("pointerdown", (e) => {
    e.preventDefault();
    setControl(name, true);
    btn.setPointerCapture(e.pointerId);
  });

  const release = () => setControl(name, false);
  btn.addEventListener("pointerup", release);
  btn.addEventListener("pointercancel", release);
  btn.addEventListener("pointerleave", release);
}

const speedNode = document.getElementById("speed");
const nitroNode = document.getElementById("nitro");
const weatherNode = document.getElementById("weather");
const clockNode = document.getElementById("clock");
const speedFillNode = document.getElementById("speed-fill");
const nitroFillNode = document.getElementById("nitro-fill");

let prevT = performance.now();

function animate(now) {
  requestAnimationFrame(animate);
  const dt = Math.min((now - prevT) * 0.001, 0.05);
  prevT = now;

  const steerInput = (input.right ? 1 : 0) - (input.left ? 1 : 0);
  const throttle = input.throttle ? 1 : 0;
  const braking = input.brake ? 1 : 0;

  const boostOn = input.boost && car.nitro > 1 && throttle > 0;
  const wetGrip = weather === "rain" ? 0.62 : weather === "mist" ? 0.82 : 1;
  if (boostOn) {
    car.nitro = Math.max(0, car.nitro - 32 * dt);
  } else {
    car.nitro = Math.min(100, car.nitro + (weather === "rain" ? 10 : 14) * dt);
  }

  const offRoad = Math.max(0, Math.abs(car.lateralOffset) - ROAD_WIDTH * 0.58);
  car.grip = THREE.MathUtils.clamp(wetGrip - offRoad * 0.05, 0.35, 1);

  const rolling = 1.1 + offRoad * 0.6;
  const aeroDrag = 0.012 * car.speed * car.speed;
  const boostAccel = boostOn ? 30 : 0;
  const tractionAccel = throttle * 20.5 * car.grip + boostAccel;
  const brakeForce = braking * (30 * car.grip + 7);
  const engineBrake = throttle > 0 ? 0 : 4.2;
  const accel = tractionAccel - brakeForce - rolling - aeroDrag - engineBrake;
  const maxSpeed = boostOn ? 92 : 76;
  car.speed = THREE.MathUtils.clamp(car.speed + accel * dt, 0, maxSpeed);

  const steerLimit = THREE.MathUtils.lerp(0.55, 0.2, Math.min(car.speed / maxSpeed, 1));
  const steerTarget = steerInput * steerLimit;
  car.steer = THREE.MathUtils.lerp(car.steer, steerTarget, 1 - Math.exp(-dt * 10));

  const lateralTarget = car.steer * car.speed * (0.78 + car.speed * 0.0035);
  const lateralResponse = THREE.MathUtils.lerp(4.6, 1.9, 1 - car.grip);
  car.lateralVel += (lateralTarget - car.lateralVel) * lateralResponse * dt;
  car.lateralVel *= 1 - dt * THREE.MathUtils.lerp(2.2, 0.9, car.grip);
  car.lateralOffset += car.lateralVel * dt;
  car.headingOffset += (car.lateralVel * 0.01 - car.headingOffset * 2.2) * dt;

  if (offRoad > 0) {
    car.speed -= offRoad * 9 * dt;
    car.lateralVel *= 0.9;
  }

  car.lateralOffset = THREE.MathUtils.clamp(car.lateralOffset, -20, 20);
  car.z += car.speed * dt * (1 - Math.min(Math.abs(car.headingOffset), 0.7) * 0.25);

  const roadYaw = roadHeadingAt(car.z);
  const x = roadCenterX(car.z) + car.lateralOffset;
  const forwardX = Math.sin(roadYaw);
  const forwardZ = Math.cos(roadYaw);
  const rightX = Math.cos(roadYaw);
  const rightZ = -Math.sin(roadYaw);

  const halfWheelBase = 1.2;
  const halfTrack = 0.72;
  const hFL = groundHeight(x + forwardX * halfWheelBase - rightX * halfTrack, car.z + forwardZ * halfWheelBase - rightZ * halfTrack);
  const hFR = groundHeight(x + forwardX * halfWheelBase + rightX * halfTrack, car.z + forwardZ * halfWheelBase + rightZ * halfTrack);
  const hRL = groundHeight(x - forwardX * halfWheelBase - rightX * halfTrack, car.z - forwardZ * halfWheelBase - rightZ * halfTrack);
  const hRR = groundHeight(x - forwardX * halfWheelBase + rightX * halfTrack, car.z - forwardZ * halfWheelBase + rightZ * halfTrack);
  const y = (hFL + hFR + hRL + hRR) * 0.25;

  const pitchTarget = Math.atan2((hFL + hFR) * 0.5 - (hRL + hRR) * 0.5, halfWheelBase * 2);
  car.pitch = THREE.MathUtils.lerp(car.pitch, pitchTarget, 1 - Math.exp(-dt * 8));

  const terrainRoll = Math.atan2((hFR + hRR) * 0.5 - (hFL + hRL) * 0.5, halfTrack * 2);
  const bankRoll = roadBankAt(car.z) * 0.6;
  const rollTarget = terrainRoll + bankRoll - car.steer * 0.16 - car.lateralVel * 0.01;
  car.roll = THREE.MathUtils.lerp(car.roll, rollTarget, 1 - Math.exp(-dt * 9));

  const bump = ((hFL - hFR) + (hRL - hRR)) * 0.5;
  car.suspension = THREE.MathUtils.lerp(car.suspension, bump * 0.1, 1 - Math.exp(-dt * 11));

  carRoot.position.set(x, y + 0.5 + Math.abs(car.speed) * 0.0012, car.z);
  carRoot.rotation.set(car.pitch + car.suspension * 0.18, roadYaw + car.headingOffset, car.roll);

  const wheelSpin = car.speed * dt * 1.7;
  wheels[0].rotation.y = car.steer * 0.9;
  wheels[1].rotation.y = car.steer * 0.9;
  for (const wheel of wheels) {
    wheel.rotation.x -= wheelSpin;
  }

  carRoot.updateMatrixWorld(true);

  const skidding =
    car.speed > 24 &&
    (Math.abs(car.lateralVel) > 5.1 * car.grip || (braking && Math.abs(car.steer) > 0.18));
  if (skidding) {
    for (let i = 0; i < 2; i++) {
      vA.copy(rearWheelLocal[i]).applyMatrix4(carRoot.matrixWorld);
      if (rearPrevValid) pushSkid(rearPrev[i], vA);
      rearPrev[i].copy(vA);
    }
    rearPrevValid = true;
  } else {
    rearPrevValid = false;
  }

  for (const t of trafficCars) {
    if (t.z < car.z - 70) respawnTraffic(t, car.z);

    t.z += t.speed * dt;
    const tx = roadCenterX(t.z) + t.lane;
    const ty = groundHeight(tx, t.z);
    const tyaw = roadHeadingAt(t.z);

    t.mesh.position.set(tx, ty + 0.46, t.z);
    t.mesh.rotation.set(0, tyaw, 0);

    const dz = t.z - car.z;
    if (dz > -2.2 && dz < 2.8) {
      const dx = tx - x;
      if (Math.abs(dx) < 1.35) {
        car.speed = Math.max(5, car.speed * 0.72);
        car.lateralVel -= Math.sign(dx || 1) * 4;
        t.speed = Math.max(10, t.speed * 0.85);
      }
    }
  }

  const lookDist = 14 + car.speed * 0.4;
  const lookZ = car.z + lookDist;
  const lookX = roadCenterX(lookZ) + car.lateralOffset * 0.6 + car.lateralVel * 0.08;
  const lookY = groundHeight(lookX, lookZ) + 1.0;

  vA.set(lookX, lookY, lookZ);
  vB.set(Math.sin(roadYaw + car.headingOffset * 0.8), 0, Math.cos(roadYaw + car.headingOffset * 0.8));
  vD.set(0, 3.4 + Math.min(car.speed, 58) * 0.021, 0);
  vC.copy(carRoot.position)
    .addScaledVector(vB, -7.8 - car.speed * 0.058)
    .add(vD);

  camera.fov = THREE.MathUtils.lerp(camera.fov, 69 + Math.min(car.speed, 75) * 0.16, 1 - Math.exp(-dt * 5));
  camera.updateProjectionMatrix();
  camera.position.lerp(vC, 1 - Math.exp(-dt * 7.2));
  camera.lookAt(vA);

  const dayFactor = updateWeather(x, car.z, dt);
  clockNode.textContent = dayFactor > 0.65 ? "Day" : dayFactor > 0.34 ? "Sunset" : "Night";
  weatherNode.textContent = weather[0].toUpperCase() + weather.slice(1);

  sun.position.set(x + 48, y + 65, car.z - 26);
  sun.target.position.set(lookX, lookY, lookZ);
  sun.target.updateMatrixWorld();

  ensureChunks(car.z);

  const speedKmh = Math.round(car.speed * 5.3);
  speedNode.textContent = speedKmh;
  nitroNode.textContent = `${Math.round(car.nitro)}%`;
  if (speedFillNode) speedFillNode.style.width = `${THREE.MathUtils.clamp((speedKmh / 260) * 100, 0, 100)}%`;
  if (nitroFillNode) nitroFillNode.style.width = `${THREE.MathUtils.clamp(car.nitro, 0, 100)}%`;

  renderer.render(scene, camera);
}

resetCar();
ensureChunks(0);
requestAnimationFrame(animate);

addEventListener("resize", () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});
