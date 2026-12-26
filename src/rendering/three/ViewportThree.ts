import * as THREE from 'three';
import type { AnimatedMonsterHandle, DungeonRaycastHit, VisualThemeMode } from './types.ts';
import { createMonsterModel, disposeObject3D } from './MonsterModelFactory.ts';

const TILE_SIZE = 4.0;
const WALL_HEIGHT = 3.4;
const EYE_HEIGHT = 1.66;

interface ThemePalette {
  bg: number;
  fog: number;
  fogDensity: number;
  hemiSky: number;
  hemiGround: number;
  hemiIntensity: number;
  dirColor: number;
  dirIntensity: number;
  lanternColor: number;
  lanternIntensity: number;
  wallMain: number;
  wallTrim: number;
  wallAccent: number;
  floorMain: number;
  floorGroove: number;
  ceilingMain: number;
  doorLeaf: number;
  doorFrame: number;
  doorGlow: number;
  treasureBase: number;
  treasureGlow: number;
  portalUp: number;
  portalDown: number;
  moteColor: number;
}

const PALETTES: Record<VisualThemeMode, ThemePalette> = {
  cyber: {
    bg: 0x0c131d,
    fog: 0x0c131d,
    fogDensity: 0.064,
    hemiSky: 0x76bfd8,
    hemiGround: 0x2c221b,
    hemiIntensity: 0.95,
    dirColor: 0x8be2f0,
    dirIntensity: 0.65,
    lanternColor: 0xffcf88,
    lanternIntensity: 4.2,
    wallMain: 0x243142,
    wallTrim: 0x6b563c,
    wallAccent: 0x2dd4bf,
    floorMain: 0x1a2330,
    floorGroove: 0x2b3e52,
    ceilingMain: 0x141b26,
    doorLeaf: 0x2c3c4f,
    doorFrame: 0x8c6d46,
    doorGlow: 0x38e8d0,
    treasureBase: 0x9b7742,
    treasureGlow: 0xf7b955,
    portalUp: 0x34d399,
    portalDown: 0x38bdf8,
    moteColor: 0x67e8f9,
  },
  classic: {
    bg: 0x17141a,
    fog: 0x17141a,
    fogDensity: 0.06,
    hemiSky: 0xffe5b4,
    hemiGround: 0x2e3b36,
    hemiIntensity: 1.05,
    dirColor: 0xffd79e,
    dirIntensity: 0.6,
    lanternColor: 0xffb347,
    lanternIntensity: 4.8,
    wallMain: 0x6e6456,
    wallTrim: 0x4b5848,
    wallAccent: 0xf5b942,
    floorMain: 0x474036,
    floorGroove: 0x2f3b32,
    ceilingMain: 0x2d2720,
    doorLeaf: 0x5c3e26,
    doorFrame: 0x847664,
    doorGlow: 0xf5b942,
    treasureBase: 0x7c5328,
    treasureGlow: 0xffcc4d,
    portalUp: 0x5eead4,
    portalDown: 0xf59e0b,
    moteColor: 0xffe08a,
  },
};

interface DoorAnimEntry {
  leaf: THREE.Object3D;
  glow: THREE.Mesh;
  isOpen: boolean;
  openProgress: number;
  basePos: THREE.Vector3;
  baseRotY: number;
}

interface PropAnimEntry {
  mesh: THREE.Object3D;
  kind: 'treasure' | 'portal' | 'sconce';
  baseY: number;
  phase: number;
}

/**
 * Procedural Canvas Texture Generator for tactile Tunic x Vaporum low-poly surfaces
 */
