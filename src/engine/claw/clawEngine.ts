import * as THREE from 'three';
import * as CANNON from 'cannon-es';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import {
  RAINBOW_BANDS,
  preheatStage2ArtNow,
  scheduleIdleStage2ArtPreheat,
  type PackSkin,
} from '../../data/art';
import { DEFAULT_CONFIG, type AppConfig } from '../../data/config';
import { AudioEngine } from '../audio';
import {
  createBackWallTexture,
  createBlindBoxMaterials,
  createBoxContactShadowTexture,
  createCabinetSideTexture,
  createChuteSignTexture,
  createContactShadowTexture,
  createControlDeckTexture,
  createFrontPosterTexture,
  createGlassDecalTexture,
  createMarqueeTexture,
  createPlayfieldDeckTexture,
  createStudioFloorTexture,
  drawLedCounterCanvas,
  loadPosterCharacterAssets,
  loadSparkleMascotAssets,
  type BlindBoxMaterialSet,
} from './textures';

export type CameraPreset = 'front' | 'side' | 'top';
export type ClawPhase =
  | 'ready'
  | 'dropping'
  | 'grabbing'
  | 'lifting'
  | 'returning'
  | 'releasing'
  | 'celebrating';

export interface ClawStateSnapshot {
  phase: ClawPhase;
  boxesLeft: number;
  totalBoxes: number;
  targetSeries: string | null;
  statusMessage: string;
}

export interface ClawController {
  setMoveInput: (dx: number, dz: number) => void;
  dropClaw: () => void;
  setCameraPreset: (preset: CameraPreset) => void;
  restock: () => void;
  setMuted: (muted: boolean) => void;
  setCaughtDisplay: (caught: number) => void;
  applyConfig: (config: AppConfig) => void;
  setPaused: (paused: boolean) => void;
  getSnapshot: () => ClawStateSnapshot;
  destroy: () => void;
}

interface BlindBoxActor {
  id: number;
  skin: PackSkin;
  mesh: THREE.Mesh;
  body: CANNON.Body;
  state: 'active' | 'won' | 'removed';
}

interface ConfettiShard {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  rotVel: THREE.Vector3;
  life: number;
}

const BOX_W = 0.5;
const BOX_H = 0.68;
const BOX_D = 0.26;
const FLOOR_Y = 1.86;
const GANTRY_Y = 4.86;

const PLAY_MIN_X = -1.16;
const PLAY_MAX_X = 1.16;
const PLAY_MIN_Z = -0.82;
const PLAY_MAX_Z = 0.82;

// Real open shaft coordinates for the front-left Prize Chute
const CHUTE_X = -0.94;
const CHUTE_Z = 0.62;
const CHUTE_W = 0.84;
const CHUTE_D = 0.78;

const CAMERA_PRESETS: Record<CameraPreset, { pos: [number, number, number]; target: [number, number, number] }> = {
  front: { pos: [0.36, 3.88, 11.55], target: [0, 3.36, 0] },
  side: { pos: [8.45, 3.98, 1.45], target: [0, 3.22, 0] },
  top: { pos: [0.08, 7.65, 4.35], target: [0, 2.52, 0.1] },
};

/** Adapts camera distance & vertical framing smoothly for portrait mobile / narrow viewports */
function getResponsivePreset(
  preset: CameraPreset,
  aspect: number
): { pos: [number, number, number]; target: [number, number, number] } {
  const base = CAMERA_PRESETS[preset];
  if (aspect >= 1.05) return base;

  const safeAspect = Math.max(0.42, aspect);
  if (preset === 'front') {
    const scale = THREE.MathUtils.clamp(1.06 / safeAspect, 1, 1.98);
    return {
      pos: [base.pos[0] * 0.7, base.pos[1] - (scale - 1) * 0.35, base.pos[2] * scale],
      target: [0, base.target[1] - (scale - 1) * 0.68, 0],
    };
  }
  const scale = THREE.MathUtils.clamp(1.02 / safeAspect, 1, 1.72);
  const dx = base.pos[0] - base.target[0];
  const dy = base.pos[1] - base.target[1];
  const dz = base.pos[2] - base.target[2];
  const ty = base.target[1] - (scale - 1) * 0.45;
  return {
    pos: [base.target[0] + dx * scale, ty + dy * scale, base.target[2] + dz * scale],
    target: [base.target[0], ty, base.target[2]],
  };
}

function pulseHaptic(pattern: number | number[]) {
  try {
    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      navigator.vibrate(pattern);
    }
  } catch {
    // ignore unsupported vibration APIs
  }
}

const _vec3A = new THREE.Vector3();
const _vec3B = new THREE.Vector3();
const _camTargetPos = new THREE.Vector3();
const _camTargetLook = new THREE.Vector3();
const _dummyMat = new THREE.Matrix4();
const _bulbColor = new THREE.Color();
const _targetQuat = new THREE.Quaternion();
const _currQuat = new THREE.Quaternion();
const _diffQuat = new THREE.Quaternion();
const _axis = new THREE.Vector3();
const _euler = new THREE.Euler();

type QualityTier = 'high' | 'medium' | 'low';

interface QualityProfile {
  tier: QualityTier;
  isSoftwareGl: boolean;
  pixelRatioCap: number;
  texScale: number;
  shadowsEnabled: boolean;
  shadowMapSize: number;
  anisotropyCap: number;
  antialias: boolean;
}

/**
 * Classifies runtime GPU & device capability into 3 tiers (high / medium / low)
 * using WebGL renderer string, pointer type, CPU cores, and devicePixelRatio.
 */
function detectQualityProfile(handheld: boolean): QualityProfile {
  let gpu = '';
  let isSoftwareGl = true;
  try {
    const gl = document.createElement('canvas').getContext('webgl2');
    if (gl) {
      const ext = gl.getExtension('WEBGL_debug_renderer_info');
      const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
      gpu = String(gl.getParameter(param) || '');
      gl.getExtension('WEBGL_lose_context')?.loseContext();
      isSoftwareGl = /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(gpu);
    }
  } catch {
    isSoftwareGl = true;
  }

  const cores = typeof navigator !== 'undefined' && navigator.hardwareConcurrency ? navigator.hardwareConcurrency : 4;
  const dpr = typeof window !== 'undefined' ? window.devicePixelRatio || 1 : 1;
  const minViewport = typeof window !== 'undefined' ? Math.min(window.innerWidth, window.innerHeight) : 900;
  const lowEndMobileGpu = /Adreno \(TM\) [345]|Mali-G[35]|Mali-T|PowerVR|IMG/i.test(gpu);
  const integratedLaptopGpu = /Intel|UHD|Iris|HD Graphics/i.test(gpu);

  if (isSoftwareGl || (handheld && (lowEndMobileGpu || cores <= 4 || minViewport <= 430))) {
    return {
      tier: 'low',
      isSoftwareGl,
      pixelRatioCap: 1,
      texScale: 0.5,
      shadowsEnabled: false,
      shadowMapSize: 0,
      anisotropyCap: 2,
      antialias: !isSoftwareGl,
    };
  }

  if (handheld || integratedLaptopGpu || cores <= 6 || dpr <= 1.25) {
    return {
      tier: 'medium',
      isSoftwareGl: false,
      pixelRatioCap: 1.5,
      texScale: 0.75,
      shadowsEnabled: true,
      shadowMapSize: 512,
      anisotropyCap: 4,
      antialias: true,
    };
  }

  return {
    tier: 'high',
    isSoftwareGl: false,
    pixelRatioCap: 2,
    texScale: 1,
    shadowsEnabled: true,
    shadowMapSize: 1024,
    anisotropyCap: 8,
    antialias: true,
  };
}

/** Creates a sculpted 4-point beveled star geometry for the top Holo marquee crest */
function createStarCrestGeometry(): THREE.ExtrudeGeometry {
  const s = new THREE.Shape();
  const R = 0.32;
  const r = 0.11;
  s.moveTo(0, R);
  s.quadraticCurveTo(r * 0.55, r * 0.55, R, 0);
  s.quadraticCurveTo(r * 0.55, -r * 0.55, 0, -R);
  s.quadraticCurveTo(-r * 0.55, -r * 0.55, -R, 0);
  s.quadraticCurveTo(-r * 0.55, r * 0.55, 0, R);

  const geo = new THREE.ExtrudeGeometry(s, {
    depth: 0.08,
    bevelEnabled: true,
    bevelThickness: 0.035,
    bevelSize: 0.025,
    bevelSegments: 4,
    curveSegments: 16,
  });
  geo.center();
  return geo;
}

/** Creates an authentic curved extruded lower claw jaw finger */
function createCurvedFingerGeometry(): THREE.ExtrudeGeometry {
  const s = new THREE.Shape();
  s.moveTo(-0.018, 0);
  s.lineTo(0.022, 0);
  s.quadraticCurveTo(0.068, -0.14, -0.055, -0.29);
  s.lineTo(-0.092, -0.27);
  s.quadraticCurveTo(0.018, -0.14, -0.018, 0);

  const geo = new THREE.ExtrudeGeometry(s, {
    depth: 0.032,
    bevelEnabled: true,
    bevelThickness: 0.006,
    bevelSize: 0.005,
    bevelSegments: 2,
    curveSegments: 12,
  });
  geo.translate(0, 0, -0.016);
  return geo;
}

/** Creates a corrugated rubber arcade joystick dust boot via LatheGeometry */
function createJoystickBootGeometry(): THREE.LatheGeometry {
  const pts: THREE.Vector2[] = [];
  for (let i = 0; i <= 14; i++) {
    const u = i / 14;
    const y = u * 0.14;
    const baseR = THREE.MathUtils.lerp(0.11, 0.042, u);
    const rib = Math.sin(u * Math.PI * 6) * 0.012;
    pts.push(new THREE.Vector2(Math.max(0.03, baseR + rib), y));
  }
  return new THREE.LatheGeometry(pts, 20);
}