function createProceduralTexture(
  kind: 'wall' | 'floor' | 'door',
  theme: VisualThemeMode
): THREE.CanvasTexture {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d')!;

  if (theme === 'classic') {
    if (kind === 'wall') {
      // Warm hand-painted sandstone blocks with soft beveled edges
      ctx.fillStyle = '#6e6456';
      ctx.fillRect(0, 0, size, size);

      const rows = 4;
      const rowH = size / rows;
      for (let r = 0; r < rows; r++) {
        const cols = 2;
        const colW = size / cols;
        const offset = (r % 2) * (colW * 0.5);
        for (let c = -1; c <= cols; c++) {
          const x = c * colW + offset;
          const y = r * rowH;
          const shade = ((r * 7 + c * 13) & 3) * 6 - 9;
          ctx.fillStyle = `rgb(${112 + shade}, ${102 + shade}, ${88 + shade})`;
          ctx.fillRect(x + 4, y + 4, colW - 8, rowH - 8);
          // Warm top bevel highlight
          ctx.fillStyle = 'rgba(255, 240, 210, 0.14)';
          ctx.fillRect(x + 4, y + 4, colW - 8, 5);
          // Deep bottom crevice
          ctx.fillStyle = 'rgba(20, 16, 12, 0.28)';
          ctx.fillRect(x + 4, y + rowH - 9, colW - 8, 5);
        }
      }
      // Subtle mossy patina near bottom
      const mossGrad = ctx.createLinearGradient(0, size * 0.72, 0, size);
      mossGrad.addColorStop(0, 'rgba(65, 95, 72, 0)');
      mossGrad.addColorStop(1, 'rgba(58, 92, 68, 0.45)');
      ctx.fillStyle = mossGrad;
      ctx.fillRect(0, size * 0.72, size, size * 0.28);
    } else if (kind === 'floor') {
      // Tactile flagstone paving
      ctx.fillStyle = '#36322b';
      ctx.fillRect(0, 0, size, size);
      const pads = [
        [8, 8, 114, 114],
        [134, 8, 114, 114],
        [8, 134, 114, 114],
        [134, 134, 114, 114],
      ];
      pads.forEach(([x, y, w, h], idx) => {
        const delta = (idx % 2) * 8 - 4;
        ctx.fillStyle = `rgb(${78 + delta}, ${70 + delta}, ${60 + delta})`;
        ctx.fillRect(x, y, w, h);
        ctx.strokeStyle = 'rgba(255, 238, 200, 0.1)';
        ctx.lineWidth = 3;
        ctx.strokeRect(x + 2, y + 2, w - 4, h - 4);
      });
    } else {
      // Banded oak timber door
      ctx.fillStyle = '#5c3e26';
      ctx.fillRect(0, 0, size, size);
      for (let i = 0; i < 4; i++) {
        const x = i * (size / 4);
        ctx.fillStyle = i % 2 === 0 ? 'rgba(0,0,0,0.1)' : 'rgba(255,220,180,0.06)';
        ctx.fillRect(x, 0, size / 4, size);
        ctx.fillStyle = 'rgba(18, 10, 5, 0.45)';
        ctx.fillRect(x, 0, 3, size);
      }
      // Hammered iron bands
      ctx.fillStyle = '#3c3b3d';
      ctx.fillRect(0, 44, size, 22);
      ctx.fillRect(0, size - 66, size, 22);
      ctx.fillStyle = '#d4a353';
      for (let rx = 24; rx < size; rx += 42) {
        ctx.beginPath();
        ctx.arc(rx, 55, 4, 0, Math.PI * 2);
        ctx.arc(rx, size - 55, 4, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else {
    // Cyber-Vaporum: Brushed obsidian steel + recessed brass trim & subtle circuit channels
    if (kind === 'wall') {
      ctx.fillStyle = '#1e2938';
      ctx.fillRect(0, 0, size, size);
      // Outer machined frame
      ctx.strokeStyle = '#33465d';
      ctx.lineWidth = 8;
      ctx.strokeRect(6, 6, size - 12, size - 12);
      // Recessed central bulkhead plate
      ctx.fillStyle = '#253345';
      ctx.fillRect(22, 24, size - 44, size - 52);
      // Horizontal Vaporum brass seam
      ctx.fillStyle = '#6c573c';
      ctx.fillRect(14, size * 0.56, size - 28, 10);
      // Subtle teal conduit line
      ctx.fillStyle = 'rgba(45, 212, 191, 0.35)';
      ctx.fillRect(28, size * 0.56 + 4, size - 56, 2);
      // Rivets in corners
      ctx.fillStyle = '#8b7355';
      [
        [20, 20],
        [size - 20, 20],
        [20, size - 20],
        [size - 20, size - 20],
      ].forEach(([rx, ry]) => {
        ctx.beginPath();
        ctx.arc(rx, ry, 4.5, 0, Math.PI * 2);
        ctx.fill();
      });
    } else if (kind === 'floor') {
      // Industrial diamond-grid deck plate with subtle recessed channel
      ctx.fillStyle = '#16202d';
      ctx.fillRect(0, 0, size, size);
      ctx.fillStyle = '#1e2b3c';
      ctx.fillRect(10, 10, size - 20, size - 20);
      ctx.strokeStyle = '#2d4057';
      ctx.lineWidth = 4;
      ctx.strokeRect(18, 18, size - 36, size - 36);
      // Subtle diagonal brass/teal corner inlays
      ctx.strokeStyle = 'rgba(45, 212, 191, 0.16)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(18, size / 2);
      ctx.lineTo(size - 18, size / 2);
      ctx.moveTo(size / 2, 18);
      ctx.lineTo(size / 2, size - 18);
      ctx.stroke();
    } else {
      // Heavy vault bulkhead door
      ctx.fillStyle = '#263547';
      ctx.fillRect(0, 0, size, size);
      ctx.strokeStyle = '#7c6241';
      ctx.lineWidth = 10;
      ctx.strokeRect(12, 12, size - 24, size - 24);
      // Center seam & chevrons
      ctx.fillStyle = '#141d28';
      ctx.fillRect(size / 2 - 4, 16, 8, size - 32);
      ctx.fillStyle = 'rgba(56, 232, 208, 0.35)';
      ctx.fillRect(size / 2 - 1, 36, 2, size - 72);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  return tex;
}

/**
 * Three.js Stylized First-Person Dungeon Renderer (Tunic x Vaporum Vibe)
 *
 * Renders the live 3D dungeon world, animated low-poly / GLB monsters,
 * interactive doors & chests, atmospheric lighting & motes, and smooth
 * grid-step camera motion for exploration, combat, title, and town backdrop.
 */
export class ViewportThree {
  container: HTMLElement;
  renderer: THREE.WebGLRenderer;
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  theme: VisualThemeMode;

  // Lighting
  private hemiLight: THREE.HemisphereLight;
  private dirLight: THREE.DirectionalLight;
  private lanternLight: THREE.PointLight;
  private combatSpotLight: THREE.SpotLight;

  // Scene groups
  private dungeonGroup: THREE.Group;
  private backdropGroup: THREE.Group;
  private worldMonsterGroup: THREE.Group;
  private combatStageGroup: THREE.Group;
  private moteSystem: THREE.Points | null = null;
  private moteVelocities: Float32Array = new Float32Array(0);

  // Materials & textures
  private textures: {
    wall?: THREE.CanvasTexture;
    floor?: THREE.CanvasTexture;
    door?: THREE.CanvasTexture;
  } = {};
  private materials: Record<string, THREE.MeshStandardMaterial> = {};

  // Dungeon cache state
  private builtFloorKey: string = '';
  private doorAnims: Map<string, DoorAnimEntry> = new Map();
  private propAnims: PropAnimEntry[] = [];
  private interactableMeshes: THREE.Object3D[] = [];
  private worldMonsters: Map<string, AnimatedMonsterHandle> = new Map();

  // Combat stage state
  private combatMode: boolean = false;
  private combatHandles: AnimatedMonsterHandle[] = [];
  private combatTargetRing: THREE.Mesh | null = null;
  private combatEnemyKey: string = '';

  // Camera smooth interpolation
  private currentPos: THREE.Vector3 = new THREE.Vector3(0, EYE_HEIGHT, 0);
  private targetPos: THREE.Vector3 = new THREE.Vector3(0, EYE_HEIGHT, 0);
  private currentYaw: number = 0;
  private targetYaw: number = 0;
  private cameraInitialized: boolean = false;
  private lastTileX: number = -999;
  private lastTileY: number = -999;
  private stepBobTimer: number = 0;
  private shakeIntensity: number = 0;
  private bumpOffset: THREE.Vector3 = new THREE.Vector3();
  private reduceMotion: boolean = false;

  // Backdrop / Hero state
  private backdropMode: boolean = true;
  private elapsedSeconds: number = 0;
  private lastFrameMs: number = performance.now();
  private raycaster: THREE.Raycaster = new THREE.Raycaster();

  constructor(container: HTMLElement, initialTheme: VisualThemeMode = 'cyber') {
    this.container = container;
    this.theme = initialTheme;

    this.scene = new THREE.Scene();
    const palette = PALETTES[this.theme];
    this.scene.background = new THREE.Color(palette.bg);
    this.scene.fog = new THREE.FogExp2(palette.fog, palette.fogDensity);

    const width = Math.max(container.clientWidth || window.innerWidth, 320);
    const height = Math.max(container.clientHeight || window.innerHeight, 240);

    this.camera = new THREE.PerspectiveCamera(62, width / height, 0.1, 48);
    this.camera.position.set(0, EYE_HEIGHT, 0);

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(width, height);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.18;

    this.renderer.domElement.id = 'three-canvas';
    this.renderer.domElement.className = 'three-viewport-canvas';
    this.container.appendChild(this.renderer.domElement);

    // Lighting setup
    this.hemiLight = new THREE.HemisphereLight(
      palette.hemiSky,
      palette.hemiGround,
      palette.hemiIntensity
    );
    this.scene.add(this.hemiLight);

    this.dirLight = new THREE.DirectionalLight(palette.dirColor, palette.dirIntensity);
    this.dirLight.position.set(8, 16, 6);
    this.scene.add(this.dirLight);

    this.lanternLight = new THREE.PointLight(
      palette.lanternColor,
      palette.lanternIntensity,
      18,
      1.45
    );
    this.lanternLight.position.set(0, EYE_HEIGHT + 0.35, 0);
    this.lanternLight.castShadow = true;
    this.lanternLight.shadow.mapSize.set(512, 512);
    this.lanternLight.shadow.bias = -0.002;
    this.scene.add(this.lanternLight);

    this.combatSpotLight = new THREE.SpotLight(0xffe6c2, 0, 14, Math.PI / 4, 0.6, 1.2);
    this.scene.add(this.combatSpotLight);
    this.scene.add(this.combatSpotLight.target);

    // Scene groups
    this.dungeonGroup = new THREE.Group();
    this.backdropGroup = new THREE.Group();
    this.worldMonsterGroup = new THREE.Group();
    this.combatStageGroup = new THREE.Group();
    this.scene.add(this.dungeonGroup);
    this.scene.add(this.backdropGroup);
    this.scene.add(this.worldMonsterGroup);
    this.scene.add(this.combatStageGroup);

    this.buildMaterials();
    this.buildAmbientMotes();
    this.buildHeroBackdrop();

    // Respect OS reduced motion preference
    if (typeof window !== 'undefined' && window.matchMedia) {
      this.reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    }
  }

  get domElement(): HTMLCanvasElement {
    return this.renderer.domElement;
  }

  setVisible(visible: boolean): void {
    this.renderer.domElement.style.display = visible ? 'block' : 'none';
  }

  setBackdropMode(enabled: boolean): void {
    this.backdropMode = enabled;
    this.backdropGroup.visible = enabled;
    this.dungeonGroup.visible = !enabled;
    this.worldMonsterGroup.visible = !enabled && !this.combatMode;
    this.combatStageGroup.visible = !enabled && this.combatMode;
  }

  setSize(width: number, height: number): void {
    const safeW = Math.max(Math.floor(width), 1);
    const safeH = Math.max(Math.floor(height), 1);
    this.camera.aspect = safeW / safeH;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(safeW, safeH, false);
  }

  setTheme(theme: VisualThemeMode): void {
    if (this.theme === theme) return;
    this.theme = theme;
    const p = PALETTES[theme];

    this.scene.background = new THREE.Color(p.bg);
    this.scene.fog = new THREE.FogExp2(p.fog, p.fogDensity);
    this.hemiLight.color.setHex(p.hemiSky);
    this.hemiLight.groundColor.setHex(p.hemiGround);
    this.hemiLight.intensity = p.hemiIntensity;
    this.dirLight.color.setHex(p.dirColor);
    this.dirLight.intensity = p.dirIntensity;
    this.lanternLight.color.setHex(p.lanternColor);
    this.lanternLight.intensity = p.lanternIntensity;

    this.buildMaterials();

    if (this.moteSystem) {
      const mat = this.moteSystem.material as THREE.PointsMaterial;
      mat.color.setHex(p.moteColor);
    }

    // Rebuild hero backdrop and force dungeon refresh
    this.clearGroup(this.backdropGroup);
    this.buildHeroBackdrop();
    this.builtFloorKey = '';

    // Update active monster models
    this.worldMonsters.forEach((h) => h.setTheme(theme));
    this.combatHandles.forEach((h) => h.setTheme(theme));
  }

  triggerBump(direction: 'forward' | 'backward' = 'forward'): void {
    const forward = new THREE.Vector3(0, 0, direction === 'forward' ? -1 : 1);
    forward.applyAxisAngle(new THREE.Vector3(0, 1, 0), this.currentYaw);
    this.bumpOffset.copy(forward.multiplyScalar(0.28));
  }

  triggerCameraShake(intensity: number = 0.16): void {
    this.shakeIntensity = Math.max(this.shakeIntensity, intensity);
  }

  // ══════════════════════════════════════════════════════════════
  // Materials & Atmospheric Motes
  // ══════════════════════════════════════════════════════════════

  private buildMaterials(): void {
    const p = PALETTES[this.theme];
    this.textures.wall?.dispose();
    this.textures.floor?.dispose();
    this.textures.door?.dispose();

    this.textures.wall = createProceduralTexture('wall', this.theme);
    this.textures.floor = createProceduralTexture('floor', this.theme);
    this.textures.door = createProceduralTexture('door', this.theme);

    const isCyber = this.theme === 'cyber';

    this.materials.wall = new THREE.MeshStandardMaterial({
      map: this.textures.wall,
      color: 0xffffff,
      roughness: isCyber ? 0.48 : 0.85,
      metalness: isCyber ? 0.35 : 0.06,
      flatShading: true,
    });

    this.materials.trim = new THREE.MeshStandardMaterial({
      color: p.wallTrim,
      roughness: isCyber ? 0.42 : 0.82,
      metalness: isCyber ? 0.55 : 0.1,
      flatShading: true,
    });

    this.materials.accentGlow = new THREE.MeshStandardMaterial({
      color: p.wallAccent,
      emissive: p.wallAccent,
      emissiveIntensity: 1.4,
      roughness: 0.25,
      metalness: 0.2,
    });

    this.materials.floor = new THREE.MeshStandardMaterial({
      map: this.textures.floor,
      color: 0xffffff,
      roughness: isCyber ? 0.55 : 0.88,
      metalness: isCyber ? 0.25 : 0.04,
    });

    this.materials.ceiling = new THREE.MeshStandardMaterial({
      color: p.ceilingMain,
      roughness: 0.85,
      metalness: isCyber ? 0.3 : 0.05,
      flatShading: true,
    });

    this.materials.doorLeaf = new THREE.MeshStandardMaterial({
      map: this.textures.door,
      color: 0xffffff,
      roughness: isCyber ? 0.45 : 0.78,
      metalness: isCyber ? 0.45 : 0.12,
      flatShading: true,
    });

    this.materials.doorFrame = new THREE.MeshStandardMaterial({
      color: p.doorFrame,
      roughness: isCyber ? 0.4 : 0.78,
      metalness: isCyber ? 0.55 : 0.15,
      flatShading: true,
    });

    this.materials.doorGlow = new THREE.MeshStandardMaterial({
      color: p.doorGlow,
      emissive: p.doorGlow,
      emissiveIntensity: 1.6,
      roughness: 0.2,
    });

    this.materials.treasure = new THREE.MeshStandardMaterial({
      color: p.treasureBase,
      roughness: 0.45,
      metalness: 0.45,
      flatShading: true,
    });

    this.materials.treasureGlow = new THREE.MeshStandardMaterial({
      color: p.treasureGlow,
      emissive: p.treasureGlow,
      emissiveIntensity: 1.7,
      roughness: 0.2,
    });

    this.materials.portalUp = new THREE.MeshStandardMaterial({
      color: p.portalUp,
      emissive: p.portalUp,
      emissiveIntensity: 1.5,
      roughness: 0.25,
    });

    this.materials.portalDown = new THREE.MeshStandardMaterial({
      color: p.portalDown,
      emissive: p.portalDown,
      emissiveIntensity: 1.5,
      roughness: 0.25,
    });

    this.materials.trap = new THREE.MeshStandardMaterial({
      color: 0xd9534f,
      emissive: 0x991b1b,
      emissiveIntensity: 0.9,
      roughness: 0.5,
      metalness: 0.4,
    });
  }

  private buildAmbientMotes(): void {
    const count = 140;
    const positions = new Float32Array(count * 3);
    this.moteVelocities = new Float32Array(count);

    for (let i = 0; i < count; i++) {
      positions[i * 3] = (Math.random() - 0.5) * 18;
      positions[i * 3 + 1] = Math.random() * 3.1 + 0.15;
      positions[i * 3 + 2] = (Math.random() - 0.5) * 18;
      this.moteVelocities[i] = 0.08 + Math.random() * 0.18;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));

    const mat = new THREE.PointsMaterial({
      color: PALETTES[this.theme].moteColor,
      size: 0.07,
      transparent: true,
      opacity: 0.65,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });

    this.moteSystem = new THREE.Points(geo, mat);
    this.scene.add(this.moteSystem);
  }

  /**
   * Curated atmospheric hero corridor displayed behind Loading, Title, and Town screens
   */
  private buildHeroBackdrop(): void {
    const corridorLen = 7;
    const floorGeo = new THREE.PlaneGeometry(TILE_SIZE, TILE_SIZE);
    const ceilGeo = new THREE.PlaneGeometry(TILE_SIZE, TILE_SIZE);
    const wallGeo = new THREE.BoxGeometry(0.45, WALL_HEIGHT, TILE_SIZE);
    const pillarGeo = new THREE.BoxGeometry(0.58, WALL_HEIGHT, 0.58);
    const beamGeo = new THREE.BoxGeometry(TILE_SIZE, 0.34, 0.42);
    const stripGeo = new THREE.BoxGeometry(0.1, 1.5, 0.1);

    for (let i = 0; i < corridorLen; i++) {
      const z = -i * TILE_SIZE;

      // Floor
      const fl = new THREE.Mesh(floorGeo, this.materials.floor);
      fl.rotation.x = -Math.PI / 2;
      fl.position.set(0, 0, z);
      fl.receiveShadow = true;
      this.backdropGroup.add(fl);

      // Ceiling
      const cl = new THREE.Mesh(ceilGeo, this.materials.ceiling);
      cl.rotation.x = Math.PI / 2;
      cl.position.set(0, WALL_HEIGHT, z);
      this.backdropGroup.add(cl);

      // Side walls
      const leftWall = new THREE.Mesh(wallGeo, this.materials.wall);
      leftWall.position.set(-TILE_SIZE / 2 - 0.2, WALL_HEIGHT / 2, z);
      leftWall.receiveShadow = true;
      this.backdropGroup.add(leftWall);

      const rightWall = new THREE.Mesh(wallGeo, this.materials.wall);
      rightWall.position.set(TILE_SIZE / 2 + 0.2, WALL_HEIGHT / 2, z);
      rightWall.receiveShadow = true;
      this.backdropGroup.add(rightWall);

      // Pillars & Overhead Arch Beam
      const leftPillar = new THREE.Mesh(pillarGeo, this.materials.trim);
      leftPillar.position.set(-TILE_SIZE / 2 + 0.12, WALL_HEIGHT / 2, z - TILE_SIZE / 2);
      this.backdropGroup.add(leftPillar);

      const rightPillar = new THREE.Mesh(pillarGeo, this.materials.trim);
      rightPillar.position.set(TILE_SIZE / 2 - 0.12, WALL_HEIGHT / 2, z - TILE_SIZE / 2);
      this.backdropGroup.add(rightPillar);

      const beam = new THREE.Mesh(beamGeo, this.materials.trim);
      beam.position.set(0, WALL_HEIGHT - 0.18, z - TILE_SIZE / 2);
      this.backdropGroup.add(beam);

      // Glowing wall sconces/conduits every 2 segments
      if (i % 2 === 1) {
        const lStrip = new THREE.Mesh(stripGeo, this.materials.accentGlow);
        lStrip.position.set(-TILE_SIZE / 2 + 0.15, 1.85, z);
        this.backdropGroup.add(lStrip);

        const rStrip = new THREE.Mesh(stripGeo, this.materials.accentGlow);
        rStrip.position.set(TILE_SIZE / 2 - 0.15, 1.85, z);
        this.backdropGroup.add(rStrip);
      }
    }

    // Focal obelisk / relic pedestal at the far end (pure Tunic x Vaporum centerpiece)
    const relicZ = -(corridorLen - 2) * TILE_SIZE;
    const ped = new THREE.Mesh(
      new THREE.CylinderGeometry(0.95, 1.25, 0.55, 6),
      this.materials.trim
    );
    ped.position.set(0, 0.275, relicZ);
    this.backdropGroup.add(ped);

    const crystal = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.65, 0),
      this.materials.accentGlow
    );
    crystal.position.set(0, 1.65, relicZ);
    crystal.name = 'hero-crystal';
    this.backdropGroup.add(crystal);

    const halo = new THREE.Mesh(
      new THREE.TorusGeometry(1.05, 0.045, 8, 28),
      this.materials.treasureGlow
    );
    halo.position.set(0, 1.65, relicZ);
    halo.name = 'hero-halo';
    this.backdropGroup.add(halo);

    // Back sealing wall
    const endWall = new THREE.Mesh(
      new THREE.BoxGeometry(TILE_SIZE + 0.8, WALL_HEIGHT, 0.5),
      this.materials.wall
    );
    endWall.position.set(0, WALL_HEIGHT / 2, -(corridorLen - 0.5) * TILE_SIZE);
    this.backdropGroup.add(endWall);
  }

  // ══════════════════════════════════════════════════════════════
  // Dungeon Floor Mesh Builder
  // ══════════════════════════════════════════════════════════════

  private buildDungeonFloor(dungeon: any): void {
    const floorData = dungeon.currentFloorData;
    if (!floorData || !floorData.tiles) return;

    this.clearGroup(this.dungeonGroup);
    this.doorAnims.clear();
    this.propAnims = [];
    this.interactableMeshes = [];

    const { width, height, tiles } = floorData;
    const floorNum = dungeon.currentFloor;

    // Shared geometries for fast batched construction
    const floorGeo = new THREE.PlaneGeometry(TILE_SIZE, TILE_SIZE);
    const ceilGeo = new THREE.PlaneGeometry(TILE_SIZE, TILE_SIZE);
    const wallBoxGeo = new THREE.BoxGeometry(TILE_SIZE, WALL_HEIGHT, TILE_SIZE);
    const plinthGeo = new THREE.BoxGeometry(TILE_SIZE + 0.14, 0.36, TILE_SIZE + 0.14);
    const corniceGeo = new THREE.BoxGeometry(TILE_SIZE + 0.12, 0.28, TILE_SIZE + 0.12);
    const sconceGeo = new THREE.BoxGeometry(0.14, 1.15, 0.14);
    const beamGeo = new THREE.BoxGeometry(TILE_SIZE, 0.26, 0.32);

    const isSolidTile = (tx: number, ty: number): boolean => {
      const t = dungeon.getTile(tx, ty);
      if (t === 'wall') return true;
      if (
        t === 'hidden_door' &&
        !dungeon.discoveredSecrets.has(`${floorNum}:${tx}:${ty}:hidden_door`)
      ) {
        return true;
      }
      if (
        t === 'secret_passage' &&
        !dungeon.discoveredSecrets.has(`${floorNum}:${tx}:${ty}:secret_passage`)
      ) {
        return true;
      }
      return false;
    };

    // Render full floor plus 2-tile seamless wrap border so map edges never drop into void
    const pad = 2;
    for (let gy = -pad; gy < height + pad; gy++) {
      for (let gx = -pad; gx < width + pad; gx++) {
        const wx = ((gx % width) + width) % width;
        const wy = ((gy % height) + height) % height;
        const tile = tiles[wy]?.[wx] ?? 'wall';
        const isPrimary = gx >= 0 && gx < width && gy >= 0 && gy < height;

        const worldX = gx * TILE_SIZE;
        const worldZ = gy * TILE_SIZE;

        const appearsAsWall =
          tile === 'wall' ||
          (tile === 'hidden_door' &&
            !dungeon.discoveredSecrets.has(`${floorNum}:${wx}:${wy}:hidden_door`)) ||
          (tile === 'secret_passage' &&
            !dungeon.discoveredSecrets.has(`${floorNum}:${wx}:${wy}:secret_passage`));

        if (appearsAsWall) {
          // Only instantiate wall blocks adjacent to at least one open tile (huge perf boost!)
          const hasOpenNeighbor =
            !isSolidTile(wx + 1, wy) ||
            !isSolidTile(wx - 1, wy) ||
            !isSolidTile(wx, wy + 1) ||
            !isSolidTile(wx, wy - 1);

          if (!hasOpenNeighbor) continue;

          const wall = new THREE.Mesh(wallBoxGeo, this.materials.wall);
          wall.position.set(worldX, WALL_HEIGHT / 2, worldZ);
          wall.castShadow = true;
          wall.receiveShadow = true;
          this.dungeonGroup.add(wall);

          const plinth = new THREE.Mesh(plinthGeo, this.materials.trim);
          plinth.position.set(worldX, 0.18, worldZ);
          this.dungeonGroup.add(plinth);

          const cornice = new THREE.Mesh(corniceGeo, this.materials.trim);
          cornice.position.set(worldX, WALL_HEIGHT - 0.14, worldZ);
          this.dungeonGroup.add(cornice);

          // Decorative wall sconce / neon conduit on deterministic tiles
          if (isPrimary && (wx + wy) % 3 === 0) {
            const addSconce = (ox: number, oz: number) => {
              const s = new THREE.Mesh(sconceGeo, this.materials.accentGlow);
              s.position.set(worldX + ox, 1.9, worldZ + oz);
              this.dungeonGroup.add(s);
              this.propAnims.push({ mesh: s, kind: 'sconce', baseY: 1.9, phase: wx * 0.7 + wy });
            };
            if (!isSolidTile(wx, wy - 1)) addSconce(0, -TILE_SIZE / 2 - 0.06);
            else if (!isSolidTile(wx, wy + 1)) addSconce(0, TILE_SIZE / 2 + 0.06);
            else if (!isSolidTile(wx - 1, wy)) addSconce(-TILE_SIZE / 2 - 0.06, 0);
            else if (!isSolidTile(wx + 1, wy)) addSconce(TILE_SIZE / 2 + 0.06, 0);
          }
          continue;
        }

        // Open walkable tile: Floor + Ceiling
        const fl = new THREE.Mesh(floorGeo, this.materials.floor);
        fl.rotation.x = -Math.PI / 2;
        fl.position.set(worldX, 0, worldZ);
        fl.receiveShadow = true;
        this.dungeonGroup.add(fl);

        const cl = new THREE.Mesh(ceilGeo, this.materials.ceiling);
        cl.rotation.x = Math.PI / 2;
        cl.position.set(worldX, WALL_HEIGHT, worldZ);
        this.dungeonGroup.add(cl);

        // Occasional overhead ceiling beam for architectural depth
        if ((wx + wy) % 2 === 0) {
          const beam = new THREE.Mesh(beamGeo, this.materials.trim);
          beam.position.set(worldX, WALL_HEIGHT - 0.13, worldZ);
          if (isSolidTile(wx, wy - 1) && isSolidTile(wx, wy + 1)) {
            beam.rotation.y = Math.PI / 2;
          }
          this.dungeonGroup.add(beam);
        }

        // Doors (normal, open, discovered hidden door)
        if (
          tile === 'door' ||
          tile === 'open_door' ||
          tile === 'hidden_door' ||
          tile === 'open_hidden_door'
        ) {
          const isHorizontalSpan = isSolidTile(wx - 1, wy) && isSolidTile(wx + 1, wy);
          const isOpen = tile === 'open_door' || tile === 'open_hidden_door';
          this.buildDoorMesh(worldX, worldZ, wx, wy, isHorizontalSpan, isOpen, isPrimary);
        }

        // Treasure chest / Data cache
        if (tile === 'treasure') {
          this.buildTreasureProp(worldX, worldZ, wx, wy, isPrimary);
        }

        // Stairs / Jacks / Exit portal
        if (
          tile === 'exit' ||
          tile === 'jack_entry' ||
          tile === 'stairs_up' ||
          tile === 'jack_deep' ||
          tile === 'stairs_down'
        ) {
          const goesUp = tile === 'exit' || tile === 'jack_entry' || tile === 'stairs_up';
          this.buildPortalProp(worldX, worldZ, wx, wy, goesUp, tile, isPrimary);
        }

        // Discovered traps
        if (tile.startsWith('trap_') && dungeon.disarmedTraps?.has(`${floorNum}:${wx}:${wy}`)) {
          const grate = new THREE.Mesh(new THREE.BoxGeometry(1.8, 0.06, 1.8), this.materials.trap);
          grate.position.set(worldX, 0.03, worldZ);
          this.dungeonGroup.add(grate);
        }
      }
    }

    this.builtFloorKey = this.computeFloorStateKey(dungeon);
  }

  private buildDoorMesh(
    worldX: number,
    worldZ: number,
    tileX: number,
    tileY: number,
    isHorizontalSpan: boolean,
    isOpen: boolean,
    interactive: boolean
  ): void {
    const group = new THREE.Group();
    group.position.set(worldX, 0, worldZ);
    if (!isHorizontalSpan) {
      group.rotation.y = Math.PI / 2;
    }

    // Thick stylized doorframe
    const jambGeo = new THREE.BoxGeometry(0.45, WALL_HEIGHT, 0.58);
    const leftJamb = new THREE.Mesh(jambGeo, this.materials.doorFrame);
    leftJamb.position.set(-TILE_SIZE / 2 + 0.22, WALL_HEIGHT / 2, 0);
    group.add(leftJamb);

    const rightJamb = new THREE.Mesh(jambGeo, this.materials.doorFrame);
    rightJamb.position.set(TILE_SIZE / 2 - 0.22, WALL_HEIGHT / 2, 0);
    group.add(rightJamb);

    const lintel = new THREE.Mesh(
      new THREE.BoxGeometry(TILE_SIZE, 0.55, 0.62),
      this.materials.doorFrame
    );
    lintel.position.set(0, WALL_HEIGHT - 0.275, 0);
    group.add(lintel);

    // Door leaf (pivot at center for smooth slide-up or swing)
    const leaf = new THREE.Mesh(
      new THREE.BoxGeometry(TILE_SIZE - 0.88, WALL_HEIGHT - 0.56, 0.26),
      this.materials.doorLeaf
    );
    const closedY = (WALL_HEIGHT - 0.56) / 2;
    leaf.position.set(0, closedY, 0);
    leaf.castShadow = true;
    leaf.receiveShadow = true;

    // Glowing lock emblem on both sides of door
    const glow = new THREE.Mesh(new THREE.OctahedronGeometry(0.22, 0), this.materials.doorGlow);
    glow.position.set(0, 0.15, 0);
    glow.scale.set(0.8, 1.3, 1.5);
    leaf.add(glow);

    if (interactive) {
      leaf.userData.interactable = {
        kind: 'door',
        x: tileX,
        y: tileY,
        label: isOpen ? 'Close Door' : 'Open Door',
      } satisfies Omit<DungeonRaycastHit, 'distance'>;
      this.interactableMeshes.push(leaf);
    }

    group.add(leaf);
    this.dungeonGroup.add(group);

    const entry: DoorAnimEntry = {
      leaf,
      glow,
      isOpen,
      openProgress: isOpen ? 1 : 0,
      basePos: new THREE.Vector3(0, closedY, 0),
      baseRotY: 0,
    };
    if (isOpen) {
      this.applyDoorTransform(entry);
    }
    this.doorAnims.set(`${tileX}:${tileY}`, entry);
  }

  private applyDoorTransform(entry: DoorAnimEntry): void {
    const p = entry.openProgress;
    if (this.theme === 'cyber') {
      // Sleek Vaporum/sci-fi vertical bulkhead retraction
      entry.leaf.position.y = entry.basePos.y + p * (WALL_HEIGHT - 0.72);
      entry.leaf.rotation.y = 0;
    } else {
      // Classic hinged dungeon door swing into alcove
      entry.leaf.position.y = entry.basePos.y;
      entry.leaf.position.x = -p * 1.15;
      entry.leaf.position.z = -p * 1.25;
      entry.leaf.rotation.y = p * (Math.PI * 0.46);
    }
    entry.glow.visible = p < 0.75;
  }

  private buildTreasureProp(
    worldX: number,
    worldZ: number,
    tileX: number,
    tileY: number,
    interactive: boolean
  ): void {
    const group = new THREE.Group();
    group.position.set(worldX, 0, worldZ);

    // Base chest / cache
    const base = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.62, 0.76), this.materials.treasure);
    base.position.y = 0.31;
    base.castShadow = true;
    group.add(base);

    const lid = new THREE.Mesh(
      new THREE.CylinderGeometry(0.38, 0.38, 1.16, 6, 1, false, 0, Math.PI),
      this.materials.treasure
    );
    lid.rotation.z = Math.PI / 2;
    lid.rotation.y = Math.PI / 2;
    lid.position.y = 0.62;
    group.add(lid);

    // Glowing clasp & floating golden beacon diamond
    const clasp = new THREE.Mesh(
      new THREE.BoxGeometry(0.22, 0.22, 0.82),
      this.materials.treasureGlow
    );
    clasp.position.y = 0.56;
    group.add(clasp);

    const beacon = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.18, 0),
      this.materials.treasureGlow
    );
    beacon.position.y = 1.28;
    group.add(beacon);

    if (interactive) {
      base.userData.interactable = {
        kind: 'treasure',
        x: tileX,
        y: tileY,
        label: this.theme === 'cyber' ? 'Access Data Cache' : 'Open Treasure Chest',
      };
      this.interactableMeshes.push(base);
    }

    this.dungeonGroup.add(group);
    this.propAnims.push({
      mesh: beacon,
      kind: 'treasure',
      baseY: 1.28,
      phase: tileX * 1.1 + tileY * 0.5,
    });
  }

  private buildPortalProp(
    worldX: number,
    worldZ: number,
    tileX: number,
    tileY: number,
    goesUp: boolean,
    tileType: string,
    interactive: boolean
  ): void {
    const group = new THREE.Group();
    group.position.set(worldX, 0, worldZ);

    const mat = goesUp ? this.materials.portalUp : this.materials.portalDown;

    // Carved stone/metallic dais pad
    const dais = new THREE.Mesh(
      new THREE.CylinderGeometry(1.15, 1.32, 0.18, 8),
      this.materials.trim
    );
    dais.position.y = 0.09;
    group.add(dais);

    // Glowing inner rune ring
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.85, 0.06, 8, 24), mat);
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.22;
    group.add(ring);

    // Floating directional chevron / obelisk crystal
    const crystal = new THREE.Mesh(new THREE.ConeGeometry(0.26, 0.65, 5), mat);
    crystal.position.y = goesUp ? 1.45 : 1.05;
    if (!goesUp) crystal.rotation.x = Math.PI;
    group.add(crystal);

    if (interactive) {
      dais.userData.interactable = {
        kind: 'stairs',
        x: tileX,
        y: tileY,
        label: tileType === 'exit' ? 'Return to Town' : goesUp ? 'Ascend Level' : 'Descend Deeper',
      };
      this.interactableMeshes.push(dais);
    }

    this.dungeonGroup.add(group);
    this.propAnims.push({
      mesh: crystal,
      kind: 'portal',
      baseY: crystal.position.y,
      phase: tileX + tileY,
    });
  }

  private computeFloorStateKey(dungeon: any): string {
    const floor = dungeon.currentFloor;
    const tiles = dungeon.currentFloorData?.tiles;
    if (!tiles) return '';
    // Fast structural hash including doors, treasure, secrets, disarmed traps
    let sig = `${this.theme}|f${floor}|s${dungeon.discoveredSecrets?.size || 0}|t${dungeon.disarmedTraps?.size || 0}|`;
    for (let y = 0; y < tiles.length; y++) {
      for (let x = 0; x < tiles[y].length; x++) {
        const t = tiles[y][x];
        if (t === 'door' || t === 'open_door' || t === 'treasure' || t === 'open_hidden_door') {
          sig += `${x},${y}:${t[0]};`;
        }
      }
    }
    return sig;
  }

  // ══════════════════════════════════════════════════════════════
  // Dungeon World Monsters & Live Combat Stage
  // ══════════════════════════════════════════════════════════════

  private syncWorldMonsters(dungeon: any): void {
    const floorData = dungeon.currentFloorData;
    if (!floorData || !floorData.encounters) return;

    const activeKeys = new Set<string>();
    const floor = dungeon.currentFloor;

    for (const enc of floorData.encounters) {
      if (enc.triggered || !enc.monster) continue;
      // Only spawn models within 6 tiles of the player for snappy performance
      const dx = Math.abs(enc.x - dungeon.playerX);
      const dy = Math.abs(enc.y - dungeon.playerY);
      if (dx > 6 && dx < floorData.width - 6) continue;
      if (dy > 6 && dy < floorData.height - 6) continue;

      const key = `${floor}:${enc.x}:${enc.y}:${enc.monster.id || enc.monsterId}`;
      activeKeys.add(key);

      if (!this.worldMonsters.has(key)) {
        const monsterId = enc.monster.id || enc.monsterId || 'monster_kobold_001';
        const handle = createMonsterModel(monsterId, this.theme);
        handle.group.position.set(enc.x * TILE_SIZE, 0, enc.y * TILE_SIZE);
        handle.group.userData.interactable = {
          kind: 'monster',
          x: enc.x,
          y: enc.y,
          label: enc.monster.name || 'Hostile',
        };
        this.worldMonsterGroup.add(handle.group);
        this.worldMonsters.set(key, handle);
      }
    }

    // Remove defeated / out-of-range monsters
    for (const [key, handle] of this.worldMonsters.entries()) {
      if (!activeKeys.has(key)) {
        this.worldMonsterGroup.remove(handle.group);
        disposeObject3D(handle.group);
        this.worldMonsters.delete(key);
      }
    }
  }

  /**
   * Configure live 3D combat stage directly in front of the camera inside the dungeon corridor
   */
  setCombatState(active: boolean, enemies: any[] = []): void {
    this.combatMode = active;
    this.combatStageGroup.visible = active && !this.backdropMode;
    this.worldMonsterGroup.visible = !active && !this.backdropMode;
    this.combatSpotLight.intensity = active ? 11.5 : 0;

    if (!active) {
      this.clearCombatStage();
      return;
    }

    const living = enemies.filter((e) => e && (e.currentHP === undefined || e.currentHP > 0));
    const key = living.map((e) => `${e.id || e.name}:${e.currentHP}`).join('|');
    if (key === this.combatEnemyKey && this.combatHandles.length > 0) return;

    // Only rebuild models if the enemy IDs/count changed; otherwise preserve animation state
    const idKey = living.map((e) => e.id || e.name).join('|');
    const prevIdKey = this.combatHandles.map((h) => h.monsterId).join('|');
    this.combatEnemyKey = key;

    if (idKey === prevIdKey && this.combatHandles.length === living.length && living.length > 0) {
      return;
    }

    this.clearCombatStage();
    if (living.length === 0) return;

    // Place enemies in a dramatic crescent cleanly framed above the floating combat dock
    const shown = living.slice(0, 3);
    const offsets =
      shown.length === 1 ? [0] : shown.length === 2 ? [-0.95, 0.95] : [0, -1.28, 1.28];

    shown.forEach((enemy, idx) => {
      const mId = enemy.id || 'monster_kobold_001';
      const handle = createMonsterModel(mId, this.theme);
      const lateral = offsets[idx] ?? 0;
      const depth = idx === 0 ? 3.2 : 3.6;
      handle.group.position.set(lateral, 0.28, -depth);
      // Slight inward angle toward player
      handle.group.rotation.y = -lateral * 0.22;
      this.combatStageGroup.add(handle.group);
      this.combatHandles.push(handle);
    });

    // Subtle targeting ring beneath the primary enemy
    const ringGeo = new THREE.RingGeometry(0.68, 0.82, 28);
    const ringMat = new THREE.MeshBasicMaterial({
      color: this.theme === 'cyber' ? 0x38e8d0 : 0xf5b942,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.78,
    });
    this.combatTargetRing = new THREE.Mesh(ringGeo, ringMat);
    this.combatTargetRing.rotation.x = -Math.PI / 2;
    this.combatTargetRing.position.set(offsets[0] ?? 0, 0.3, -3.2);
    this.combatStageGroup.add(this.combatTargetRing);
  }

  private clearCombatStage(): void {
    this.combatHandles.forEach((h) => {
      this.combatStageGroup.remove(h.group);
      disposeObject3D(h.group);
    });
    this.combatHandles = [];
    if (this.combatTargetRing) {
      this.combatStageGroup.remove(this.combatTargetRing);
      disposeObject3D(this.combatTargetRing);
      this.combatTargetRing = null;
    }
    this.combatEnemyKey = '';
  }

  triggerCombatEnemyAttack(index: number = 0): void {
    const h = this.combatHandles[index] || this.combatHandles[0];
    if (h) h.triggerAttack();
  }

  triggerCombatEnemyHit(index: number = 0): void {
    const h = this.combatHandles[index] || this.combatHandles[0];
    if (h) h.triggerHit();
    this.triggerCameraShake(0.14);
  }

  triggerCombatEnemyDeath(index: number = 0): void {
    const h = this.combatHandles[index] || this.combatHandles[0];
    if (h) h.triggerDeath();
    this.triggerCameraShake(0.2);
  }

  /**
   * Project the primary combat enemy's head position to 2D screen coordinates
   * for crisp floating damage popups!
   */
  getPrimaryEnemyScreenPosition(): { x: number; y: number } {
    const rect = this.renderer.domElement.getBoundingClientRect();
    const h = this.combatHandles[0];
    if (!h) {
      return { x: rect.left + rect.width * 0.5, y: rect.top + rect.height * 0.4 };
    }
    const worldPos = new THREE.Vector3(0, 1.85, 0);
    h.group.localToWorld(worldPos);
    worldPos.project(this.camera);
    return {
      x: rect.left + ((worldPos.x + 1) / 2) * rect.width,
      y: rect.top + ((-worldPos.y + 1) / 2) * rect.height,
    };
  }

  // ══════════════════════════════════════════════════════════════
  // 3D Raycast Interaction (Click Doors, Chests, Stairs in World!)
  // ══════════════════════════════════════════════════════════════

  raycastInteractable(clientX: number, clientY: number): DungeonRaycastHit | null {
    if (this.backdropMode || this.combatMode) return null;

    const rect = this.renderer.domElement.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return null;

    const ndc = new THREE.Vector2(
      ((clientX - rect.left) / rect.width) * 2 - 1,
      -((clientY - rect.top) / rect.height) * 2 + 1
    );

    this.raycaster.setFromCamera(ndc, this.camera);
    this.raycaster.far = TILE_SIZE * 2.2;

    const hits = this.raycaster.intersectObjects(this.interactableMeshes, true);
    for (const hit of hits) {
      let cur: THREE.Object3D | null = hit.object;
      while (cur) {
        if (cur.userData?.interactable) {
          const info = cur.userData.interactable;
          return {
            kind: info.kind,
            x: info.x,
            y: info.y,
            label: info.label,
            distance: hit.distance,
          };
        }
        cur = cur.parent;
      }
    }
    return null;
  }

  // ══════════════════════════════════════════════════════════════
  // Per-Frame Update & Render
  // ══════════════════════════════════════════════════════════════

  renderBackdrop(): void {
    this.setBackdropMode(true);
    const dt = this.tickClock();

    // Gentle living breathing & panning down the corridor
    const swayX = Math.sin(this.elapsedSeconds * 0.32) * 0.24;
    const bobY = Math.sin(this.elapsedSeconds * 0.65) * 0.06;
    const driftZ = Math.sin(this.elapsedSeconds * 0.2) * 0.6;
    this.camera.position.set(swayX, EYE_HEIGHT + bobY, -1.2 + driftZ);
    this.camera.lookAt(swayX * 0.25, EYE_HEIGHT - 0.08, -18);

    // Flickering lantern warmth
    const flicker =
      Math.sin(this.elapsedSeconds * 7.3) * 0.18 + Math.sin(this.elapsedSeconds * 13.1) * 0.1;
    this.lanternLight.position.set(swayX, EYE_HEIGHT + 0.35, -3.5 + driftZ);
    this.lanternLight.intensity = PALETTES[this.theme].lanternIntensity + flicker;

    // Animate hero relic crystal
    const crystal = this.backdropGroup.getObjectByName('hero-crystal');
    if (crystal) {
      crystal.rotation.y = this.elapsedSeconds * 0.7;
      crystal.position.y = 1.65 + Math.sin(this.elapsedSeconds * 1.6) * 0.14;
    }
    const halo = this.backdropGroup.getObjectByName('hero-halo');
    if (halo) {
      halo.rotation.x = Math.PI * 0.35 + Math.sin(this.elapsedSeconds * 0.8) * 0.2;
      halo.rotation.z = this.elapsedSeconds * 0.5;
    }

    this.updateAmbientMotes(dt, this.camera.position);
    this.renderer.render(this.scene, this.camera);
  }

  renderDungeon(dungeon: any): void {
    if (!dungeon || !dungeon.currentFloorData) {
      this.renderBackdrop();
      return;
    }

    this.setBackdropMode(false);
    const dt = this.tickClock();

    // Rebuild dungeon floor mesh if floor/doors/secrets/theme changed
    const stateKey = this.computeFloorStateKey(dungeon);
    if (stateKey !== this.builtFloorKey) {
      this.buildDungeonFloor(dungeon);
    }

    // Target world position & yaw from dungeon grid
    const desiredX = dungeon.playerX * TILE_SIZE;
    const desiredZ = dungeon.playerY * TILE_SIZE;
    const desiredYaw = this.directionToYaw(dungeon.playerDirection);

    const tileMoved = dungeon.playerX !== this.lastTileX || dungeon.playerY !== this.lastTileY;
    const wrapped =
      this.cameraInitialized &&
      (Math.abs(dungeon.playerX - this.lastTileX) > 2 ||
        Math.abs(dungeon.playerY - this.lastTileY) > 2);

    this.targetPos.set(desiredX, EYE_HEIGHT, desiredZ);
    this.targetYaw = desiredYaw;

    if (!this.cameraInitialized || wrapped || this.reduceMotion) {
      this.currentPos.copy(this.targetPos);
      this.currentYaw = this.targetYaw;
      this.cameraInitialized = true;
    } else {
      if (tileMoved) {
        this.stepBobTimer = 1.0;
      }
      const posAlpha = 1 - Math.exp(-15 * dt);
      const yawAlpha = 1 - Math.exp(-16 * dt);
      this.currentPos.lerp(this.targetPos, posAlpha);
      this.currentYaw = this.lerpAngle(this.currentYaw, this.targetYaw, yawAlpha);
    }

    this.lastTileX = dungeon.playerX;
    this.lastTileY = dungeon.playerY;

    // Step head-bob + wall bump decay + combat camera shake
    let bobY = 0;
    if (this.stepBobTimer > 0 && !this.reduceMotion) {
      this.stepBobTimer = Math.max(0, this.stepBobTimer - dt * 4.5);
      bobY = Math.sin(this.stepBobTimer * Math.PI) * 0.085;
    } else if (!this.reduceMotion) {
      // Subtle living idle breath
      bobY = Math.sin(this.elapsedSeconds * 1.5) * 0.015;
    }

    this.bumpOffset.multiplyScalar(Math.exp(-16 * dt));

    let shakeX = 0;
    let shakeY = 0;
    if (this.shakeIntensity > 0.002) {
      shakeX = (Math.random() - 0.5) * this.shakeIntensity;
      shakeY = (Math.random() - 0.5) * this.shakeIntensity;
      this.shakeIntensity *= Math.exp(-11 * dt);
    } else {
      this.shakeIntensity = 0;
    }

    this.camera.position.set(
      this.currentPos.x + this.bumpOffset.x + shakeX,
      EYE_HEIGHT + bobY + shakeY,
      this.currentPos.z + this.bumpOffset.z
    );
    this.camera.rotation.set(0, this.currentYaw, 0, 'YXZ');

    // Player lantern follows camera smoothly with cozy flicker
    const flicker =
      Math.sin(this.elapsedSeconds * 7.8) * 0.16 + Math.sin(this.elapsedSeconds * 14.3) * 0.09;
    this.lanternLight.position.set(this.currentPos.x, EYE_HEIGHT + 0.45, this.currentPos.z);
    this.lanternLight.intensity = PALETTES[this.theme].lanternIntensity + flicker;

    // Keep combat stage anchored directly in front of camera during combat
    if (this.combatMode) {
      this.combatStageGroup.position.set(this.currentPos.x, 0, this.currentPos.z);
      this.combatStageGroup.rotation.y = this.currentYaw;

      const spotOrigin = new THREE.Vector3(0, 3.1, -0.4);
      this.combatStageGroup.localToWorld(spotOrigin);
      this.combatSpotLight.position.copy(spotOrigin);

      const spotTarget = new THREE.Vector3(0, 1.1, -2.9);
      this.combatStageGroup.localToWorld(spotTarget);
      this.combatSpotLight.target.position.copy(spotTarget);

      this.combatHandles.forEach((h) => h.update(dt, this.elapsedSeconds));
      if (this.combatTargetRing) {
        const pulse = 1 + Math.sin(this.elapsedSeconds * 3.8) * 0.06;
        this.combatTargetRing.scale.set(pulse, pulse, 1);
      }
    } else {
      // Sync and animate world corridor monsters
      this.syncWorldMonsters(dungeon);
      this.worldMonsters.forEach((handle) => {
        // Face toward player smoothly
        const angleToPlayer = Math.atan2(
          this.currentPos.x - handle.group.position.x,
          this.currentPos.z - handle.group.position.z
        );
        handle.group.rotation.y = angleToPlayer;
        handle.update(dt, this.elapsedSeconds);
      });
    }

    // Animate doors & props
    this.doorAnims.forEach((entry) => {
      const target = entry.isOpen ? 1 : 0;
      if (Math.abs(entry.openProgress - target) > 0.005) {
        entry.openProgress += (target - entry.openProgress) * Math.min(1, dt * 8);
        this.applyDoorTransform(entry);
      }
    });

    for (const p of this.propAnims) {
      if (p.kind === 'treasure' || p.kind === 'portal') {
        p.mesh.rotation.y = this.elapsedSeconds * 1.4 + p.phase;
        p.mesh.position.y = p.baseY + Math.sin(this.elapsedSeconds * 2.2 + p.phase) * 0.1;
      }
    }

    this.updateAmbientMotes(dt, this.camera.position);
    this.renderer.render(this.scene, this.camera);
  }

  private updateAmbientMotes(dt: number, center: THREE.Vector3): void {
    if (!this.moteSystem) return;
    this.moteSystem.position.set(center.x, 0, center.z);
    const posAttr = this.moteSystem.geometry.getAttribute('position') as THREE.BufferAttribute;
    const arr = posAttr.array as Float32Array;
    for (let i = 0; i < this.moteVelocities.length; i++) {
      const idx = i * 3;
      arr[idx + 1] += this.moteVelocities[i] * dt;
      arr[idx] += Math.sin(this.elapsedSeconds * 0.6 + i) * 0.06 * dt;
      if (arr[idx + 1] > 3.25) {
        arr[idx + 1] = 0.12;
      }
    }
    posAttr.needsUpdate = true;
  }

  private tickClock(): number {
    const now = performance.now();
    const dt = Math.min((now - this.lastFrameMs) / 1000, 0.05);
    this.lastFrameMs = now;
    this.elapsedSeconds += dt;
    return dt;
  }

  private directionToYaw(dir: number): number {
    switch (dir) {
      case 0:
        return 0; // North (-Z)
      case 1:
        return -Math.PI / 2; // East (+X)
      case 2:
        return Math.PI; // South (+Z)
      case 3:
        return Math.PI / 2; // West (-X)
      default:
        return 0;
    }
  }

  private lerpAngle(a: number, b: number, t: number): number {
    let diff = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
    if (diff < -Math.PI) diff += Math.PI * 2;
    return a + diff * t;
  }

  private clearGroup(group: THREE.Group): void {
    while (group.children.length > 0) {
      const child = group.children[0];
      group.remove(child);
      // Do not dispose shared materials in this.materials, only unique geometries
      child.traverse((node) => {
        if ((node as THREE.Mesh).isMesh) {
          (node as THREE.Mesh).geometry?.dispose();
        }
      });
    }
  }

  dispose(): void {
    this.clearCombatStage();
    this.worldMonsters.forEach((h) => disposeObject3D(h.group));
    this.worldMonsters.clear();
    this.clearGroup(this.dungeonGroup);
    this.clearGroup(this.backdropGroup);
    this.textures.wall?.dispose();
    this.textures.floor?.dispose();
    this.textures.door?.dispose();
    Object.values(this.materials).forEach((m) => m.dispose());
    this.renderer.dispose();
  }
}