export function createClawEngine(
  container: HTMLDivElement,
  initialMuted: boolean,
  initialCaught: number,
  callbacks: {
    onStateChange: (snap: ClawStateSnapshot) => void;
    onBoxCaught: (skin: PackSkin) => void;
  },
  initialConfig: AppConfig = DEFAULT_CONFIG
): ClawController {
  let activeConfig: AppConfig = initialConfig;
  const handheld = window.matchMedia('(pointer: coarse)').matches;
  const quality = detectQualityProfile(handheld);
  const isSoftwareGl = quality.isSoftwareGl;
  const shadowsEnabled = quality.shadowsEnabled;
  const texScale = quality.texScale;
  const audio = new AudioEngine(handheld, initialMuted);

  // ---------- Three.js Studio PBR Renderer ----------
  const renderer = new THREE.WebGLRenderer({
    antialias: quality.antialias,
    powerPreference: 'high-performance',
    alpha: false,
  });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 0.96;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, quality.pixelRatioCap));
  renderer.shadowMap.enabled = shadowsEnabled;
  if (shadowsEnabled) {
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  }
  const initW = container.clientWidth || window.innerWidth;
  const initH = Math.max(1, container.clientHeight || window.innerHeight);
  renderer.setSize(initW, initH);

  const canvas = renderer.domElement;
  canvas.style.display = 'block';
  canvas.style.width = '100%';
  canvas.style.height = '100%';
  container.appendChild(canvas);

  const scene = new THREE.Scene();
  scene.background = new THREE.Color('#e4dfd7');
  scene.fog = new THREE.Fog('#e4dfd7', 20, 42);

  // Mandatory RoomEnvironment for studio metal/glass reflections
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envTex = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
  scene.environment = envTex;
  pmrem.dispose();

  let currentPreset: CameraPreset = 'front';
  const initAspect = initW / initH;
  const initCam = getResponsivePreset('front', initAspect);

  const camera = new THREE.PerspectiveCamera(38, initAspect, 0.1, 70);
  camera.position.set(...initCam.pos);

  const controls = new OrbitControls(camera, canvas);
  controls.enablePan = false;
  controls.enableDamping = !isSoftwareGl;
  controls.dampingFactor = 0.07;
  controls.minDistance = 4.6;
  controls.maxDistance = 26;
  controls.minPolarAngle = 0.28;
  controls.maxPolarAngle = Math.PI * 0.49;
  controls.minAzimuthAngle = -Math.PI * 0.56;
  controls.maxAzimuthAngle = Math.PI * 0.56;
  controls.target.set(...initCam.target);
  controls.update();

  let cameraTransitioning = false;
  controls.addEventListener('start', () => {
    cameraTransitioning = false;
  });

  // 3-point warm/cool studio lighting rig + showcase bay light
  const hemiLight = new THREE.HemisphereLight('#f2f6ff', '#c9c1b4', 0.62);
  scene.add(hemiLight);

  const keyLight = new THREE.DirectionalLight('#fff3e0', 1.32);
  keyLight.position.set(5.5, 9.8, 6.8);
  if (shadowsEnabled && quality.shadowMapSize > 0) {
    keyLight.castShadow = true;
    keyLight.shadow.mapSize.set(quality.shadowMapSize, quality.shadowMapSize);
    keyLight.shadow.camera.left = -4.8;
    keyLight.shadow.camera.right = 4.8;
    keyLight.shadow.camera.top = 7.5;
    keyLight.shadow.camera.bottom = -1;
    keyLight.shadow.camera.near = 1;
    keyLight.shadow.camera.far = 22;
    keyLight.shadow.bias = -0.0005;
    keyLight.shadow.normalBias = 0.02;
  }
  scene.add(keyLight);

  const rimLight = new THREE.DirectionalLight('#d8e6ff', 0.58);
  rimLight.position.set(-5.8, 6.2, -5.2);
  scene.add(rimLight);

  const bayLight = new THREE.PointLight('#fff6e5', 2.0, 6.8, 1.8);
  bayLight.position.set(0.1, 4.92, 0.2);
  scene.add(bayLight);

  // Resource tracking for clean disposal
  const geometries: THREE.BufferGeometry[] = [];
  const materials: THREE.Material[] = [];
  const textures: THREE.Texture[] = [];

  const trackGeo = <T extends THREE.BufferGeometry>(g: T): T => {
    geometries.push(g);
    return g;
  };
  const trackMat = <T extends THREE.Material>(m: T): T => {
    materials.push(m);
    return m;
  };
  const trackTex = <T extends THREE.Texture>(t: T): T => {
    textures.push(t);
    return t;
  };

  const maxAniso = Math.min(quality.anisotropyCap, renderer.capabilities.getMaxAnisotropy());

  // ---------- Boutique Gallery Studio Floor & Plinth ----------
  const studioFloorTex = trackTex(createStudioFloorTexture(maxAniso, texScale));
  const studioFloor = new THREE.Mesh(
    trackGeo(new THREE.CircleGeometry(22, 48)),
    trackMat(new THREE.MeshStandardMaterial({ map: studioFloorTex, roughness: 0.88, metalness: 0.02 }))
  );
  studioFloor.rotation.x = -Math.PI / 2;
  studioFloor.position.y = 0;
  studioFloor.receiveShadow = shadowsEnabled;
  scene.add(studioFloor);

  // Subtle circular showroom runner mat grounding the machine
  const showroomMat = new THREE.Mesh(
    trackGeo(new THREE.CylinderGeometry(2.65, 2.7, 0.025, 48)),
    trackMat(new THREE.MeshStandardMaterial({ color: '#dcd5c8', roughness: 0.94, metalness: 0.01 }))
  );
  showroomMat.position.set(0, 0.012, 0.16);
  showroomMat.receiveShadow = shadowsEnabled;
  scene.add(showroomMat);

  const shadowTex = trackTex(createContactShadowTexture(texScale));
  const contactShadow = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(5.5, 4.7)),
    trackMat(
      new THREE.MeshBasicMaterial({
        map: shadowTex,
        transparent: true,
        depthWrite: false,
        opacity: shadowsEnabled ? 0.64 : 0.78,
      })
    )
  );
  contactShadow.rotation.x = -Math.PI / 2;
  contactShadow.position.set(0, 0.028, 0.14);
  scene.add(contactShadow);

  // ---------- Shared PBR Materials ----------
  const matCabinet = trackMat(new THREE.MeshStandardMaterial({ color: '#f5f1e8', roughness: 0.34, metalness: 0.04 }));
  const matCabinetSlate = trackMat(
    new THREE.MeshStandardMaterial({ color: '#1e2131', roughness: 0.48, metalness: 0.14 })
  );
  const matChampagne = trackMat(
    new THREE.MeshStandardMaterial({ color: '#d7cebe', roughness: 0.26, metalness: 0.8 })
  );
  const matBrass = trackMat(new THREE.MeshStandardMaterial({ color: '#e0bc6a', roughness: 0.24, metalness: 0.88 }));
  const matChrome = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: '#eff3f8',
      roughness: 0.12,
      metalness: 0.96,
      clearcoat: 0.4,
    })
  );
  const matRubber = trackMat(new THREE.MeshStandardMaterial({ color: '#1a1c24', roughness: 0.88, metalness: 0.04 }));
  const matCoral = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: '#f0542c',
      roughness: 0.2,
      metalness: 0.06,
      clearcoat: 0.9,
      clearcoatRoughness: 0.12,
    })
  );
  const matCoralGlow = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#ff6b42',
      emissive: '#f0542c',
      emissiveIntensity: 0.45,
      roughness: 0.22,
    })
  );
  const matGlass = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: '#eef6ff',
      roughness: 0.06,
      metalness: 0.02,
      transparent: true,
      opacity: isSoftwareGl ? 0.08 : 0.11,
      depthWrite: false,
      clearcoat: 1.0,
      clearcoatRoughness: 0.05,
      ior: 1.5,
      side: THREE.FrontSide,
    })
  );
  const matLedStrip = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#fffcf2',
      emissive: '#fff2d6',
      emissiveIntensity: 1.5,
      roughness: 0.2,
    })
  );
  const matHubLed = trackMat(
    new THREE.MeshStandardMaterial({
      color: '#ffffff',
      emissive: '#ffffff',
      emissiveIntensity: 1.5,
      roughness: 0.18,
    })
  );

  // ---------- Composite Boutique Arcade Cabinet Group ----------
  const cabinet = new THREE.Group();
  scene.add(cabinet);

  // 1. Machined leveling feet with brass rings (grounded cleanly atop showroom mat)
  const footGeo = trackGeo(new THREE.CylinderGeometry(0.15, 0.18, 0.1, 18));
  const footRingGeo = trackGeo(new THREE.CylinderGeometry(0.165, 0.165, 0.03, 18));
  for (const [fx, fz] of [
    [-1.42, -1.04],
    [1.42, -1.04],
    [-1.42, 1.04],
    [1.42, 1.04],
  ] as [number, number][]) {
    const foot = new THREE.Mesh(footGeo, matRubber);
    foot.position.set(fx, 0.07, fz);
    cabinet.add(foot);
    const ring = new THREE.Mesh(footRingGeo, matBrass);
    ring.position.set(fx, 0.12, fz);
    cabinet.add(ring);
  }

  // 2. Lower pedestal housing constructed AROUND the open front-left prize chute shaft
  // Right main pedestal section (x: -0.50 .. 1.63)
  const baseBodyRight = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.13, 1.72, 2.46)), matCabinet);
  baseBodyRight.position.set(0.565, 0.99, 0);
  baseBodyRight.castShadow = shadowsEnabled;
  baseBodyRight.receiveShadow = shadowsEnabled;
  cabinet.add(baseBodyRight);

  // Back-left pedestal section behind the prize chute (x: -1.63 .. -0.50, z: -1.23 .. 0.21)
  const baseBodyBackLeft = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.13, 1.72, 1.44)), matCabinet);
  baseBodyBackLeft.position.set(-1.065, 0.99, -0.51);
  baseBodyBackLeft.castShadow = shadowsEnabled;
  baseBodyBackLeft.receiveShadow = shadowsEnabled;
  cabinet.add(baseBodyBackLeft);

  // Lower floor & outer walls wrapping the front-left chute shaft (leaves top open at y=1.86 & front clear for pickup bay!)
  const baseChuteFloor = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.13, 0.34, 1.02)), matCabinet);
  baseChuteFloor.position.set(-1.065, 0.29, 0.72);
  cabinet.add(baseChuteFloor);

  const baseChuteLeftWall = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.24, 1.72, 1.02)), matCabinet);
  baseChuteLeftWall.position.set(-1.51, 0.99, 0.72);
  cabinet.add(baseChuteLeftWall);

  // Upper lintel above the pickup bay frame (avoids any overlap with pickupInterior at y=0.45..1.19)
  const baseChuteFrontLintel = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.13, 0.56, 0.18)), matCabinet);
  baseChuteFrontLintel.position.set(-1.065, 1.56, 1.14);
  cabinet.add(baseChuteFrontLintel);

  // Corner bumper moldings along lower cabinet vertical edges
  const cornerTrimGeo = trackGeo(new THREE.BoxGeometry(0.1, 1.74, 0.1));
  for (const [cx, cz] of [
    [-1.61, -1.21],
    [1.61, -1.21],
    [-1.61, 1.21],
    [1.61, 1.21],
  ] as [number, number][]) {
    const ct = new THREE.Mesh(cornerTrimGeo, matChampagne);
    ct.position.set(cx, 0.99, cz);
    cabinet.add(ct);
  }

  // Plinth & perimeter waist metallic moldings (perimeter rails keep the chute shaft 100% open!)
  const plinthTrim = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(3.38, 0.13, 2.58)), matChampagne);
  plinthTrim.position.set(0, 0.18, 0);
  cabinet.add(plinthTrim);

  const waistFront = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(3.4, 0.12, 0.16)), matChampagne);
  waistFront.position.set(0, 1.82, 1.22);
  cabinet.add(waistFront);
  const waistBack = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(3.4, 0.12, 0.16)), matChampagne);
  waistBack.position.set(0, 1.82, -1.22);
  cabinet.add(waistBack);
  const waistLeft = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.16, 0.12, 2.6)), matChampagne);
  waistLeft.position.set(-1.62, 1.82, 0);
  cabinet.add(waistLeft);
  const waistRight = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.16, 0.12, 2.6)), matChampagne);
  waistRight.position.set(1.62, 1.82, 0);
  cabinet.add(waistRight);

  // Left & Right Boutique Pop-Art Side Decal Panels
  const sideTex = trackTex(
    createCabinetSideTexture(maxAniso, activeConfig.cabinet, activeConfig.gacha.cardsPerBox, texScale)
  );
  const sideDecalMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: sideTex,
      roughness: 0.36,
      metalness: 0.04,
      polygonOffset: true,
      polygonOffsetFactor: -1,
      polygonOffsetUnits: -1,
    })
  );
  const leftSideArt = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(2.2, 1.46)), sideDecalMat);
  leftSideArt.position.set(-1.635, 1.0, 0);
  leftSideArt.rotation.y = -Math.PI / 2;
  cabinet.add(leftSideArt);

  const rightSideArt = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(2.2, 1.46)), sideDecalMat);
  rightSideArt.position.set(1.635, 1.0, 0);
  rightSideArt.rotation.y = Math.PI / 2;
  cabinet.add(rightSideArt);

  // 3. Sculpted Front Collector Showcase Poster (center-right of pedestal)
  const posterFrame = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.24, 0.86, 0.06)), matChampagne);
  posterFrame.position.set(0.18, 0.82, 1.23);
  cabinet.add(posterFrame);

  const posterMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: trackTex(createFrontPosterTexture([], maxAniso, activeConfig.cabinet, texScale)),
      roughness: 0.62,
      metalness: 0.0,
      envMapIntensity: 0.22,
    })
  );
  const posterMesh = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(1.16, 0.78)), posterMat);
  posterMesh.position.set(0.18, 0.82, 1.265);
  cabinet.add(posterMesh);

  // 4. Recessed Illuminated Prize Pickup Bay (front-left) with chrome handle flap
  const pickupFrame = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.96, 0.88, 0.12)), matChampagne);
  pickupFrame.position.set(CHUTE_X, 0.82, 1.22);
  cabinet.add(pickupFrame);

  const pickupInterior = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.82, 0.74, 0.2)), matCabinetSlate);
  pickupInterior.position.set(CHUTE_X, 0.82, 1.18);
  cabinet.add(pickupInterior);

  const pickupGlowBar = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.74, 0.035, 0.04)), matLedStrip);
  pickupGlowBar.position.set(CHUTE_X, 1.16, 1.24);
  cabinet.add(pickupGlowBar);

  const pickupDoorPivot = new THREE.Group();
  pickupDoorPivot.position.set(CHUTE_X, 1.13, 1.27);
  cabinet.add(pickupDoorPivot);
  const pickupDoor = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(0.76, 0.65, 0.03)),
    trackMat(
      new THREE.MeshPhysicalMaterial({
        color: '#f8fafc',
        roughness: 0.1,
        metalness: 0.04,
        transparent: true,
        opacity: 0.42,
      })
    )
  );
  pickupDoor.position.set(0, -0.325, 0);
  pickupDoorPivot.add(pickupDoor);

  // Brushed chrome horizontal push bar on pickup flap
  const pickupHandle = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.018, 0.018, 0.56, 12)), matChrome);
  pickupHandle.rotation.z = Math.PI / 2;
  pickupHandle.position.set(0, -0.52, 0.025);
  pickupDoorPivot.add(pickupHandle);

  // 5. Sculpted Arcade Coin Mech (front-right) with glowing orange button & lock cylinder
  const coinPlate = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.52, 0.84, 0.07)), matChrome);
  coinPlate.position.set(1.18, 0.82, 1.235);
  cabinet.add(coinPlate);

  const coinInsertBtn = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.18, 0.18, 0.05)), matCoralGlow);
  coinInsertBtn.position.set(1.1, 1.0, 1.27);
  cabinet.add(coinInsertBtn);

  const coinSlot = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.05, 0.18, 0.04)), matCabinetSlate);
  coinSlot.position.set(1.28, 1.0, 1.27);
  cabinet.add(coinSlot);

  const coinReturn = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.24, 0.18, 0.05)), matCabinetSlate);
  coinReturn.position.set(1.18, 0.64, 1.27);
  cabinet.add(coinReturn);

  const lockCyl = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.035, 0.035, 0.04, 12)), matBrass);
  lockCyl.rotation.x = Math.PI / 2;
  lockCyl.position.set(1.18, 0.82, 1.275);
  cabinet.add(lockCyl);

  // 6. Protruding Sculpted Control Console Deck + Live 7-Segment LED + Lathe Boot Joystick + Glowing Drop Button
  const deckBody = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.84, 0.26, 0.72)), matCabinet);
  deckBody.position.set(0, 1.62, 1.56);
  deckBody.castShadow = shadowsEnabled;
  cabinet.add(deckBody);

  // Brushed champagne front wrist-rest lip on control deck
  const deckLip = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.88, 0.07, 0.08)), matChampagne);
  deckLip.position.set(0, 1.72, 1.9);
  cabinet.add(deckLip);

  // Continuous 7-color holo rainbow accent stripe across front face of control deck (1 InstancedMesh draw call!)
  const stripeW = 2.74 / RAINBOW_BANDS.length;
  const stripeGeo = trackGeo(new THREE.BoxGeometry(stripeW + 0.005, 0.05, 0.03));
  const stripeMat = trackMat(new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.3, metalness: 0.05 }));
  const stripeInst = new THREE.InstancedMesh(stripeGeo, stripeMat, RAINBOW_BANDS.length);
  RAINBOW_BANDS.forEach((col, i) => {
    _dummyMat.makeTranslation(-1.37 + stripeW * (i + 0.5), 1.58, 1.92);
    stripeInst.setMatrixAt(i, _dummyMat);
    stripeInst.setColorAt(i, _bulbColor.set(col));
  });
  stripeInst.instanceMatrix.needsUpdate = true;
  if (stripeInst.instanceColor) stripeInst.instanceColor.needsUpdate = true;
  stripeInst.computeBoundingSphere();
  cabinet.add(stripeInst);

  // Custom printed control deck top plate
  const controlDeckTex = trackTex(createControlDeckTexture(maxAniso, texScale));
  const deckPlate = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(2.66, 0.04, 0.58)),
    [
      matCabinetSlate,
      matCabinetSlate,
      trackMat(new THREE.MeshStandardMaterial({ map: controlDeckTex, roughness: 0.34, metalness: 0.08 })),
      matCabinetSlate,
      matCabinetSlate,
      matCabinetSlate,
    ]
  );
  deckPlate.position.set(0, 1.755, 1.56);
  cabinet.add(deckPlate);

  // Live 7-Segment LED Counter embedded cleanly in center of console deck
  const ledCanvas = document.createElement('canvas');
  ledCanvas.width = 256;
  ledCanvas.height = 80;
  const ledCtx = ledCanvas.getContext('2d')!;
  let caughtDisplayCount = initialCaught;
  drawLedCounterCanvas(ledCtx, caughtDisplayCount, 12);
  const ledTex = trackTex(new THREE.CanvasTexture(ledCanvas));
  ledTex.colorSpace = THREE.SRGBColorSpace;
  ledTex.anisotropy = Math.min(8, maxAniso || 1);

  const ledBezel = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.66, 0.07, 0.24)), matChrome);
  ledBezel.position.set(0.02, 1.79, 1.46);
  ledBezel.rotation.x = 0.22;
  cabinet.add(ledBezel);

  const ledScreen = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(0.6, 0.19)),
    trackMat(
      new THREE.MeshStandardMaterial({
        map: ledTex,
        emissiveMap: ledTex,
        emissive: '#ffffff',
        emissiveIntensity: 0.85,
        roughness: 0.18,
      })
    )
  );
  ledScreen.position.set(0.02, 1.828, 1.468);
  ledScreen.rotation.x = -Math.PI / 2 + 0.22;
  cabinet.add(ledScreen);

  function refreshLedCounter(boxesLeft: number) {
    drawLedCounterCanvas(ledCtx, caughtDisplayCount, boxesLeft);
    ledTex.needsUpdate = true;
  }

  // Sculpted 3D Joystick with LatheGeometry corrugated rubber boot & pearl-ring ball top
  const joyCollar = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.18, 0.21, 0.045, 24)), matChrome);
  joyCollar.position.set(-0.58, 1.79, 1.56);
  cabinet.add(joyCollar);

  const joyPivot = new THREE.Group();
  joyPivot.position.set(-0.58, 1.8, 1.56);
  cabinet.add(joyPivot);

  const joyBoot = new THREE.Mesh(trackGeo(createJoystickBootGeometry()), matRubber);
  joyPivot.add(joyBoot);

  const joyShaft = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.03, 0.034, 0.34, 16)), matChrome);
  joyShaft.position.y = 0.17;
  joyPivot.add(joyShaft);

  const joyBall = new THREE.Mesh(trackGeo(new THREE.SphereGeometry(0.115, 22, 18)), matCoral);
  joyBall.position.y = 0.37;
  joyPivot.add(joyBall);

  const joyRing = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.114, 0.011, 10, 24)), matBrass);
  joyRing.rotation.x = Math.PI / 2;
  joyRing.position.y = 0.37;
  joyPivot.add(joyRing);

  // Sculpted glowing coral DROP arcade push-button + chrome trim mini-button
  const btnBezel = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.2, 0.23, 0.06, 26)), matChrome);
  btnBezel.position.set(0.56, 1.79, 1.56);
  cabinet.add(btnBezel);

  const dropBtnMesh = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.15, 0.162, 0.095, 26)), matCoralGlow);
  dropBtnMesh.position.set(0.56, 1.845, 1.56);
  cabinet.add(dropBtnMesh);

  const miniBtnBezel = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.08, 0.095, 0.04, 18)), matChrome);
  miniBtnBezel.position.set(1.02, 1.78, 1.56);
  cabinet.add(miniBtnBezel);

  const miniBtnCap = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.058, 0.062, 0.05, 18)), matBrass);
  miniBtnCap.position.set(1.02, 1.81, 1.56);
  cabinet.add(miniBtnCap);

  // 7. Terrazzo Playfield Deck with True Open Prize Chute Shaft + Acrylic Guard Collar
  const playfieldTex = trackTex(createPlayfieldDeckTexture(maxAniso, texScale));
  const deckFloorMat = trackMat(new THREE.MeshStandardMaterial({ map: playfieldTex, roughness: 0.72, metalness: 0.04 }));

  // Visually match the 2 non-overlapping physical slabs so you genuinely see DOWN into the dark prize shaft!
  const floorRightW = 2.02;
  const deckRight = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(floorRightW, 0.04, 2.26)), deckFloorMat);
  deckRight.position.set(0.51, FLOOR_Y - 0.02, 0);
  deckRight.receiveShadow = shadowsEnabled;
  cabinet.add(deckRight);

  const deckBackLeft = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(1.02, 0.04, 1.38)), deckFloorMat);
  deckBackLeft.position.set(-1.01, FLOOR_Y - 0.02, -0.44);
  deckBackLeft.receiveShadow = shadowsEnabled;
  cabinet.add(deckBackLeft);

  // Dark chute interior shaft walls cleanly inset inside the open shaft (zero coplanar Z-fighting)
  const matShaftDark = trackMat(
    new THREE.MeshStandardMaterial({ color: '#111420', roughness: 0.88, metalness: 0.04, side: THREE.FrontSide })
  );
  const shaftWallBack = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(CHUTE_W, 1.2)), matShaftDark);
  shaftWallBack.position.set(CHUTE_X, FLOOR_Y - 0.62, CHUTE_Z - CHUTE_D / 2 + 0.015);
  cabinet.add(shaftWallBack);

  const shaftWallRight = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(CHUTE_D, 1.2)), matShaftDark);
  shaftWallRight.rotation.y = -Math.PI / 2;
  shaftWallRight.position.set(CHUTE_X + CHUTE_W / 2 - 0.015, FLOOR_Y - 0.62, CHUTE_Z);
  cabinet.add(shaftWallRight);

  const shaftWallLeft = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(CHUTE_D, 1.2)), matShaftDark);
  shaftWallLeft.rotation.y = Math.PI / 2;
  shaftWallLeft.position.set(CHUTE_X - CHUTE_W / 2 + 0.015, FLOOR_Y - 0.62, CHUTE_Z);
  cabinet.add(shaftWallLeft);

  const shaftWallFront = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(CHUTE_W, 0.62)), matShaftDark);
  shaftWallFront.rotation.y = Math.PI;
  shaftWallFront.position.set(CHUTE_X, FLOOR_Y - 0.33, CHUTE_Z + CHUTE_D / 2 - 0.015);
  cabinet.add(shaftWallFront);

  const shaftBottom = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(CHUTE_W, CHUTE_D)), matShaftDark);
  shaftBottom.rotation.x = -Math.PI / 2;
  shaftBottom.position.set(CHUTE_X, FLOOR_Y - 1.16, CHUTE_Z);
  cabinet.add(shaftBottom);

  // Flush chamfered coral-glow frame outlining the open drop hole in the playfield (batches with matCoralGlow!)
  const holeRimBack = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(CHUTE_W + 0.06, 0.025, 0.035)), matCoralGlow);
  holeRimBack.position.set(CHUTE_X, FLOOR_Y + 0.005, CHUTE_Z - CHUTE_D / 2);
  cabinet.add(holeRimBack);
  const holeRimRight = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.035, 0.025, CHUTE_D + 0.06)), matCoralGlow);
  holeRimRight.position.set(CHUTE_X + CHUTE_W / 2, FLOOR_Y + 0.005, CHUTE_Z);
  cabinet.add(holeRimRight);

  // Clear acrylic prize chute divider collar with chrome corner posts & coral safety rail
  const chuteWallMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: '#ffffff',
      roughness: 0.08,
      metalness: 0.02,
      transparent: true,
      opacity: 0.32,
      depthWrite: false,
    })
  );
  const chuteWallRight = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.04, 0.44, CHUTE_D + 0.08)), chuteWallMat);
  chuteWallRight.position.set(CHUTE_X + CHUTE_W / 2 + 0.02, FLOOR_Y + 0.22, CHUTE_Z);
  cabinet.add(chuteWallRight);

  const chuteWallBack = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(CHUTE_W + 0.08, 0.44, 0.04)), chuteWallMat);
  chuteWallBack.position.set(CHUTE_X, FLOOR_Y + 0.22, CHUTE_Z - CHUTE_D / 2 - 0.02);
  cabinet.add(chuteWallBack);

  // Chrome post at the interior corner of the chute acrylic guard
  const chutePost = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.032, 0.032, 0.48, 14)), matChrome);
  chutePost.position.set(CHUTE_X + CHUTE_W / 2 + 0.02, FLOOR_Y + 0.24, CHUTE_Z - CHUTE_D / 2 - 0.02);
  cabinet.add(chutePost);

  const chuteRimRight = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.055, 0.042, CHUTE_D + 0.1)), matCoralGlow);
  chuteRimRight.position.set(CHUTE_X + CHUTE_W / 2 + 0.02, FLOOR_Y + 0.45, CHUTE_Z);
  cabinet.add(chuteRimRight);

  const chuteRimBack = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(CHUTE_W + 0.1, 0.042, 0.055)), matCoralGlow);
  chuteRimBack.position.set(CHUTE_X, FLOOR_Y + 0.45, CHUTE_Z - CHUTE_D / 2 - 0.02);
  cabinet.add(chuteRimBack);

  const chuteSignTex = trackTex(createChuteSignTexture(maxAniso, texScale));
  const chuteSign = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(0.68, 0.22)),
    trackMat(new THREE.MeshStandardMaterial({ map: chuteSignTex, roughness: 0.35 }))
  );
  chuteSign.position.set(CHUTE_X, FLOOR_Y + 0.26, CHUTE_Z - CHUTE_D / 2 - 0.045);
  chuteSign.rotation.y = Math.PI;
  cabinet.add(chuteSign);

  // 8. Four Champagne Columns + Vertical Interior LED Light Tubes + Glass Corner Brackets
  const pillarGeo = trackGeo(new THREE.BoxGeometry(0.17, 3.44, 0.17));
  const cornerLedGeo = trackGeo(new THREE.CylinderGeometry(0.02, 0.02, 3.24, 10));
  const clampGeo = trackGeo(new THREE.BoxGeometry(0.12, 0.14, 0.06));
  const pillarCoords: [number, number][] = [
    [-1.56, -1.16],
    [1.56, -1.16],
    [-1.56, 1.16],
    [1.56, 1.16],
  ];
  for (const [px, pz] of pillarCoords) {
    const p = new THREE.Mesh(pillarGeo, matChampagne);
    p.position.set(px, 3.55, pz);
    p.castShadow = shadowsEnabled;
    cabinet.add(p);

    // Warm interior showroom LED light tube tucked along inner corner of every column
    const led = new THREE.Mesh(cornerLedGeo, matLedStrip);
    led.position.set(px - Math.sign(px) * 0.1, 3.55, pz - Math.sign(pz) * 0.1);
    cabinet.add(led);

    // Metallic glass retention clamps top & bottom of front pillars
    if (pz > 0) {
      for (const cy of [2.15, 4.92]) {
        const clampMesh = new THREE.Mesh(clampGeo, matBrass);
        clampMesh.position.set(px - Math.sign(px) * 0.1, cy, pz + 0.04);
        cabinet.add(clampMesh);
      }
    }
  }

  const backWallTex = trackTex(createBackWallTexture(maxAniso, texScale));
  const backPanel = new THREE.Mesh(
    trackGeo(new THREE.BoxGeometry(3.04, 3.38, 0.08)),
    trackMat(new THREE.MeshStandardMaterial({ map: backWallTex, roughness: 0.78, metalness: 0.02, envMapIntensity: 0.22 }))
  );
  backPanel.position.set(0, 3.54, -1.16);
  backPanel.receiveShadow = shadowsEnabled;
  cabinet.add(backPanel);

  // 9. Illuminated Marquee Canopy + Chasing Instanced Bulbs + Sculpted 3D Holo Star Mascot Crest!
  const canopyBody = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(3.42, 0.74, 2.62)), matCabinet);
  canopyBody.position.set(0, 5.58, 0);
  canopyBody.castShadow = shadowsEnabled;
  cabinet.add(canopyBody);

  const canopyCrown = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(3.5, 0.1, 2.7)), matChampagne);
  canopyCrown.position.set(0, 5.98, 0);
  cabinet.add(canopyCrown);

  const marqueeBezel = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(3.16, 0.64, 0.05)), matChampagne);
  marqueeBezel.position.set(0, 5.58, 1.31);
  cabinet.add(marqueeBezel);

  const marqueeTex = trackTex(createMarqueeTexture(maxAniso, activeConfig.cabinet, texScale));
  const marqueeMat = trackMat(
    new THREE.MeshStandardMaterial({
      map: marqueeTex,
      emissiveMap: marqueeTex,
      emissive: '#ffffff',
      emissiveIntensity: 0.52,
      roughness: 0.86,
      metalness: 0.0,
      envMapIntensity: 0.1,
    })
  );
  const marqueePanel = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(3.04, 0.56)), marqueeMat);
  marqueePanel.position.set(0, 5.58, 1.34);
  cabinet.add(marqueePanel);

  // Chasing miniature marquee bulbs (single InstancedMesh draw call!)
  const BULB_COUNT = 26;
  const bulbGeo = trackGeo(new THREE.SphereGeometry(0.026, 10, 8));
  const bulbMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: '#ffffff',
    })
  );
  const bulbInst = new THREE.InstancedMesh(bulbGeo, bulbMat, BULB_COUNT);
  bulbInst.frustumCulled = false;
  const bulbPositions: [number, number, number][] = [];
  for (let i = 0; i < 13; i++) {
    const x = THREE.MathUtils.lerp(-1.46, 1.46, i / 12);
    bulbPositions.push([x, 5.91, 1.345]);
    bulbPositions.push([x, 5.25, 1.345]);
  }
  bulbPositions.forEach(([x, y, z], idx) => {
    _dummyMat.makeTranslation(x, y, z);
    bulbInst.setMatrixAt(idx, _dummyMat);
    bulbInst.setColorAt(idx, _bulbColor.set('#fff3cc'));
  });
  bulbInst.instanceMatrix.needsUpdate = true;
  if (bulbInst.instanceColor) bulbInst.instanceColor.needsUpdate = true;
  cabinet.add(bulbInst);

  // Sculpted 3D Holo Star Mascot Crest perched proudly on the roof crown!
  // Mount static plinth directly on cabinet so it batches right into matChampagne!
  const crestPlinth = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.32, 0.42, 0.1, 24)), matChampagne);
  crestPlinth.position.set(0, 6.08, 0.55);
  cabinet.add(crestPlinth);

  const crestGroup = new THREE.Group();
  crestGroup.position.set(0, 6.03, 0.55);
  cabinet.add(crestGroup);

  const starPivot = new THREE.Group();
  starPivot.position.y = 0.42;
  crestGroup.add(starPivot);

  const starMat = trackMat(
    new THREE.MeshPhysicalMaterial({
      color: '#ffd966',
      roughness: 0.18,
      metalness: 0.42,
      clearcoat: 1.0,
      clearcoatRoughness: 0.1,
    })
  );
  const starMesh = new THREE.Mesh(trackGeo(createStarCrestGeometry()), starMat);
  starPivot.add(starMesh);

  // Cute glossy eyes & blush cheeks on the 3D roof star mascot
  const eyeGeo = trackGeo(new THREE.SphereGeometry(0.028, 12, 10));
  const blushGeo = trackGeo(new THREE.SphereGeometry(0.022, 10, 8));
  const blushMat = trackMat(new THREE.MeshStandardMaterial({ color: '#ff7aa8', roughness: 0.4 }));
  for (const sx of [-0.075, 0.075]) {
    const e = new THREE.Mesh(eyeGeo, matRubber);
    e.position.set(sx, 0.02, 0.072);
    starPivot.add(e);
    const bl = new THREE.Mesh(blushGeo, blushMat);
    bl.scale.set(1.2, 0.7, 0.5);
    bl.position.set(sx * 1.45, -0.025, 0.068);
    starPivot.add(bl);
  }

  // Overhead interior warm LED bars
  for (const lz of [-0.95, 0.95]) {
    const strip = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(2.8, 0.04, 0.07)), matLedStrip);
    strip.position.set(0, 5.19, lz);
    cabinet.add(strip);
  }

  // 10. Crystal-Clear Acrylic Display Panels + Subtle Etched Front Glass Decal
  const frontGlass = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(2.96, 3.32)), matGlass);
  frontGlass.position.set(0, 3.54, 1.18);
  frontGlass.renderOrder = 6;
  cabinet.add(frontGlass);

  const glassDecalTex = trackTex(createGlassDecalTexture(maxAniso, texScale));
  const frontGlassDecal = new THREE.Mesh(
    trackGeo(new THREE.PlaneGeometry(2.94, 3.3)),
    trackMat(
      new THREE.MeshBasicMaterial({
        map: glassDecalTex,
        transparent: true,
        depthWrite: false,
        opacity: 0.75,
      })
    )
  );
  frontGlassDecal.position.set(0, 3.54, 1.19);
  frontGlassDecal.renderOrder = 7;
  cabinet.add(frontGlassDecal);

  const leftGlass = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(2.16, 3.32)), matGlass);
  leftGlass.position.set(-1.58, 3.54, 0);
  leftGlass.rotation.y = -Math.PI / 2;
  leftGlass.renderOrder = 6;
  cabinet.add(leftGlass);

  const rightGlass = new THREE.Mesh(trackGeo(new THREE.PlaneGeometry(2.16, 3.32)), matGlass);
  rightGlass.position.set(1.58, 3.54, 0);
  rightGlass.rotation.y = Math.PI / 2;
  rightGlass.renderOrder = 6;
  cabinet.add(rightGlass);

  // ---------- Detailed 3-Axis Mechanical Gantry & Articulated 3-Prong Chrome Claw ----------
  const railGeoZ = trackGeo(new THREE.CylinderGeometry(0.032, 0.032, 2.1, 12));
  for (const rx of [-1.42, 1.42]) {
    const rail = new THREE.Mesh(railGeoZ, matChrome);
    rail.rotation.x = Math.PI / 2;
    rail.position.set(rx, GANTRY_Y + 0.12, 0);
    cabinet.add(rail);
  }

  // ---------- Performance Optimization: Merge Static Cabinet Meshes by Shared Material ----------
  // Compresses 70+ individual static cabinet parts (columns, trims, rails, shaft walls, deck slabs, decals & acrylic)
  // into minimal per-material merged meshes!
  {
    const batchableMats = new Set<THREE.Material>([
      matCabinet,
      matChampagne,
      matBrass,
      matChrome,
      matCabinetSlate,
      matShaftDark,
      matLedStrip,
      matCoralGlow,
      matCoral,
      matRubber,
      deckFloorMat,
      sideDecalMat,
      matGlass,
      chuteWallMat,
    ]);
    const buckets = new Map<
      THREE.Material,
      { geos: THREE.BufferGeometry[]; castShadow: boolean; receiveShadow: boolean; renderOrder: number }
    >();
    const toRemove: THREE.Mesh[] = [];

    for (const child of cabinet.children) {
      if (
        !(child instanceof THREE.Mesh) ||
        child instanceof THREE.InstancedMesh ||
        child === dropBtnMesh ||
        Array.isArray(child.material) ||
        !batchableMats.has(child.material)
      ) {
        continue;
      }
      child.updateMatrix();
      const nonIndexed = child.geometry.index ? child.geometry.toNonIndexed() : child.geometry.clone();
      nonIndexed.applyMatrix4(child.matrix);
      // Normalize attributes to position + normal + uv for clean mergeGeometries compatibility
      for (const attrName of Object.keys(nonIndexed.attributes)) {
        if (attrName !== 'position' && attrName !== 'normal' && attrName !== 'uv') {
          nonIndexed.deleteAttribute(attrName);
        }
      }
      if (!nonIndexed.getAttribute('normal')) {
        nonIndexed.computeVertexNormals();
      }
      if (!nonIndexed.getAttribute('uv')) {
        const count = nonIndexed.getAttribute('position').count;
        nonIndexed.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(count * 2), 2));
      }
      let bucket = buckets.get(child.material);
      if (!bucket) {
        bucket = { geos: [], castShadow: false, receiveShadow: false, renderOrder: child.renderOrder };
        buckets.set(child.material, bucket);
      }
      bucket.geos.push(nonIndexed);
      bucket.castShadow = bucket.castShadow || child.castShadow;
      bucket.receiveShadow = bucket.receiveShadow || child.receiveShadow;
      bucket.renderOrder = Math.max(bucket.renderOrder, child.renderOrder);
      toRemove.push(child);
    }

    for (const m of toRemove) {
      cabinet.remove(m);
    }
    for (const [mat, bucket] of buckets.entries()) {
      const merged = mergeGeometries(bucket.geos, false);
      bucket.geos.forEach((g) => g.dispose());
      if (merged) {
        trackGeo(merged);
        const mergedMesh = new THREE.Mesh(merged, mat);
        mergedMesh.castShadow = bucket.castShadow && shadowsEnabled;
        mergedMesh.receiveShadow = bucket.receiveShadow && shadowsEnabled;
        mergedMesh.renderOrder = bucket.renderOrder;
        cabinet.add(mergedMesh);
      }
    }
  }

  const bridgeGroup = new THREE.Group();
  bridgeGroup.position.set(0, GANTRY_Y + 0.06, 0);
  cabinet.add(bridgeGroup);

  const railGeoX = trackGeo(new THREE.CylinderGeometry(0.026, 0.026, 2.86, 12));
  for (const rz of [-0.09, 0.09]) {
    const xr = new THREE.Mesh(railGeoX, matChrome);
    xr.rotation.z = Math.PI / 2;
    xr.position.set(0, 0, rz);
    bridgeGroup.add(xr);
  }
  const endCapGeo = trackGeo(new THREE.BoxGeometry(0.15, 0.15, 0.32));
  const bearingGeo = trackGeo(new THREE.CylinderGeometry(0.055, 0.055, 0.18, 12));
  for (const ex of [-1.42, 1.42]) {
    const cap = new THREE.Mesh(endCapGeo, matCabinetSlate);
    cap.position.set(ex, 0.03, 0);
    bridgeGroup.add(cap);
    const brg = new THREE.Mesh(bearingGeo, matBrass);
    brg.rotation.x = Math.PI / 2;
    brg.position.set(ex, 0.06, 0);
    bridgeGroup.add(brg);
  }

  // Stepper drive motor block mounted cleanly on the right bridge carriage
  const stepperMotor = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.075, 0.075, 0.18, 14)), matCabinetSlate);
  stepperMotor.rotation.z = Math.PI / 2;
  stepperMotor.position.set(1.24, 0.08, -0.14);
  bridgeGroup.add(stepperMotor);

  const trolleyGroup = new THREE.Group();
  bridgeGroup.add(trolleyGroup);

  const trolleyHousing = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.38, 0.19, 0.35)), matCabinetSlate);
  trolleyHousing.position.y = 0.02;
  trolleyGroup.add(trolleyHousing);

  const trolleyTrim = new THREE.Mesh(trackGeo(new THREE.BoxGeometry(0.4, 0.04, 0.37)), matBrass);
  trolleyTrim.position.y = 0.08;
  trolleyGroup.add(trolleyTrim);

  const winchDrum = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.085, 0.085, 0.22, 16)), matChampagne);
  winchDrum.rotation.z = Math.PI / 2;
  winchDrum.position.y = -0.055;
  trolleyGroup.add(winchDrum);

  const pendulumPivot = new THREE.Group();
  pendulumPivot.position.set(0, -0.08, 0);
  trolleyGroup.add(pendulumPivot);

  const cableMesh = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.015, 0.015, 1, 8)), matChrome);
  cableMesh.position.y = -0.2;
  pendulumPivot.add(cableMesh);

  // Articulated 3-prong mechanical claw assembly with extruded curved fingers & spotlight cone
  const clawAssembly = new THREE.Group();
  pendulumPivot.add(clawAssembly);

  const hubTop = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.075, 0.135, 0.14, 22)), matChrome);
  hubTop.position.y = -0.07;
  clawAssembly.add(hubTop);

  const hubRing = new THREE.Mesh(trackGeo(new THREE.TorusGeometry(0.14, 0.02, 10, 26)), matHubLed);
  hubRing.rotation.x = Math.PI / 2;
  hubRing.position.y = -0.14;
  clawAssembly.add(hubRing);

  const hubCore = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.13, 0.105, 0.11, 22)), matCabinetSlate);
  hubCore.position.y = -0.195;
  clawAssembly.add(hubCore);

  // Subtle downward targeting light cone projecting from claw hub onto the reticle below
  const beamMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: '#fff2cc',
      transparent: true,
      opacity: 0.065,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
    })
  );
  const beamCone = new THREE.Mesh(trackGeo(new THREE.ConeGeometry(0.32, 1, 20, 1, true)), beamMat);
  beamCone.position.y = -0.7;
  clawAssembly.add(beamCone);

  const prongPivots: THREE.Group[] = [];
  const prongTipMarkers: THREE.Object3D[] = [];
  const upperArmGeo = trackGeo(new THREE.BoxGeometry(0.044, 0.27, 0.036));
  const lowerFingerGeo = trackGeo(createCurvedFingerGeometry());
  const padGeo = trackGeo(new THREE.SphereGeometry(0.038, 12, 10));

  for (let i = 0; i < 3; i++) {
    const radial = new THREE.Group();
    radial.rotation.y = (i * Math.PI * 2) / 3 + Math.PI / 6;
    radial.position.y = -0.21;
    clawAssembly.add(radial);

    const hinge = new THREE.Group();
    hinge.position.set(0.115, 0, 0);
    radial.add(hinge);

    // Upper angled link
    const upper = new THREE.Mesh(upperArmGeo, matChrome);
    upper.position.set(0.085, -0.105, 0);
    upper.rotation.z = 0.62;
    upper.castShadow = !isSoftwareGl;
    hinge.add(upper);

    // Brass hinge clevis pin
    const pin = new THREE.Mesh(trackGeo(new THREE.CylinderGeometry(0.026, 0.026, 0.06, 12)), matBrass);
    pin.rotation.x = Math.PI / 2;
    pin.position.set(0.165, -0.21, 0);
    hinge.add(pin);

    // Sculpted extruded curved lower finger
    const lower = new THREE.Mesh(lowerFingerGeo, matChrome);
    lower.position.set(0.165, -0.21, 0);
    lower.castShadow = !isSoftwareGl;
    hinge.add(lower);

    // Matte rubber gripper boot tip
    const pad = new THREE.Mesh(padGeo, matRubber);
    pad.position.set(0.095, -0.49, 0);
    hinge.add(pad);

    // World-position marker for live cannon-es kinematic prong collider
    const marker = new THREE.Object3D();
    marker.position.set(0.095, -0.49, 0);
    hinge.add(marker);

    prongPivots.push(hinge);
    prongTipMarkers.push(marker);
  }

  // Dynamic Drop Reticle projected directly beneath the claw
  const reticleGroup = new THREE.Group();
  scene.add(reticleGroup);

  const reticleOuterMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: '#f0542c',
      transparent: true,
      opacity: 0.78,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
  );
  const reticleOuter = new THREE.Mesh(trackGeo(new THREE.RingGeometry(0.19, 0.235, 32)), reticleOuterMat);
  reticleOuter.rotation.x = -Math.PI / 2;
  reticleGroup.add(reticleOuter);

  const reticleDotMat = trackMat(
    new THREE.MeshBasicMaterial({
      color: '#f0542c',
      transparent: true,
      opacity: 0.9,
      side: THREE.DoubleSide,
      depthWrite: false,
    })
  );
  const reticleDot = new THREE.Mesh(trackGeo(new THREE.CircleGeometry(0.044, 16)), reticleDotMat);
  reticleDot.rotation.x = -Math.PI / 2;
  reticleGroup.add(reticleDot);

  // ---------- Real 3D Rigid-Body Physics World (cannon-es) ----------
  const world = new CANNON.World({
    gravity: new CANNON.Vec3(0, activeConfig.physics.gravity, 0),
  });
  world.broadphase = new CANNON.SAPBroadphase(world);
  world.allowSleep = true;
  (world.solver as CANNON.GSSolver).iterations = 10;

  const matPhysBox = new CANNON.Material('box');
  const matPhysFloor = new CANNON.Material('floor');
  const matPhysAcrylic = new CANNON.Material('acrylic');

  world.addContactMaterial(
    new CANNON.ContactMaterial(matPhysBox, matPhysBox, {
      friction: 0.52,
      restitution: 0.14,
    })
  );
  world.addContactMaterial(
    new CANNON.ContactMaterial(matPhysBox, matPhysFloor, {
      friction: 0.64,
      restitution: 0.12,
    })
  );
  world.addContactMaterial(
    new CANNON.ContactMaterial(matPhysBox, matPhysAcrylic, {
      friction: 0.24,
      restitution: 0.18,
    })
  );

  function addStaticBox(
    hx: number,
    hy: number,
    hz: number,
    x: number,
    y: number,
    z: number,
    mat: CANNON.Material
  ) {
    const body = new CANNON.Body({
      type: CANNON.Body.STATIC,
      material: mat,
      shape: new CANNON.Box(new CANNON.Vec3(hx, hy, hz)),
      position: new CANNON.Vec3(x, y, z),
    });
    world.addBody(body);
    return body;
  }

  // 2 floor slabs leaving a TRUE physical open shaft at front-left Prize Chute (x: -1.36..-0.52, z: 0.23..1.01)
  addStaticBox(1.01, 0.08, 1.13, 0.51, FLOOR_Y - 0.08, 0, matPhysFloor); // Right playfield slab
  addStaticBox(0.51, 0.08, 0.69, -1.01, FLOOR_Y - 0.08, -0.44, matPhysFloor); // Back-left playfield slab

  // 4 interior containment glass/back walls
  addStaticBox(1.6, 1.9, 0.08, 0, FLOOR_Y + 1.8, -1.16, matPhysAcrylic); // Back wall
  addStaticBox(1.6, 1.9, 0.08, 0, FLOOR_Y + 1.8, 1.16, matPhysAcrylic); // Front glass
  addStaticBox(0.08, 1.9, 1.24, -1.52, FLOOR_Y + 1.8, 0, matPhysAcrylic); // Left glass
  addStaticBox(0.08, 1.9, 1.24, 1.52, FLOOR_Y + 1.8, 0, matPhysAcrylic); // Right glass

  // 2 physical acrylic Prize Chute divider walls (boxes can be lifted OR physically tipped over these!)
  addStaticBox(0.025, 0.22, CHUTE_D / 2 + 0.04, CHUTE_X + CHUTE_W / 2 + 0.02, FLOOR_Y + 0.22, CHUTE_Z, matPhysAcrylic);
  addStaticBox(CHUTE_W / 2 + 0.04, 0.22, 0.025, CHUTE_X, FLOOR_Y + 0.22, CHUTE_Z - CHUTE_D / 2 - 0.02, matPhysAcrylic);

  // ---------- 3D Collectible Blind Box Pile (Real Rigid Bodies!) ----------
  const boxGeo = trackGeo(new THREE.BoxGeometry(BOX_W, BOX_H, BOX_D));
  const boxGroup = new THREE.Group();
  scene.add(boxGroup);

  // Pre-baked soft contact shadow pool for blind boxes when real-time shadows are disabled (low-tier/mobile GPU)
  let boxShadowInst: THREE.InstancedMesh | null = null;
  if (!shadowsEnabled) {
    const boxShadowGeo = trackGeo(new THREE.PlaneGeometry(0.68, 0.56));
    boxShadowGeo.rotateX(-Math.PI / 2);
    const boxShadowTex = trackTex(createBoxContactShadowTexture(texScale));
    const boxShadowMat = trackMat(
      new THREE.MeshBasicMaterial({
        map: boxShadowTex,
        transparent: true,
        depthWrite: false,
        opacity: 0.72,
      })
    );
    boxShadowInst = new THREE.InstancedMesh(boxShadowGeo, boxShadowMat, 12);
    boxShadowInst.frustumCulled = false;
    boxShadowInst.renderOrder = 2;
    scene.add(boxShadowInst);
  }

  const skinMaterialSets = new Map<string, BlindBoxMaterialSet>();
  let boxes: BlindBoxActor[] = [];
  let mascotImages: HTMLImageElement[] = [];
  let cachedCharacterImgs: HTMLImageElement[] = [];
  let cancelIdlePreheat: (() => void) | null = null;
  let aimDirty = true;
  let cachedAimResult: {
    box: BlindBoxActor | null;
    betweenTwo: boolean;
    candidates: BoxFootprint[];
    surfaceY: number;
  } | null = null;

  // 3D confetti burst inside bay on catch
  const confettiGeo = trackGeo(new THREE.BoxGeometry(0.085, 0.085, 0.014));
  const confettiMats = RAINBOW_BANDS.map((c) =>
    trackMat(new THREE.MeshStandardMaterial({ color: c, roughness: 0.35, metalness: 0.1 }))
  );
  let confetti: ConfettiShard[] = [];

  function spawnBayConfetti(originX: number, originY: number, originZ: number) {
    const count = isSoftwareGl ? 18 : 34;
    for (let i = 0; i < count; i++) {
      const mesh = new THREE.Mesh(confettiGeo, confettiMats[i % confettiMats.length]);
      mesh.position.set(originX, originY, originZ);
      scene.add(mesh);
      const ang = Math.random() * Math.PI * 2;
      const spd = 0.8 + Math.random() * 1.65;
      confetti.push({
        mesh,
        vel: new THREE.Vector3(Math.cos(ang) * spd, 1.85 + Math.random() * 2.25, Math.sin(ang) * spd),
        rotVel: new THREE.Vector3(Math.random() * 8 - 4, Math.random() * 8 - 4, Math.random() * 8 - 4),
        life: 1.6 + Math.random() * 0.6,
      });
    }
  }

  // ---------- Claw Kinematics & Physics State ----------
  let phase: ClawPhase = 'ready';
  let clawX = 0.48;
  let clawZ = -0.12;
  let cableLen = 0.42;
  const CABLE_MIN = 0.42;
  let targetDropLen = 2.4;

  let prongAngle = 0.24;
  let targetProngAngle = 0.24;
  let phaseTimer = 0;

  let swayX = 0;
  let swayVX = 0;
  let swayZ = 0;
  let swayVZ = 0;
  let prevClawX = clawX;
  let prevClawZ = clawZ;

  let joyTiltX = 0;
  let joyTiltZ = 0;
  let btnPress = 0;
  let pickupDoorAngle = 0;
  let pickupDoorVel = 0;

  // Physically held box state (bounded spring-damper grip force + real slip/snag dynamics)
  let heldBox: BlindBoxActor | null = null;
  let heldStartOffset = new THREE.Vector3();
  let heldOffset = new THREE.Vector3();
  let heldRotTarget = new THREE.Euler();
  let grabStartCableLen = CABLE_MIN;
  let snagTimer = 0;
  let gripQuality = 0;
  let willSlip = false;
  let slipCableLen = 0;
  let pendingWinSkin: PackSkin | null = null;
  let winDelayTimer = 0;
  let lastImpactSfxAt = 0;

  const keys = new Set<string>();
  let padMoveX = 0;
  let padMoveZ = 0;

  let paused = false;
  let destroyed = false;
  let frameId = 0;
  let lastTime = performance.now();
  let animClock = 0;
  let lastStatusText = 'Ready — align the claw and drop';
  let lastTargetSeries: string | null = null;
  let lastAimKey = '';

  function buildSkinMaterials() {
    for (const skin of activeConfig.skins) {
      if (skinMaterialSets.has(skin[0])) continue;
      const set = createBlindBoxMaterials(skin, mascotImages, maxAniso, texScale);
      set.materials.forEach((m) => trackMat(m));
      set.textures.forEach((t) => trackTex(t));
      skinMaterialSets.set(skin[0], set);
    }
  }

  function syncBoxContactShadows() {
    if (!boxShadowInst) return;
    for (let i = 0; i < 12; i++) {
      const b = boxes[i];
      if (!b || b.state !== 'active') {
        _dummyMat.makeScale(0, 0, 0);
        boxShadowInst.setMatrixAt(i, _dummyMat);
        continue;
      }
      const overChute =
        b.body.position.x < CHUTE_X + CHUTE_W / 2 + 0.04 &&
        b.body.position.z > CHUTE_Z - CHUTE_D / 2 - 0.04;
      const clearance = Math.max(0, b.body.position.y - BOX_H * 0.5 - FLOOR_Y);
      if (overChute || clearance > 1.25) {
        _dummyMat.makeScale(0, 0, 0);
      } else {
        const s = THREE.MathUtils.clamp(1 - clearance * 0.65, 0.25, 1.05);
        _dummyMat.makeTranslation(b.body.position.x, FLOOR_Y + 0.008, b.body.position.z);
        _dummyMat.scale(_vec3B.set(s, 1, s));
      }
      boxShadowInst.setMatrixAt(i, _dummyMat);
    }
    boxShadowInst.instanceMatrix.needsUpdate = true;
  }

  function getSnapshot(statusMessage = lastStatusText): ClawStateSnapshot {
    const left = boxes.filter((b) => b.state === 'active').length;
    return {
      phase,
      boxesLeft: left,
      totalBoxes: boxes.length,
      targetSeries: lastTargetSeries,
      statusMessage,
    };
  }

  function emitSnapshot(statusMessage?: string) {
    if (statusMessage !== undefined) lastStatusText = statusMessage;
    const snap = getSnapshot(lastStatusText);
    refreshLedCounter(snap.boxesLeft);
    callbacks.onStateChange(snap);
  }

  // Ergonomic initial pile positions (clear of front-left prize chute, with 2 upper-tier boxes!)
  const PILE_SLOTS: { x: number; z: number; yTier: number; ry: number }[] = [
    { x: -1.04, z: -0.68, yTier: 0, ry: 0.2 },
    { x: -0.42, z: -0.7, yTier: 0, ry: -0.15 },
    { x: 0.22, z: -0.66, yTier: 0, ry: 0.16 },
    { x: 0.88, z: -0.62, yTier: 0, ry: -0.24 },
    { x: -0.96, z: -0.16, yTier: 0, ry: 0.3 },
    { x: -0.18, z: -0.14, yTier: 0, ry: -0.1 },
    { x: 0.48, z: -0.12, yTier: 0, ry: 0.18 },
    { x: 1.06, z: 0.04, yTier: 0, ry: -0.32 },
    { x: 0.08, z: 0.56, yTier: 0, ry: -0.2 },
    { x: 0.78, z: 0.62, yTier: 0, ry: 0.22 },
    // 2 upper-tier perched blind boxes sitting cleanly atop the lower tier!
    { x: 0.22, z: -0.64, yTier: 1, ry: 0.28 },
    { x: 0.48, z: -0.12, yTier: 1, ry: -0.16 },
  ];

  function populateBoxes(rainFromAbove = false) {
    for (const b of boxes) {
      boxGroup.remove(b.mesh);
      world.removeBody(b.body);
    }
    boxes = [];
    heldBox = null;
    buildSkinMaterials();

    const activeSkins = activeConfig.skins.length > 0 ? activeConfig.skins : DEFAULT_CONFIG.skins;
    const deck: PackSkin[] = [...activeSkins, ...activeSkins];
    for (let i = deck.length - 1; i > 0; i--) {
      const j = (Math.random() * (i + 1)) | 0;
      [deck[i], deck[j]] = [deck[j], deck[i]];
    }

    const boxHalfExtents = new CANNON.Vec3(BOX_W / 2, BOX_H / 2, BOX_D / 2);

    PILE_SLOTS.forEach((slot, idx) => {
      const skin = deck[idx % deck.length];
      const mats = skinMaterialSets.get(skin[0])!.materials;
      const mesh = new THREE.Mesh(boxGeo, mats);
      mesh.castShadow = shadowsEnabled;
      mesh.receiveShadow = shadowsEnabled;

      const baseY = FLOOR_Y + BOX_H / 2 + slot.yTier * (BOX_H + 0.02);
      const spawnY = rainFromAbove ? baseY + 0.75 + idx * 0.14 : baseY + 0.015;

      const body = new CANNON.Body({
        mass: activeConfig.physics.boxMass,
        material: matPhysBox,
        shape: new CANNON.Box(boxHalfExtents),
        position: new CANNON.Vec3(slot.x, spawnY, slot.z),
        linearDamping: 0.22,
        angularDamping: 0.34,
        sleepSpeedLimit: 0.14,
        sleepTimeLimit: 0.55,
      });
      body.quaternion.setFromEuler(
        rainFromAbove ? (Math.random() - 0.5) * 0.18 : 0,
        slot.ry,
        rainFromAbove ? (Math.random() - 0.5) * 0.18 : 0
      );

      // Velocity-scaled real cardboard collision SFX
      body.addEventListener('collide', (ev: { contact: CANNON.ContactEquation }) => {
        const impact = Math.abs(ev.contact.getImpactVelocityAlongNormal());
        const now = performance.now();
        if (impact > 1.15 && now - lastImpactSfxAt > 60) {
          lastImpactSfxAt = now;
          audio.boxHit(THREE.MathUtils.clamp((impact - 1.0) / 5.5, 0.1, 1));
        }
      });

      world.addBody(body);
      mesh.position.set(body.position.x, body.position.y, body.position.z);
      mesh.quaternion.set(body.quaternion.x, body.quaternion.y, body.quaternion.z, body.quaternion.w);
      boxGroup.add(mesh);

      boxes.push({
        id: idx,
        skin,
        mesh,
        body,
        state: 'active',
      });
    });

    // On initial mount, settle the physics stack silently so the pile starts crisp & physically grounded
    if (!rainFromAbove) {
      for (let i = 0; i < 45; i++) {
        world.step(1 / 60);
      }
      for (const b of boxes) {
        b.mesh.position.set(b.body.position.x, b.body.position.y, b.body.position.z);
        b.mesh.quaternion.set(b.body.quaternion.x, b.body.quaternion.y, b.body.quaternion.z, b.body.quaternion.w);
      }
    } else {
      audio.restock();
    }

    syncBoxContactShadows();
    aimDirty = true;
    emitSnapshot('Ready — align the claw and drop');
  }

  // Populate initial boxes, then prioritize first-paint assets:
  // 1) Sparkle mascot (4 core images for 3D blind boxes) -> hydrate boxes immediately
  // 2) Front showcase poster (5 character bodies) -> hydrate poster immediately
  // 3) Remaining 20 Stage 2 layered character facial sprites -> defer to requestIdleCallback!
  populateBoxes(false);

  const sparkleReady = loadSparkleMascotAssets().then((mascot) => {
    if (destroyed) return;
    mascotImages = mascot;
    for (const skin of activeConfig.skins) {
      const old = skinMaterialSets.get(skin[0]);
      const fresh = createBlindBoxMaterials(skin, mascotImages, maxAniso, texScale);
      fresh.materials.forEach((m) => trackMat(m));
      fresh.textures.forEach((t) => trackTex(t));
      skinMaterialSets.set(skin[0], fresh);
      for (const b of boxes) {
        if (b.skin[0] === skin[0]) b.mesh.material = fresh.materials;
      }
      if (old) {
        old.materials.forEach((m) => m.dispose());
        old.textures.forEach((t) => t.dispose());
      }
    }
  });

  const posterReady = loadPosterCharacterAssets().then((characters) => {
    if (destroyed) return;
    cachedCharacterImgs = characters;
    const newPosterTex = trackTex(
      createFrontPosterTexture(cachedCharacterImgs, maxAniso, activeConfig.cabinet, texScale)
    );
    const oldPosterTex = posterMat.map;
    posterMat.map = newPosterTex;
    posterMat.needsUpdate = true;
    oldPosterTex?.dispose();
  });

  Promise.all([sparkleReady, posterReady]).then(() => {
    if (destroyed) return;
    cancelIdlePreheat = scheduleIdleStage2ArtPreheat();
  });

  function setHubColor(hex: string) {
    matHubLed.color.set(hex);
    matHubLed.emissive.set(hex);
  }

  interface BoxFootprint {
    box: BlindBoxActor;
    halfX: number;
    halfY: number;
    halfZ: number;
    topY: number;
    edgeDist: number;
    centerDist: number;
    score: number;
  }

  /** Measures exact rotated world AABB extents & horizontal footprint distance for any box */
  function measureBoxAt(b: BlindBoxActor, x: number, z: number): BoxFootprint {
    _currQuat.set(b.body.quaternion.x, b.body.quaternion.y, b.body.quaternion.z, b.body.quaternion.w);
    _dummyMat.makeRotationFromQuaternion(_currQuat);
    const e = _dummyMat.elements;
    const hx = BOX_W * 0.5;
    const hy = BOX_H * 0.5;
    const hz = BOX_D * 0.5;
    const halfX = Math.abs(e[0]) * hx + Math.abs(e[4]) * hy + Math.abs(e[8]) * hz;
    const halfY = Math.abs(e[1]) * hx + Math.abs(e[5]) * hy + Math.abs(e[9]) * hz;
    const halfZ = Math.abs(e[2]) * hx + Math.abs(e[6]) * hy + Math.abs(e[10]) * hz;
    const topY = b.body.position.y + halfY;
    const ex = Math.max(0, Math.abs(x - b.body.position.x) - halfX);
    const ez = Math.max(0, Math.abs(z - b.body.position.z) - halfZ);
    const edgeDist = Math.hypot(ex, ez);
    const centerDist = Math.hypot(x - b.body.position.x, z - b.body.position.z);
    const heightBonus = Math.max(0, topY - (FLOOR_Y + BOX_H)) * 0.16;
    const score = edgeDist * 1.15 + centerDist * 0.45 - heightBonus;
    return { box: b, halfX, halfY, halfZ, topY, edgeDist, centerDist, score };
  }

  function findBoxUnderClaw(px = clawX, pz = clawZ): {
    box: BlindBoxActor | null;
    betweenTwo: boolean;
    candidates: BoxFootprint[];
    surfaceY: number;
  } {
    let surfaceY = FLOOR_Y;
    const candidates: BoxFootprint[] = [];

    for (const b of boxes) {
      if (b.state !== 'active') continue;
      const m = measureBoxAt(b, px, pz);
      // Any box whose top shoulder enters the claw's descent cylinder defines the true surface height
      if (m.edgeDist < 0.24 && m.topY > surfaceY) {
        surfaceY = m.topY;
      }
      if (m.edgeDist < 0.24 && m.centerDist < 0.48) {
        candidates.push(m);
      }
    }

    // Only boxes near the top obstacle height are physically reachable by the claw jaws
    const reachable = candidates.filter((m) => surfaceY - m.topY < 0.48);
    reachable.sort((a, b) => a.score - b.score);

    // Detect aiming dead in the crack between two neighboring boxes at similar height
    let betweenTwo = false;
    if (reachable.length >= 2) {
      const c0 = reachable[0];
      const c1 = reachable[1];
      const sameTier = Math.abs(c0.topY - c1.topY) < 0.45;
      const bothTouchingJaws = c0.edgeDist < 0.22 && c1.edgeDist < 0.22;
      const neitherCentered = c0.centerDist > 0.16 && c1.centerDist - c0.centerDist < 0.16;
      if (sameTier && bothTouchingJaws && neitherCentered) {
        betweenTwo = true;
      }
    }

    const best = !betweenTwo && reachable.length > 0 ? reachable[0].box : null;
    return { box: best, betweenTwo, candidates: reachable, surfaceY };
  }

  function dropClaw() {
    audio.wake();
    if (phase !== 'ready' || paused || pendingWinSkin) return;
    btnPress = 1;
    audio.tick();
    pulseHaptic(12);

    const { box, betweenTwo, surfaceY } = findBoxUnderClaw();
    // Always stop cleanly at the highest box shoulder inside the claw's descent cylinder (never plunge through two boxes!)
    const hasObstacle = box !== null || betweenTwo || surfaceY > FLOOR_Y + 0.05;
    const stopWorldY = hasObstacle ? Math.max(FLOOR_Y + 0.34, surfaceY + 0.08) : FLOOR_Y + 0.44;
    targetDropLen = THREE.MathUtils.clamp(GANTRY_Y - 0.5 - stopWorldY, 0.72, GANTRY_Y - FLOOR_Y - 0.56);

    phase = 'dropping';
    phaseTimer = 0;
    targetProngAngle = 0.76;
    heldBox = null;
    snagTimer = 0;
    willSlip = false;
    setHubColor('#ffb020');
    emitSnapshot('Lowering claw...');
  }

  function setCameraPreset(preset: CameraPreset) {
    audio.wake();
    audio.tick();
    currentPreset = preset;
    const p = getResponsivePreset(preset, camera.aspect);
    _camTargetPos.set(...p.pos);
    _camTargetLook.set(...p.target);
    cameraTransitioning = true;
  }

  function restock() {
    audio.wake();
    if (phase !== 'ready' || pendingWinSkin) return;
    populateBoxes(true);
  }

  // Keyboard bindings
  const onKeyDown = (e: KeyboardEvent) => {
    if (paused) return;
    const code = e.code;
    if (['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'KeyW', 'KeyA', 'KeyS', 'KeyD'].includes(code)) {
      keys.add(code);
      audio.wake();
      e.preventDefault();
    } else if (code === 'Space' || code === 'Enter') {
      if (document.activeElement?.tagName !== 'BUTTON') {
        e.preventDefault();
        dropClaw();
      }
    } else if (code === 'KeyR') {
      restock();
    }
  };

  const onKeyUp = (e: KeyboardEvent) => {
    keys.delete(e.code);
  };

  const onBlur = () => {
    keys.clear();
    padMoveX = 0;
    padMoveZ = 0;
    audio.motor(0);
  };

  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);
  window.addEventListener('blur', onBlur);

  const wakeEvents = ['pointerdown', 'touchstart', 'keydown'] as const;
  for (const ev of wakeEvents) window.addEventListener(ev, audio.wake, true);

  const onResize = () => {
    const w = container.clientWidth || window.innerWidth;
    const h = Math.max(1, container.clientHeight || window.innerHeight);
    const prevPortrait = camera.aspect < 1.05;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, quality.pixelRatioCap));
    const nowPortrait = camera.aspect < 1.05;
    if (prevPortrait !== nowPortrait || nowPortrait) {
      const p = getResponsivePreset(currentPreset, camera.aspect);
      _camTargetPos.set(...p.pos);
      _camTargetLook.set(...p.target);
      cameraTransitioning = true;
    }
  };
  window.addEventListener('resize', onResize);

  const onContextLost = (e: Event) => e.preventDefault();
  canvas.addEventListener('webglcontextlost', onContextLost);

  if (!isSoftwareGl) {
    renderer.compile(scene, camera);
  }

  // Software-WebGL fence-sync pacing per Three.js skill Section 2.3
  function afterDraw(cb: () => void) {
    const gl = renderer.getContext() as WebGL2RenderingContext;
    if (gl && typeof gl.fenceSync === 'function') {
      const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
      gl.flush();
      const poll = () => {
        if (destroyed || paused) {
          if (sync) gl.deleteSync(sync);
          return;
        }
        const status = sync && gl.getSyncParameter(sync, gl.SYNC_STATUS);
        if (status === gl.UNSIGNALED) {
          frameId = window.setTimeout(poll, 5);
        } else {
          if (sync) gl.deleteSync(sync);
          frameId = window.setTimeout(cb, 80);
        }
      };
      frameId = window.setTimeout(poll, 5);
    } else {
      frameId = window.setTimeout(cb, 80);
    }
  }

  function triggerChuteWin(box: BlindBoxActor) {
    if (box.state !== 'active' || pendingWinSkin) return;
    box.state = 'won';
    if (heldBox === box) heldBox = null;
    pendingWinSkin = box.skin;
    winDelayTimer = 0;
    phase = 'celebrating';
    audio.chuteWin();
    pulseHaptic([16, 40, 26]);
    // Immediately warm any remaining Stage 2 character layers during the 0.85s chute celebration!
    preheatStage2ArtNow();
    pickupDoorVel = -8.2;
    spawnBayConfetti(CHUTE_X, FLOOR_Y + 0.55, CHUTE_Z);
    caughtDisplayCount += 1;
    emitSnapshot(`Caught ${box.skin[0]} blind box! Opening...`);
  }

  function stepSimulation(dt: number) {
    animClock += dt;

    // 1. Camera damping
    if (cameraTransitioning) {
      camera.position.lerp(_camTargetPos, 1 - Math.exp(-6.5 * dt));
      controls.target.lerp(_camTargetLook, 1 - Math.exp(-6.5 * dt));
      if (camera.position.distanceTo(_camTargetPos) < 0.02 && controls.target.distanceTo(_camTargetLook) < 0.02) {
        camera.position.copy(_camTargetPos);
        controls.target.copy(_camTargetLook);
        cameraTransitioning = false;
      }
    }
    controls.update();

    // 2. Subtle decorative animations: roof 3D Holo star mascot gentle bob + chasing marquee bulbs!
    starPivot.position.y = 0.42 + Math.sin(animClock * 2.1) * 0.032;
    starPivot.rotation.y = Math.sin(animClock * 1.1) * 0.24;

    const chase = animClock * 4.5;
    for (let i = 0; i < BULB_COUNT; i++) {
      const wave = 0.5 + 0.5 * Math.sin(chase - i * 0.65);
      _bulbColor.setRGB(0.65 + wave * 0.35, 0.58 + wave * 0.38, 0.38 + wave * 0.42);
      bulbInst.setColorAt(i, _bulbColor);
    }
    if (bulbInst.instanceColor) bulbInst.instanceColor.needsUpdate = true;

    // 3. Movement input
    let ix = padMoveX;
    let iz = padMoveZ;
    if (keys.has('ArrowLeft') || keys.has('KeyA')) ix -= 1;
    if (keys.has('ArrowRight') || keys.has('KeyD')) ix += 1;
    if (keys.has('ArrowUp') || keys.has('KeyW')) iz -= 1;
    if (keys.has('ArrowDown') || keys.has('KeyS')) iz += 1;
    const ilen = Math.hypot(ix, iz);
    if (ilen > 1) {
      ix /= ilen;
      iz /= ilen;
    }

    let motorActive = 0;

    // 4. Claw state machine
    if (phase === 'ready') {
      const speed = activeConfig.physics.clawSpeed;
      if (ilen > 0.01) {
        clawX = THREE.MathUtils.clamp(clawX + ix * speed * dt, PLAY_MIN_X, PLAY_MAX_X);
        clawZ = THREE.MathUtils.clamp(clawZ + iz * speed * dt, PLAY_MIN_Z, PLAY_MAX_Z);
        motorActive = 0.65;
      }
      targetProngAngle = 0.24;
      setHubColor('#ffffff');

      if (aimDirty || ilen > 0.01 || !cachedAimResult) {
        cachedAimResult = findBoxUnderClaw();
        aimDirty = false;
      }
      const aim = cachedAimResult;
      const series = aim.box ? aim.box.skin[0] : null;
      const aimKey = aim.betweenTwo ? 'between' : series ?? 'none';
      if (aimKey !== lastAimKey) {
        lastAimKey = aimKey;
        lastTargetSeries = series;
        if (aim.betweenTwo) {
          emitSnapshot('Between two boxes — center reticle on one');
        } else if (series) {
          emitSnapshot(`Aligned over ${series} blind box`);
        } else {
          emitSnapshot('Ready — align the claw and drop');
        }
      }
    } else if (phase === 'dropping') {
      motorActive = 0.85;
      cableLen = Math.min(targetDropLen, cableLen + 1.9 * dt);
      if (cableLen >= targetDropLen - 0.005) {
        cableLen = targetDropLen;
        phase = 'grabbing';
        phaseTimer = 0;
        audio.clawSnap();

        // Evaluate all real rigid-body blind boxes inside the 3-prong envelope
        clawAssembly.updateWorldMatrix(true, false);
        clawAssembly.getWorldPosition(_vec3A);
        const grabCenterY = _vec3A.y - 0.62;

        const inRange: BoxFootprint[] = [];
        for (const b of boxes) {
          if (b.state !== 'active') continue;
          const m = measureBoxAt(b, _vec3A.x, _vec3A.z);
          const vDist = Math.abs(b.body.position.y - grabCenterY);
          if (m.edgeDist < 0.24 && m.centerDist < 0.46 && vDist < 0.72) {
            inRange.push(m);
          }
        }
        inRange.sort((a, b) => a.score - b.score);

        // Check if claw landed straddling the gap between two neighboring boxes!
        let wedgedBetweenTwo = false;
        if (inRange.length >= 2) {
          const c0 = inRange[0];
          const c1 = inRange[1];
          const sameTier = Math.abs(c0.topY - c1.topY) < 0.45;
          const bothInsideJaws = c0.edgeDist < 0.22 && c1.edgeDist < 0.22;
          const neitherCentered = c0.centerDist > 0.16 && c1.centerDist - c0.centerDist < 0.16;
          if (sameTier && bothInsideJaws && neitherCentered) {
            wedgedBetweenTwo = true;
          }
        }

        if (wedgedBetweenTwo) {
          // Real physics: jaws gently wedge & separate the two neighboring boxes instead of glitch-welding through them!
          for (let i = 0; i < 2; i++) {
            const b = inRange[i].box;
            b.body.wakeUp();
            const dx = b.body.position.x - _vec3A.x;
            const dz = b.body.position.z - _vec3A.z;
            const d = Math.max(0.05, Math.hypot(dx, dz));
            b.body.applyImpulse(
              new CANNON.Vec3((dx / d) * 0.55, 0.22, (dz / d) * 0.55),
              new CANNON.Vec3(0, BOX_H * 0.35, 0)
            );
          }
          audio.boxHit(0.5);
          targetProngAngle = 0.14;
          setHubColor('#ffb020');
          emitSnapshot('Between two boxes — nudged them apart! Aim over one');
        } else if (inRange.length > 0) {
          const hit = inRange[0];
          const caught = hit.box;
          caught.body.wakeUp();
          heldBox = caught;
          grabStartCableLen = cableLen;
          snagTimer = 0;
          gripQuality = THREE.MathUtils.clamp(1 - hit.centerDist / 0.44, 0, 1);
          // Extreme edge grabs may slip under torque during lift; centered grabs hold solidly
          willSlip =
            activeConfig.physics.enableSlip &&
            gripQuality < activeConfig.physics.slipThreshold &&
            Math.random() < activeConfig.physics.slipChance;
          slipCableLen = THREE.MathUtils.lerp(CABLE_MIN + 0.35, cableLen - 0.25, Math.random());

          // Start from box's real offset so it lifts vertically clear BEFORE centering under the hub!
          heldStartOffset.set(
            THREE.MathUtils.clamp(caught.body.position.x - _vec3A.x, -0.22, 0.22),
            THREE.MathUtils.clamp(caught.body.position.y - _vec3A.y, -0.74, -0.46),
            THREE.MathUtils.clamp(caught.body.position.z - _vec3A.z, -0.18, 0.18)
          );
          heldOffset.set(
            THREE.MathUtils.clamp((caught.body.position.x - _vec3A.x) * 0.4, -0.09, 0.09),
            -0.56,
            THREE.MathUtils.clamp((caught.body.position.z - _vec3A.z) * 0.4, -0.07, 0.07)
          );
          _euler.setFromQuaternion(
            _currQuat.set(
              caught.body.quaternion.x,
              caught.body.quaternion.y,
              caught.body.quaternion.z,
              caught.body.quaternion.w
            )
          );
          heldRotTarget.set(
            THREE.MathUtils.clamp((caught.body.position.z - _vec3A.z) * 0.75, -0.25, 0.25),
            _euler.y,
            THREE.MathUtils.clamp(-(caught.body.position.x - _vec3A.x) * 0.85, -0.28, 0.28)
          );
          targetProngAngle = -0.02;
          setHubColor('#4fd9a0');
          emitSnapshot(`Gripping ${caught.skin[0]} blind box!`);
        } else {
          targetProngAngle = -0.15;
          emitSnapshot('Missed — use Side or Top view to center');
        }
      }
    } else if (phase === 'grabbing') {
      phaseTimer += dt;
      if (phaseTimer > 0.35) {
        phase = 'lifting';
        phaseTimer = 0;
      }
    } else if (phase === 'lifting') {
      motorActive = 0.95;
      cableLen = Math.max(CABLE_MIN, cableLen - 1.55 * dt);

      // Physical off-center edge slip! Box releases into full rigid-body tumble onto pile below!
      if (heldBox && willSlip && cableLen <= slipCableLen) {
        audio.slip();
        heldBox.body.wakeUp();
        heldBox.body.angularVelocity.set(
          (Math.random() - 0.5) * 4.5,
          (Math.random() - 0.5) * 3.0,
          (Math.random() - 0.5) * 4.5
        );
        heldBox = null;
        willSlip = false;
        setHubColor('#f0542c');
        emitSnapshot('Slipped from prongs! Center closer on the box');
      }

      if (cableLen <= CABLE_MIN + 0.005) {
        cableLen = CABLE_MIN;
        if (heldBox) {
          phase = 'returning';
          emitSnapshot(`Carrying ${heldBox.skin[0]} blind box to prize chute...`);
        } else {
          phase = 'ready';
          setHubColor('#ffffff');
          emitSnapshot('Ready — align the claw and drop');
        }
      }
    } else if (phase === 'returning') {
      motorActive = 0.75;
      const dx = CHUTE_X - clawX;
      const dz = CHUTE_Z - clawZ;
      const dist = Math.hypot(dx, dz);
      const returnSpeed = 1.9;
      if (dist <= returnSpeed * dt + 0.015) {
        clawX = CHUTE_X;
        clawZ = CHUTE_Z;
        phase = 'releasing';
        phaseTimer = 0;
        targetProngAngle = 0.56;
        audio.clawSnap();
        if (heldBox) {
          // Release grip: gravity drops the rigid body straight down the open chute shaft!
          heldBox.body.wakeUp();
          heldBox.body.velocity.set((Math.random() - 0.5) * 0.2, -0.8, (Math.random() - 0.5) * 0.2);
          heldBox.body.angularVelocity.set(2.0, 2.8, -1.6);
          heldBox = null;
        }
        emitSnapshot('Releasing over prize chute!');
      } else {
        clawX += (dx / dist) * returnSpeed * dt;
        clawZ += (dz / dist) * returnSpeed * dt;
      }
    } else if (phase === 'releasing') {
      phaseTimer += dt;
      if (phaseTimer > 1.0 && !pendingWinSkin) {
        phase = 'ready';
        lastAimKey = '';
        setHubColor('#ffffff');
        emitSnapshot('Ready — align the claw and drop');
      }
    } else if (phase === 'celebrating') {
      winDelayTimer += dt;
      if (winDelayTimer > 0.85 && pendingWinSkin) {
        const caught = pendingWinSkin;
        pendingWinSkin = null;
        phase = 'ready';
        targetProngAngle = 0.24;
        setHubColor('#ffffff');
        const remaining = boxes.filter((b) => b.state === 'active').length;
        if (remaining === 0) {
          populateBoxes(false);
        } else {
          emitSnapshot('Ready — align the claw and drop');
        }
        callbacks.onBoxCaught(caught);
      }
    }

    audio.motor(motorActive);

    // 5. Update gantry, pendulum swing, cable, prongs & live volumetric beam
    const vx = (clawX - prevClawX) / Math.max(0.004, dt);
    const vz = (clawZ - prevClawZ) / Math.max(0.004, dt);
    prevClawX = clawX;
    prevClawZ = clawZ;

    const targetSwayZ = THREE.MathUtils.clamp(vx * 0.12, -0.26, 0.26);
    const targetSwayX = THREE.MathUtils.clamp(-vz * 0.12, -0.26, 0.26);
    swayVZ += ((targetSwayZ - swayZ) * 44 - swayVZ * 5.8) * dt;
    swayZ += swayVZ * dt;
    swayVX += ((targetSwayX - swayX) * 44 - swayVX * 5.8) * dt;
    swayX += swayVX * dt;

    bridgeGroup.position.z = clawZ;
    trolleyGroup.position.x = clawX;
    winchDrum.rotation.x += motorActive * dt * 8;
    pendulumPivot.rotation.set(swayX, 0, swayZ);

    cableMesh.scale.y = cableLen;
    cableMesh.position.y = -cableLen / 2;
    clawAssembly.position.y = -cableLen;

    prongAngle = THREE.MathUtils.damp(prongAngle, targetProngAngle, 12, dt);
    for (let i = 0; i < prongPivots.length; i++) {
      prongPivots[i].rotation.z = prongAngle;
    }

    // Sync world matrices so soft prong contact forces & grip controller match exact 3D claw pose
    cabinet.updateMatrixWorld(true);
    clawAssembly.getWorldPosition(_vec3A);

    // Soft bounded prong-tip contact nudging (replaces infinite-mass teleporting kinematic colliders!)
    if (!heldBox && (phase === 'dropping' || phase === 'grabbing')) {
      for (let i = 0; i < 3; i++) {
        prongTipMarkers[i].getWorldPosition(_vec3B);
        for (const b of boxes) {
          if (b.state !== 'active') continue;
          const m = measureBoxAt(b, _vec3B.x, _vec3B.z);
          const dy = _vec3B.y - b.body.position.y;
          if (m.edgeDist < 0.045 && Math.abs(dy) < m.halfY + 0.045) {
            b.body.wakeUp();
            const px = b.body.position.x - _vec3B.x;
            const pz = b.body.position.z - _vec3B.z;
            const pd = Math.max(0.04, Math.hypot(px, pz));
            const fMag = 6.5;
            b.body.applyForce(
              new CANNON.Vec3((px / pd) * fMag, 0, (pz / pd) * fMag),
              new CANNON.Vec3(0, THREE.MathUtils.clamp(dy, -0.22, 0.22), 0)
            );
          }
        }
      }
    }

    // 6. Apply bounded physical PD spring-damper force & rotational grip torque to held rigid body!
    if (heldBox) {
      const b = heldBox.body;
      b.wakeUp();

      // Lift vertically clear of neighbors BEFORE smoothly centering under the claw hub!
      const liftProgress =
        phase === 'grabbing'
          ? 0
          : THREE.MathUtils.clamp((grabStartCableLen - cableLen) / 0.42, 0, 1);
      const ox = THREE.MathUtils.lerp(heldStartOffset.x, heldOffset.x, liftProgress);
      const oy = THREE.MathUtils.lerp(heldStartOffset.y, heldOffset.y, Math.min(1, liftProgress * 1.4 + 0.25));
      const oz = THREE.MathUtils.lerp(heldStartOffset.z, heldOffset.z, liftProgress);

      const tx = _vec3A.x + ox;
      const ty = _vec3A.y + oy;
      const tz = _vec3A.z + oz;

      const errX = tx - b.position.x;
      const errY = ty - b.position.y;
      const errZ = tz - b.position.z;
      const errDist = Math.hypot(errX, errY, errZ);

      // Physical snag/slip guard: if held box gets blocked/wedged by neighbors, release cleanly instead of bungee-glitches!
      if ((phase === 'lifting' || phase === 'returning') && errDist > 0.56) {
        snagTimer += dt;
        if (snagTimer > 0.16) {
          audio.slip();
          heldBox = null;
          willSlip = false;
          snagTimer = 0;
          setHubColor('#f0542c');
          emitSnapshot('Snagged on neighbor — slipped from prongs!');
        }
      } else {
        snagTimer = Math.max(0, snagTimer - dt * 2);
      }

      if (heldBox) {
        const kp = 125 + gripQuality * 45;
        const kd = 15;
        const fx = THREE.MathUtils.clamp(errX * kp - b.velocity.x * kd, -24, 24);
        const fy = THREE.MathUtils.clamp(
          errY * kp - b.velocity.y * kd + b.mass * Math.abs(activeConfig.physics.gravity),
          -18,
          42
        );
        const fz = THREE.MathUtils.clamp(errZ * kp - b.velocity.z * kd, -24, 24);
        b.applyForce(new CANNON.Vec3(fx, fy, fz));

        // Rotational grip alignment with gentle pendulum & edge-grab wobble
        const wobble = willSlip ? Math.sin(animClock * 26) * 0.16 : 0;
        _euler.set(
          heldRotTarget.x + swayX * 0.85 + wobble,
          heldRotTarget.y,
          heldRotTarget.z + swayZ * 0.85 - wobble * 0.75
        );
        _targetQuat.setFromEuler(_euler);
        _currQuat.set(b.quaternion.x, b.quaternion.y, b.quaternion.z, b.quaternion.w);
        _diffQuat.copy(_targetQuat).multiply(_currQuat.invert());
        if (_diffQuat.w < 0) {
          _diffQuat.set(-_diffQuat.x, -_diffQuat.y, -_diffQuat.z, -_diffQuat.w);
        }
        const angle = 2 * Math.acos(THREE.MathUtils.clamp(_diffQuat.w, -1, 1));
        if (angle > 0.001) {
          const s = Math.sqrt(Math.max(1e-6, 1 - _diffQuat.w * _diffQuat.w));
          _axis.set(_diffQuat.x / s, _diffQuat.y / s, _diffQuat.z / s);
          const kt = 10;
          b.torque.x += THREE.MathUtils.clamp(_axis.x * angle * kt - b.angularVelocity.x * 2.0, -8, 8);
          b.torque.y += THREE.MathUtils.clamp(_axis.y * angle * kt - b.angularVelocity.y * 2.0, -8, 8);
          b.torque.z += THREE.MathUtils.clamp(_axis.z * angle * kt - b.angularVelocity.z * 2.0, -8, 8);
        }
      }
    }

    // 7. Advance cannon-es 3D rigid-body physics world (true sleep-skip when idle & every active box is sleeping!)
    const boxesAllAsleep = boxes.every(
      (b) => b.state !== 'active' || b.body.sleepState === CANNON.Body.SLEEPING
    );
    const clawMoved = Math.abs(vx) > 0.001 || Math.abs(vz) > 0.001;
    const isPhysicsIdle = phase === 'ready' && ilen < 0.01 && !heldBox && boxesAllAsleep;

    if (!isPhysicsIdle) {
      world.step(1 / 60, dt, 3);
      aimDirty = true;

      // Sync visual Three.js blind box meshes from rigid bodies & check universal chute win sensor
      for (const b of boxes) {
        if (b.state === 'removed') continue;
        b.mesh.position.set(b.body.position.x, b.body.position.y, b.body.position.z);
        b.mesh.quaternion.set(b.body.quaternion.x, b.body.quaternion.y, b.body.quaternion.z, b.body.quaternion.w);

        // Universal Prize Chute Sensor: catches ANY box that drops or gets knocked into the open shaft!
        if (
          b.state === 'active' &&
          b.body.position.y < FLOOR_Y - 0.14 &&
          b.body.position.x < CHUTE_X + CHUTE_W / 2 + 0.08 &&
          b.body.position.z > CHUTE_Z - CHUTE_D / 2 - 0.08
        ) {
          triggerChuteWin(b);
        }

        if (b.state === 'won' && b.body.position.y < 0.72) {
          b.state = 'removed';
          b.mesh.visible = false;
          world.removeBody(b.body);
        }
      }
      syncBoxContactShadows();
    }

    // 8. Update 3D Joystick, DROP button & Pickup Chute flap animation
    joyTiltX = THREE.MathUtils.damp(joyTiltX, phase === 'ready' ? iz * 0.36 : 0, 14, dt);
    joyTiltZ = THREE.MathUtils.damp(joyTiltZ, phase === 'ready' ? -ix * 0.36 : 0, 14, dt);
    joyPivot.rotation.set(joyTiltX, 0, joyTiltZ);

    btnPress = THREE.MathUtils.damp(btnPress, 0, 11, dt);
    dropBtnMesh.position.y = 1.845 - btnPress * 0.04;

    pickupDoorVel += (-pickupDoorAngle * 38 - pickupDoorVel * 5.2) * dt;
    pickupDoorAngle += pickupDoorVel * dt;
    pickupDoorPivot.rotation.x = THREE.MathUtils.clamp(pickupDoorAngle, -1.08, 0.15);

    // 9. Update Drop Reticle & Volumetric Targeting Cone beneath the claw (cached when idle!)
    if (aimDirty || clawMoved || phase !== 'ready' || !cachedAimResult) {
      cachedAimResult = findBoxUnderClaw();
      aimDirty = false;
    }
    const aimNow = cachedAimResult;
    const showAim = phase === 'ready' || phase === 'dropping';
    reticleGroup.visible = showAim;
    beamCone.visible = showAim;
    const reticleHex = aimNow.betweenTwo ? '#f59e0b' : '#f0542c';
    reticleOuterMat.color.set(reticleHex);
    reticleDotMat.color.set(reticleHex);
    reticleGroup.position.set(clawX, aimNow.surfaceY + 0.025, clawZ);
    const reticleScale = 1 + Math.sin(animClock * 6) * 0.05;
    reticleOuter.scale.set(reticleScale, reticleScale, 1);

    const beamLen = Math.max(0.35, _vec3A.y - 0.25 - aimNow.surfaceY);
    beamCone.scale.set(1, beamLen, 1);
    beamCone.position.y = -0.25 - beamLen / 2;

    // 10. Update celebratory 3D bay confetti
    if (confetti.length) {
      confetti = confetti.filter((c) => {
        c.life -= dt;
        if (c.life <= 0) {
          scene.remove(c.mesh);
          return false;
        }
        c.vel.y -= 6.5 * dt;
        c.mesh.position.addScaledVector(c.vel, dt);
        c.mesh.rotation.x += c.rotVel.x * dt;
        c.mesh.rotation.y += c.rotVel.y * dt;
        c.mesh.rotation.z += c.rotVel.z * dt;
        c.mesh.scale.setScalar(Math.min(1, c.life * 2.5));
        return true;
      });
    }
  }

  function tick() {
    if (destroyed || paused) return;
    const now = performance.now();
    const totalDt = Math.min(0.25, Math.max(0.001, (now - lastTime) / 1000));
    lastTime = now;

    const steps = Math.max(1, Math.ceil(totalDt / 0.033));
    const subDt = totalDt / steps;
    for (let i = 0; i < steps; i++) {
      stepSimulation(subDt);
    }
    renderer.render(scene, camera);

    if (isSoftwareGl) {
      afterDraw(tick);
    } else {
      frameId = requestAnimationFrame(tick);
    }
  }

  emitSnapshot('Ready — align the claw and drop');
  tick();

  return {
    setMoveInput(dx: number, dz: number) {
      audio.wake();
      padMoveX = dx;
      padMoveZ = dz;
    },
    dropClaw,
    setCameraPreset,
    restock,
    setMuted(muted: boolean) {
      audio.setMuted(muted);
    },
    setCaughtDisplay(caught: number) {
      caughtDisplayCount = caught;
      refreshLedCounter(boxes.filter((b) => b.state === 'active').length);
    },
    applyConfig(nextConfig: AppConfig) {
      if (destroyed) return;
      activeConfig = nextConfig;
      world.gravity.set(0, nextConfig.physics.gravity, 0);
      for (const b of boxes) {
        if (b.state === 'active') {
          b.body.mass = nextConfig.physics.boxMass;
          b.body.updateMassProperties();
        }
      }

      // Hot-swap marquee, poster & side panel canvas textures from external JSON config
      const nextMarquee = trackTex(createMarqueeTexture(maxAniso, nextConfig.cabinet, texScale));
      const oldMarquee = marqueeMat.map;
      marqueeMat.map = nextMarquee;
      marqueeMat.emissiveMap = nextMarquee;
      marqueeMat.needsUpdate = true;
      oldMarquee?.dispose();

      const nextSide = trackTex(
        createCabinetSideTexture(maxAniso, nextConfig.cabinet, nextConfig.gacha.cardsPerBox, texScale)
      );
      const oldSide = sideDecalMat.map;
      sideDecalMat.map = nextSide;
      sideDecalMat.needsUpdate = true;
      oldSide?.dispose();

      const nextPoster = trackTex(
        createFrontPosterTexture(cachedCharacterImgs, maxAniso, nextConfig.cabinet, texScale)
      );
      const oldPoster = posterMat.map;
      posterMat.map = nextPoster;
      posterMat.needsUpdate = true;
      oldPoster?.dispose();

      // Ensure any newly configured blind box skins are built and ready
      buildSkinMaterials();
    },
    setPaused(nextPaused: boolean) {
      if (paused === nextPaused) return;
      paused = nextPaused;
      if (paused) {
        cancelAnimationFrame(frameId);
        clearTimeout(frameId);
        keys.clear();
        padMoveX = 0;
        padMoveZ = 0;
        audio.motor(0);
      } else {
        lastTime = performance.now();
        tick();
      }
    },
    getSnapshot,
    destroy() {
      destroyed = true;
      cancelIdlePreheat?.();
      cancelIdlePreheat = null;
      cancelAnimationFrame(frameId);
      clearTimeout(frameId);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
      window.removeEventListener('resize', onResize);
      canvas.removeEventListener('webglcontextlost', onContextLost);
      for (const ev of wakeEvents) window.removeEventListener(ev, audio.wake, true);

      controls.dispose();
      audio.dispose();
      envTex.dispose();
      geometries.forEach((g) => g.dispose());
      materials.forEach((m) => m.dispose());
      textures.forEach((t) => t.dispose());
      renderer.dispose();
      if (canvas.parentElement === container) {
        container.removeChild(canvas);
      }
    },
  };
}
