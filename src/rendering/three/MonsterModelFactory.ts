import * as THREE from 'three';
import type { AnimatedMonsterHandle, VisualThemeMode } from './types.ts';
import { ModelAssetLoader } from './ModelAssetLoader.ts';

export interface MonsterCreateOptions {
  /** Optional deterministic animation phase offset in radians */
  phaseOffset?: number;
  /** Skip checking for an optional Blender `.glb` override */
  skipGLB?: boolean;
}

type MaterialRole =
  | 'primary'
  | 'secondary'
  | 'accent'
  | 'metal'
  | 'emissive'
  | 'emissiveSecondary'
  | 'dark';

interface MaterialStyle {
  color: number;
  roughness?: number;
  metalness?: number;
  emissive?: number;
  emissiveIntensity?: number;
  transparent?: boolean;
  opacity?: number;
  side?: THREE.Side;
}

type ThemePalette = Record<MaterialRole, MaterialStyle>;

interface DualThemePalette {
  classic: ThemePalette;
  cyber: ThemePalette;
}

interface TrackedMaterial {
  material: THREE.MeshStandardMaterial;
  role?: MaterialRole;
  baseEmissive: THREE.Color;
  baseEmissiveIntensity: number;
  baseOpacity: number;
  baseTransparent: boolean;
  isEmissiveRole: boolean;
}

interface TransformRest {
  position: THREE.Vector3;
  rotation: THREE.Euler;
}

interface BuiltMonsterSpec {
  modelRoot: THREE.Group;
  parts: AnimatedMonsterHandle['parts'];
  targetHeight: number;
  baseY: number;
  breathSpeed: number;
  breathAmp: number;
  auraSpeed: number;
  attackStyle: 'weapon' | 'doubleClaw' | 'pounce' | 'dragonBreath';
  tail?: THREE.Object3D;
}

interface MeshPlacement {
  pos?: [number, number, number];
  rot?: [number, number, number];
  scale?: [number, number, number];
  castShadow?: boolean;
  receiveShadow?: boolean;
}

const ATTACK_DURATION = 0.46;
const HIT_DURATION = 0.32;
const DEATH_DURATION = 0.85;
const HIT_FLASH_COLOR = new THREE.Color(0xffede6);

/**
 * Dispose geometries and materials of an Object3D subtree cleanly.
 * Respects geometries tagged with `__sharedGLBGeometry` so cached master GLB buffers remain intact.
 */
export function disposeObject3D(obj: THREE.Object3D): void {
  obj.userData.__disposed = true;

  obj.traverse((child) => {
    const candidate = child as THREE.Object3D & {
      geometry?: THREE.BufferGeometry;
      material?: THREE.Material | THREE.Material[];
    };

    if (candidate.geometry && !candidate.geometry.userData?.__sharedGLBGeometry) {
      candidate.geometry.dispose();
    }

    if (candidate.material) {
      const materials = Array.isArray(candidate.material)
        ? candidate.material
        : [candidate.material];
      for (const mat of materials) {
        if (mat) {
          mat.dispose();
        }
      }
    }
  });
}

/**
 * Manages themed low-poly materials for a single procedural monster instance,
 * and tracks base emissive/opacity properties for clean hit-flash and death transitions.
 */
class MaterialBook {
  private readonly palette: DualThemePalette;
  private readonly roleMaterials = new Map<MaterialRole, THREE.MeshStandardMaterial>();
  private readonly tracked: TrackedMaterial[] = [];
  private currentTheme: VisualThemeMode;

  constructor(palette: DualThemePalette, initialTheme: VisualThemeMode) {
    this.palette = palette;
    this.currentTheme = initialTheme;
  }

  get(role: MaterialRole): THREE.MeshStandardMaterial {
    const existing = this.roleMaterials.get(role);
    if (existing) {
      return existing;
    }

    const style = this.palette[this.currentTheme][role];
    const material = new THREE.MeshStandardMaterial({
      color: style.color,
      roughness: style.roughness ?? 0.78,
      metalness: style.metalness ?? 0.12,
      emissive: style.emissive ?? 0x000000,
      emissiveIntensity: style.emissiveIntensity ?? 0,
      flatShading: true,
      transparent: style.transparent ?? false,
      opacity: style.opacity ?? 1,
      side: style.side ?? THREE.FrontSide,
    });

    this.roleMaterials.set(role, material);
    this.tracked.push({
      material,
      role,
      baseEmissive: material.emissive.clone(),
      baseEmissiveIntensity: material.emissiveIntensity,
      baseOpacity: material.opacity,
      baseTransparent: material.transparent,
      isEmissiveRole: role === 'emissive' || role === 'emissiveSecondary',
    });

    return material;
  }

  applyTheme(theme: VisualThemeMode): void {
    this.currentTheme = theme;
    const activePalette = this.palette[theme];

    for (const entry of this.tracked) {
      if (!entry.role) continue;
      const style = activePalette[entry.role];
      entry.material.color.setHex(style.color);
      entry.material.roughness = style.roughness ?? 0.78;
      entry.material.metalness = style.metalness ?? 0.12;
      entry.material.emissive.setHex(style.emissive ?? 0x000000);
      entry.material.emissiveIntensity = style.emissiveIntensity ?? 0;
      entry.material.transparent = style.transparent ?? false;
      entry.material.opacity = style.opacity ?? 1;
      entry.material.side = style.side ?? THREE.FrontSide;
      entry.material.needsUpdate = true;

      entry.baseEmissive.copy(entry.material.emissive);
      entry.baseEmissiveIntensity = entry.material.emissiveIntensity;
      entry.baseOpacity = entry.material.opacity;
      entry.baseTransparent = entry.material.transparent;
    }
  }

  /**
   * Replace tracked materials with those extracted from a swapped-in GLB scene.
   */
  replaceWithGLBMaterials(root: THREE.Object3D): void {
    this.roleMaterials.clear();
    this.tracked.length = 0;

    const seen = new Set<THREE.MeshStandardMaterial>();
    root.traverse((child) => {
      const mesh = child as THREE.Mesh;
      if (!mesh.isMesh || !mesh.material) return;
      const mats = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      for (const mat of mats) {
        if (mat instanceof THREE.MeshStandardMaterial && !seen.has(mat)) {
          seen.add(mat);
          this.tracked.push({
            material: mat,
            baseEmissive: mat.emissive.clone(),
            baseEmissiveIntensity: mat.emissiveIntensity,
            baseOpacity: mat.opacity,
            baseTransparent: mat.transparent,
            isEmissiveRole: mat.emissiveIntensity > 0.25,
          });
        }
      }
    });
  }

  /**
   * Apply emissive pulse (idle), bright damage flash (hit), or fade-out (death).
   */
  applyVisualState(hitFlash: number, deathFade: number, pulseMultiplier: number): void {
    for (const entry of this.tracked) {
      const mat = entry.material;

      if (deathFade > 0) {
        const aliveFactor = Math.max(0, 1 - deathFade);
        mat.emissive.copy(entry.baseEmissive);
        mat.emissiveIntensity = entry.baseEmissiveIntensity * aliveFactor;
        mat.transparent = true;
        mat.opacity = entry.baseOpacity * aliveFactor;
      } else if (hitFlash > 0) {
        const flashAmount = Math.min(1, hitFlash);
        mat.emissive.copy(entry.baseEmissive).lerp(HIT_FLASH_COLOR, flashAmount * 0.85);
        mat.emissiveIntensity = entry.baseEmissiveIntensity + flashAmount * 2.1;
        mat.transparent = entry.baseTransparent;
        mat.opacity = entry.baseOpacity;
      } else {
        mat.emissive.copy(entry.baseEmissive);
        mat.emissiveIntensity = entry.isEmissiveRole
          ? entry.baseEmissiveIntensity * pulseMultiplier
          : entry.baseEmissiveIntensity;
        mat.transparent = entry.baseTransparent;
        mat.opacity = entry.baseOpacity;
      }
    }
  }
}

/**
 * Helper to create and attach a shadow-enabled stylized mesh cleanly.
 */
function addMesh(
  parent: THREE.Object3D,
  geometry: THREE.BufferGeometry,
  material: THREE.Material,
  placement: MeshPlacement = {}
): THREE.Mesh {
  const mesh = new THREE.Mesh(geometry, material);
  if (placement.pos) {
    mesh.position.set(placement.pos[0], placement.pos[1], placement.pos[2]);
  }
  if (placement.rot) {
    mesh.rotation.set(placement.rot[0], placement.rot[1], placement.rot[2]);
  }
  if (placement.scale) {
    mesh.scale.set(placement.scale[0], placement.scale[1], placement.scale[2]);
  }
  mesh.castShadow = placement.castShadow ?? true;
  mesh.receiveShadow = placement.receiveShadow ?? true;
  parent.add(mesh);
  return mesh;
}

/**
 * Build a crisp faceted triangular membrane panel for dragon wings.
 */
function createTriPanelGeometry(
  p0: [number, number, number],
  p1: [number, number, number],
  p2: [number, number, number]
): THREE.BufferGeometry {
  const geom = new THREE.BufferGeometry();
  const vertices = new Float32Array([...p0, ...p1, ...p2]);
  geom.setAttribute('position', new THREE.BufferAttribute(vertices, 3));
  geom.computeVertexNormals();
  return geom;
}

// ============================================================================
// Dual-Mode Tunic × Vaporum Palettes
// ============================================================================

const MONSTER_PALETTES: Record<string, DualThemePalette> = {
  monster_kobold_001: {
    classic: {
      primary: { color: 0xb85f3d, roughness: 0.82, metalness: 0.08 }, // terracotta hide
      secondary: { color: 0x3b6b4c, roughness: 0.86, metalness: 0.05 }, // Tunic moss cloak
      accent: { color: 0xe3cca0, roughness: 0.78, metalness: 0.1 }, // warm bone/parchment
      metal: { color: 0xa6895b, roughness: 0.45, metalness: 0.65 }, // tarnished bronze
      emissive: {
        color: 0xffc847,
        emissive: 0xffa61a,
        emissiveIntensity: 1.7,
        roughness: 0.25,
      },
      emissiveSecondary: {
        color: 0xff9f38,
        emissive: 0xff7b1a,
        emissiveIntensity: 1.2,
        roughness: 0.3,
      },
      dark: { color: 0x382822, roughness: 0.9, metalness: 0.05 },
    },
    cyber: {
      primary: { color: 0x2b394a, roughness: 0.46, metalness: 0.55 }, // brushed slate chassis
      secondary: { color: 0x1a4c5c, roughness: 0.52, metalness: 0.45 }, // Vaporum teal cowling
      accent: { color: 0x7793ad, roughness: 0.4, metalness: 0.7 }, // antenna alloy
      metal: { color: 0xa7bfd4, roughness: 0.32, metalness: 0.8 }, // titanium blade
      emissive: {
        color: 0x45f7ff,
        emissive: 0x00e5ff,
        emissiveIntensity: 2.0,
        roughness: 0.2,
      },
      emissiveSecondary: {
        color: 0x2ee8c8,
        emissive: 0x00cfa8,
        emissiveIntensity: 1.5,
        roughness: 0.25,
      },
      dark: { color: 0x151d26, roughness: 0.65, metalness: 0.35 },
    },
  },

  monster_giant_rat_001: {
    classic: {
      primary: { color: 0x614e44, roughness: 0.88, metalness: 0.04 }, // umber fur
      secondary: { color: 0x8f7163, roughness: 0.85, metalness: 0.05 }, // dusty belly/ears
      accent: { color: 0xd9caa9, roughness: 0.76, metalness: 0.08 }, // bone spines/teeth
      metal: { color: 0x52453e, roughness: 0.72, metalness: 0.2 }, // dark claws
      emissive: {
        color: 0xc8ff3d,
        emissive: 0x99e619,
        emissiveIntensity: 1.75,
        roughness: 0.25,
      },
      emissiveSecondary: {
        color: 0xffb338,
        emissive: 0xe68414,
        emissiveIntensity: 1.35,
        roughness: 0.3,
      },
      dark: { color: 0x2e2320, roughness: 0.9, metalness: 0.05 },
    },
    cyber: {
      primary: { color: 0x232c3d, roughness: 0.44, metalness: 0.6 }, // dark faceted swarm hull
      secondary: { color: 0x495b75, roughness: 0.4, metalness: 0.68 }, // cold steel plates
      accent: { color: 0x8ca3bf, roughness: 0.35, metalness: 0.75 }, // metallic dorsal spikes
      metal: { color: 0x6b7f99, roughness: 0.35, metalness: 0.78 },
      emissive: {
        color: 0xff4570,
        emissive: 0xff1f57,
        emissiveIntensity: 2.1,
        roughness: 0.2,
      },
      emissiveSecondary: {
        color: 0x4dff94,
        emissive: 0x1ce66d,
        emissiveIntensity: 1.7,
        roughness: 0.2,
      },
      dark: { color: 0x141924, roughness: 0.65, metalness: 0.4 },
    },
  },

  monster_skeleton_001: {
    classic: {
      primary: { color: 0xe6dac0, roughness: 0.78, metalness: 0.06 }, // aged parchment bone
      secondary: {
        color: 0x3b445c,
        roughness: 0.85,
        metalness: 0.08,
        transparent: true,
        opacity: 0.92,
        side: THREE.DoubleSide,
      }, // tattered shroud
      accent: { color: 0xc2b291, roughness: 0.8, metalness: 0.1 },
      metal: { color: 0x91744e, roughness: 0.48, metalness: 0.62 }, // rusted bronze hilt
      emissive: {
        color: 0x52f7cc,
        emissive: 0x1ee6b5,
        emissiveIntensity: 1.9,
        roughness: 0.2,
      },
      emissiveSecondary: {
        color: 0x7efce0,
        emissive: 0x35d9b6,
        emissiveIntensity: 1.4,
        roughness: 0.22,
        transparent: true,
        opacity: 0.86,
      },
      dark: { color: 0x1b1e26, roughness: 0.9, metalness: 0.05 },
    },
    cyber: {
      primary: { color: 0x9bd2e8, roughness: 0.34, metalness: 0.68 }, // holographic alloy frame
      secondary: {
        color: 0x1a283d,
        roughness: 0.45,
        metalness: 0.5,
        transparent: true,
        opacity: 0.84,
        side: THREE.DoubleSide,
      }, // holographic data shroud
      accent: { color: 0x6389a6, roughness: 0.38, metalness: 0.72 },
      metal: { color: 0xb6d3e6, roughness: 0.28, metalness: 0.85 },
      emissive: {
        color: 0x26f0ff,
        emissive: 0x00d9ff,
        emissiveIntensity: 2.2,
        roughness: 0.18,
      },
      emissiveSecondary: {
        color: 0x9278ff,
        emissive: 0x6c4dff,
        emissiveIntensity: 1.75,
        roughness: 0.2,
        transparent: true,
        opacity: 0.88,
      },
      dark: { color: 0x0e141f, roughness: 0.7, metalness: 0.35 },
    },
  },

  monster_orc_001: {
    classic: {
      primary: { color: 0x4f7545, roughness: 0.82, metalness: 0.06 }, // moss-olive skin
      secondary: { color: 0x5e3e2f, roughness: 0.85, metalness: 0.12 }, // russet leather
      accent: { color: 0xf0e4c7, roughness: 0.75, metalness: 0.08 }, // ivory tusks
      metal: { color: 0x767c85, roughness: 0.42, metalness: 0.72 }, // forged iron
      emissive: {
        color: 0xff8229,
        emissive: 0xff5a0d,
        emissiveIntensity: 1.75,
        roughness: 0.25,
      },
      emissiveSecondary: {
        color: 0xffbb47,
        emissive: 0xe68819,
        emissiveIntensity: 1.2,
        roughness: 0.3,
      },
      dark: { color: 0x2b2421, roughness: 0.88, metalness: 0.1 },
    },
    cyber: {
      primary: { color: 0x354557, roughness: 0.44, metalness: 0.62 }, // brushed gunmetal
      secondary: { color: 0x1e2733, roughness: 0.52, metalness: 0.52 }, // dark steel harness
      accent: { color: 0xde892c, roughness: 0.42, metalness: 0.58 }, // industrial hazard amber
      metal: { color: 0x9eb4c9, roughness: 0.32, metalness: 0.82 }, // chrome battleaxe
      emissive: {
        color: 0xff4557,
        emissive: 0xff243d,
        emissiveIntensity: 2.1,
        roughness: 0.2,
      },
      emissiveSecondary: {
        color: 0x29e8ff,
        emissive: 0x00cce6,
        emissiveIntensity: 1.5,
        roughness: 0.25,
      },
      dark: { color: 0x141a24, roughness: 0.68, metalness: 0.38 },
    },
  },

  monster_wolf_001: {
    classic: {
      primary: { color: 0x6b717a, roughness: 0.86, metalness: 0.05 }, // ash-slate pelt
      secondary: { color: 0xd4cab5, roughness: 0.84, metalness: 0.05 }, // parchment ruff
      accent: { color: 0xeae2d0, roughness: 0.78, metalness: 0.08 }, // fangs/claws
      metal: { color: 0x525760, roughness: 0.55, metalness: 0.45 },
      emissive: {
        color: 0xffc236,
        emissive: 0xff9b14,
        emissiveIntensity: 1.85,
        roughness: 0.22,
      },
      emissiveSecondary: {
        color: 0xffdf75,
        emissive: 0xe6a825,
        emissiveIntensity: 1.2,
        roughness: 0.28,
      },
      dark: { color: 0x2e3138, roughness: 0.9, metalness: 0.08 },
    },
    cyber: {
      primary: { color: 0x2a3b4f, roughness: 0.42, metalness: 0.66 }, // titanium-navy hound hull
      secondary: { color: 0x7692ad, roughness: 0.36, metalness: 0.74 }, // angular silver fins
      accent: { color: 0xaec8e0, roughness: 0.3, metalness: 0.82 }, // bladed fangs
      metal: { color: 0x566c85, roughness: 0.38, metalness: 0.72 },
      emissive: {
        color: 0x2ef2ff,
        emissive: 0x00d9ff,
        emissiveIntensity: 2.15,
        roughness: 0.18,
      },
      emissiveSecondary: {
        color: 0x22d9b8,
        emissive: 0x00b89c,
        emissiveIntensity: 1.6,
        roughness: 0.22,
      },
      dark: { color: 0x141b26, roughness: 0.65, metalness: 0.42 },
    },
  },

  monster_hobgoblin_001: {
    classic: {
      primary: { color: 0x9e3030, roughness: 0.62, metalness: 0.32 }, // crimson lacquered plate
      secondary: { color: 0x3d3638, roughness: 0.84, metalness: 0.15 }, // charcoal mail/cape
      accent: { color: 0xd4a248, roughness: 0.42, metalness: 0.68 }, // burnished gold crest/trim
      metal: { color: 0xb5c0cc, roughness: 0.36, metalness: 0.78 }, // longsword steel
      emissive: {
        color: 0xffd559,
        emissive: 0xf5a61d,
        emissiveIntensity: 1.75,
        roughness: 0.22,
      },
      emissiveSecondary: {
        color: 0xff6b38,
        emissive: 0xd93f16,
        emissiveIntensity: 1.35,
        roughness: 0.28,
      },
      dark: { color: 0x261f21, roughness: 0.86, metalness: 0.12 },
    },
    cyber: {
      primary: { color: 0x2c4763, roughness: 0.4, metalness: 0.68 }, // tactical cobalt-steel
      secondary: { color: 0x1b2430, roughness: 0.55, metalness: 0.48 }, // slate undersuit/cape
      accent: { color: 0x7694b3, roughness: 0.34, metalness: 0.76 }, // satin titanium crest
      metal: { color: 0xaec4db, roughness: 0.28, metalness: 0.85 },
      emissive: {
        color: 0x24f0dc,
        emissive: 0x00d9c4,
        emissiveIntensity: 2.1,
        roughness: 0.18,
      },
      emissiveSecondary: {
        color: 0xff5277,
        emissive: 0xe62955,
        emissiveIntensity: 1.7,
        roughness: 0.22,
      },
      dark: { color: 0x121821, roughness: 0.68, metalness: 0.4 },
    },
  },

  monster_ogre_001: {
    classic: {
      primary: { color: 0xa17654, roughness: 0.84, metalness: 0.06 }, // warm ochre-clay skin
      secondary: { color: 0x594132, roughness: 0.86, metalness: 0.1 }, // hide & wood club
      accent: { color: 0xe3d3b3, roughness: 0.76, metalness: 0.08 }, // horn/brow spikes
      metal: { color: 0x595d66, roughness: 0.48, metalness: 0.7 }, // forged iron studs/bands
      emissive: {
        color: 0xff6624,
        emissive: 0xf23d0c,
        emissiveIntensity: 1.85,
        roughness: 0.22,
      },
      emissiveSecondary: {
        color: 0xffb83d,
        emissive: 0xe68414,
        emissiveIntensity: 1.35,
        roughness: 0.28,
      },
      dark: { color: 0x302620, roughness: 0.9, metalness: 0.1 },
    },
    cyber: {
      primary: { color: 0x2b3647, roughness: 0.44, metalness: 0.65 }, // Recogniser monolith hull
      secondary: { color: 0x1d4252, roughness: 0.48, metalness: 0.56 }, // heavy industrial teal
      accent: { color: 0x6e859e, roughness: 0.36, metalness: 0.76 }, // hydraulic shoulders
      metal: { color: 0x99b0c7, roughness: 0.32, metalness: 0.82 }, // seismic hammer head
      emissive: {
        color: 0xff4f38,
        emissive: 0xff2914,
        emissiveIntensity: 2.2,
        roughness: 0.18,
      },
      emissiveSecondary: {
        color: 0xffb32e,
        emissive: 0xf28705,
        emissiveIntensity: 1.75,
        roughness: 0.22,
      },
      dark: { color: 0x131924, roughness: 0.68, metalness: 0.4 },
    },
  },

  monster_owlbear_001: {
    classic: {
      primary: { color: 0x6e4932, roughness: 0.88, metalness: 0.04 }, // chestnut bear fur
      secondary: { color: 0xdcc8a3, roughness: 0.84, metalness: 0.05 }, // warm cream feathers
      accent: { color: 0x9e7144, roughness: 0.82, metalness: 0.08 }, // ochre plumage tips
      metal: { color: 0x3d322c, roughness: 0.52, metalness: 0.38 }, // dark curved beak/claws
      emissive: {
        color: 0xffcf40,
        emissive: 0xffa614,
        emissiveIntensity: 1.9,
        roughness: 0.2,
      },
      emissiveSecondary: {
        color: 0xffe485,
        emissive: 0xd99b26,
        emissiveIntensity: 1.2,
        roughness: 0.28,
      },
      dark: { color: 0x2b2019, roughness: 0.9, metalness: 0.06 },
    },
    cyber: {
      primary: { color: 0x273a52, roughness: 0.44, metalness: 0.64 }, // Chimera slate-blue torso
      secondary: { color: 0x5c88a1, roughness: 0.38, metalness: 0.7 }, // layered feather-plates
      accent: { color: 0x8bb4cc, roughness: 0.34, metalness: 0.76 }, // crest plumes
      metal: { color: 0xaec2d6, roughness: 0.28, metalness: 0.86 }, // chrome talons/beak
      emissive: {
        color: 0x36f5ff,
        emissive: 0x00d9ff,
        emissiveIntensity: 2.15,
        roughness: 0.18,
      },
      emissiveSecondary: {
        color: 0xffa638,
        emissive: 0xf2790f,
        emissiveIntensity: 1.65,
        roughness: 0.22,
      },
      dark: { color: 0x131c29, roughness: 0.68, metalness: 0.4 },
    },
  },

  monster_orc_chief_001: {
    classic: {
      primary: { color: 0x3d6339, roughness: 0.8, metalness: 0.08 }, // war-jade skin
      secondary: { color: 0x94222c, roughness: 0.78, metalness: 0.12, side: THREE.DoubleSide }, // royal crimson cape
      accent: { color: 0xe6af3c, roughness: 0.36, metalness: 0.76 }, // gilded horned crown
      metal: { color: 0x454a57, roughness: 0.38, metalness: 0.78 }, // obsidian-iron warplate
      emissive: {
        color: 0xff522b,
        emissive: 0xf52a0a,
        emissiveIntensity: 2.1,
        roughness: 0.18,
      },
      emissiveSecondary: {
        color: 0xffc847,
        emissive: 0xf29f18,
        emissiveIntensity: 1.65,
        roughness: 0.22,
      },
      dark: { color: 0x222026, roughness: 0.85, metalness: 0.18 },
    },
    cyber: {
      primary: { color: 0x1e2836, roughness: 0.4, metalness: 0.7 }, // anodized titanium warframe
      secondary: {
        color: 0x701c3a,
        roughness: 0.45,
        metalness: 0.42,
        side: THREE.DoubleSide,
      }, // cyber-crimson holographic mantle
      accent: { color: 0x8ea9c4, roughness: 0.3, metalness: 0.84 }, // overlord chrome crown
      metal: { color: 0x546d87, roughness: 0.34, metalness: 0.8 }, // heavy pauldrons
      emissive: {
        color: 0xff365e,
        emissive: 0xff1447,
        emissiveIntensity: 2.3,
        roughness: 0.16,
      },
      emissiveSecondary: {
        color: 0x2ef5ff,
        emissive: 0x00d9ff,
        emissiveIntensity: 1.9,
        roughness: 0.18,
      },
      dark: { color: 0x10151f, roughness: 0.65, metalness: 0.45 },
    },
  },

  monster_young_dragon_001: {
    classic: {
      primary: { color: 0xa32b2d, roughness: 0.64, metalness: 0.22 }, // ember-crimson scales
      secondary: { color: 0xdca244, roughness: 0.52, metalness: 0.45 }, // burnished gold belly/horns
      accent: { color: 0x4a2228, roughness: 0.76, metalness: 0.12, side: THREE.DoubleSide }, // obsidian wing membrane
      metal: { color: 0x5c2d29, roughness: 0.56, metalness: 0.35 }, // wing spars & claws
      emissive: {
        color: 0xff7524,
        emissive: 0xff4800,
        emissiveIntensity: 2.3,
        roughness: 0.16,
      },
      emissiveSecondary: {
        color: 0xffd64f,
        emissive: 0xffa614,
        emissiveIntensity: 1.85,
        roughness: 0.2,
      },
      dark: { color: 0x261417, roughness: 0.85, metalness: 0.15 },
    },
    cyber: {
      primary: { color: 0x1e3047, roughness: 0.38, metalness: 0.72 }, // cobalt wyrm hull
      secondary: { color: 0x3e708a, roughness: 0.36, metalness: 0.75 }, // brushed steel-teal belly
      accent: {
        color: 0x16324a,
        roughness: 0.35,
        metalness: 0.55,
        transparent: true,
        opacity: 0.86,
        side: THREE.DoubleSide,
      }, // plasma wing membranes
      metal: { color: 0x7ea2bd, roughness: 0.3, metalness: 0.84 }, // wing spars & horns
      emissive: {
        color: 0x2ef7ff,
        emissive: 0x00e1ff,
        emissiveIntensity: 2.4,
        roughness: 0.15,
      },
      emissiveSecondary: {
        color: 0xff4578,
        emissive: 0xff1c5c,
        emissiveIntensity: 1.95,
        roughness: 0.18,
      },
      dark: { color: 0x0e1826, roughness: 0.65, metalness: 0.45 },
    },
  },

  default: {
    classic: {
      primary: { color: 0x8f7e6b, roughness: 0.82, metalness: 0.12 }, // weathered sandstone
      secondary: { color: 0x5c4f42, roughness: 0.84, metalness: 0.14 },
      accent: { color: 0xc4954b, roughness: 0.42, metalness: 0.68 }, // aged bronze rings
      metal: { color: 0x7d756c, roughness: 0.5, metalness: 0.55 },
      emissive: {
        color: 0xffb83d,
        emissive: 0xf28705,
        emissiveIntensity: 1.95,
        roughness: 0.2,
      },
      emissiveSecondary: {
        color: 0xffe07a,
        emissive: 0xd99b26,
        emissiveIntensity: 1.45,
        roughness: 0.25,
      },
      dark: { color: 0x2e2824, roughness: 0.88, metalness: 0.1 },
    },
    cyber: {
      primary: { color: 0x2c3b4d, roughness: 0.42, metalness: 0.66 }, // dark steel obelisk
      secondary: { color: 0x1b2633, roughness: 0.5, metalness: 0.55 },
      accent: { color: 0x7893b0, roughness: 0.34, metalness: 0.78 }, // titanium gyro rings
      metal: { color: 0x9bb5cf, roughness: 0.3, metalness: 0.82 },
      emissive: {
        color: 0x2ef0ff,
        emissive: 0x00d9ff,
        emissiveIntensity: 2.15,
        roughness: 0.18,
      },
      emissiveSecondary: {
        color: 0xff547c,
        emissive: 0xe62955,
        emissiveIntensity: 1.65,
        roughness: 0.22,
      },
      dark: { color: 0x121924, roughness: 0.68, metalness: 0.4 },
    },
  },
};

// ============================================================================
// Procedural Monster Builders (10 Monsters + Default Fallback)
// ============================================================================

/**
 * 1. Kobold / Scout Program (~1.42 units)
 * Agile hunched scout with pointed ears/antenna crest, cloak/chassis, glowing visor/eyes, short dagger.
 */
function buildKobold(mats: MaterialBook): BuiltMonsterSpec {
  const modelRoot = new THREE.Group();
  const body = new THREE.Group();
  modelRoot.add(body);

  const primary = mats.get('primary');
  const secondary = mats.get('secondary');
  const accent = mats.get('accent');
  const metal = mats.get('metal');
  const emissive = mats.get('emissive');
  const emissiveSec = mats.get('emissiveSecondary');
  const dark = mats.get('dark');

  // Agile crouched legs on y = 0
  for (const side of [-1, 1] as const) {
    addMesh(body, new THREE.CylinderGeometry(0.06, 0.08, 0.34, 5), primary, {
      pos: [side * 0.15, 0.18, 0.02],
      rot: [0.18, 0, side * 0.08],
    });
    addMesh(body, new THREE.BoxGeometry(0.12, 0.08, 0.22), dark, {
      pos: [side * 0.16, 0.04, 0.07],
    });
  }

  // Hunched torso & layered scout cloak/poncho
  addMesh(body, new THREE.CylinderGeometry(0.18, 0.22, 0.44, 6), primary, {
    pos: [0, 0.56, 0.03],
    rot: [0.16, 0, 0],
  });
  addMesh(body, new THREE.ConeGeometry(0.36, 0.42, 6), secondary, {
    pos: [0, 0.72, 0.01],
    rot: [0.14, Math.PI / 6, 0],
  });
  // Back cape flap
  addMesh(body, new THREE.BoxGeometry(0.36, 0.44, 0.06), secondary, {
    pos: [0, 0.52, -0.2],
    rot: [0.22, 0, 0],
  });
  // Belt + buckle
  addMesh(body, new THREE.CylinderGeometry(0.22, 0.23, 0.08, 6), dark, {
    pos: [0, 0.42, 0.03],
  });
  addMesh(body, new THREE.BoxGeometry(0.1, 0.09, 0.06), metal, {
    pos: [0, 0.42, 0.23],
  });

  // Counter-balance scout tail
  const tail = new THREE.Group();
  tail.position.set(0, 0.36, -0.18);
  body.add(tail);
  addMesh(tail, new THREE.ConeGeometry(0.07, 0.46, 5), primary, {
    pos: [0, -0.04, -0.2],
    rot: [-Math.PI * 0.58, 0, 0],
  });

  // Head with snout, pointed ears / antenna crests, glowing visor/eyes
  const head = new THREE.Group();
  head.position.set(0, 0.96, 0.1);
  body.add(head);

  addMesh(head, new THREE.DodecahedronGeometry(0.21, 0), primary, {
    pos: [0, 0.06, 0],
    scale: [1.0, 0.92, 1.15],
  });
  // Angular snout
  addMesh(head, new THREE.ConeGeometry(0.11, 0.24, 5), accent, {
    pos: [0, 0.01, 0.22],
    rot: [Math.PI / 2, 0, 0],
  });
  // Hood cowl ridge
  addMesh(head, new THREE.ConeGeometry(0.24, 0.22, 5), secondary, {
    pos: [0, 0.18, -0.04],
    rot: [-0.25, 0, 0],
  });
  // Swept-back pointed ears / recon antennae
  for (const side of [-1, 1] as const) {
    addMesh(head, new THREE.ConeGeometry(0.055, 0.36, 4), accent, {
      pos: [side * 0.18, 0.22, -0.04],
      rot: [-0.35, 0, -side * 0.55],
    });
    addMesh(head, new THREE.OctahedronGeometry(0.035, 0), emissiveSec, {
      pos: [side * 0.26, 0.36, -0.11],
      receiveShadow: false,
    });
  }

  // Glowing visor / eyes
  const eyes: THREE.Mesh[] = [];
  for (const side of [-1, 1] as const) {
    eyes.push(
      addMesh(head, new THREE.BoxGeometry(0.085, 0.048, 0.04), emissive, {
        pos: [side * 0.085, 0.08, 0.19],
        rot: [0, side * 0.22, -side * 0.12],
        castShadow: false,
        receiveShadow: false,
      })
    );
  }

  // Left balancing arm
  const leftArm = new THREE.Group();
  leftArm.position.set(-0.26, 0.78, 0.04);
  body.add(leftArm);
  addMesh(leftArm, new THREE.CylinderGeometry(0.055, 0.045, 0.34, 5), primary, {
    pos: [-0.04, -0.16, 0.05],
    rot: [-0.35, 0, 0.22],
  });
  addMesh(leftArm, new THREE.DodecahedronGeometry(0.06, 0), dark, {
    pos: [-0.08, -0.32, 0.12],
  });

  // Right arm + short dagger
  const rightArm = new THREE.Group();
  rightArm.position.set(0.26, 0.78, 0.06);
  body.add(rightArm);
  addMesh(rightArm, new THREE.CylinderGeometry(0.055, 0.048, 0.34, 5), primary, {
    pos: [0.04, -0.14, 0.08],
    rot: [-0.65, 0, -0.18],
  });

  const weapon = new THREE.Group();
  weapon.position.set(0.08, -0.26, 0.22);
  rightArm.add(weapon);
  // Dagger hilt & guard
  addMesh(weapon, new THREE.CylinderGeometry(0.025, 0.025, 0.14, 5), dark, {
    rot: [Math.PI / 2, 0, 0],
  });
  addMesh(weapon, new THREE.BoxGeometry(0.14, 0.03, 0.04), metal, {
    pos: [0, 0, 0.07],
  });
  // Faceted dagger blade + glowing core strip
  addMesh(weapon, new THREE.ConeGeometry(0.052, 0.38, 4), metal, {
    pos: [0, 0, 0.27],
    rot: [Math.PI / 2, Math.PI / 4, 0],
    scale: [0.55, 1, 1],
  });
  addMesh(weapon, new THREE.BoxGeometry(0.018, 0.024, 0.24), emissive, {
    pos: [0, 0.015, 0.22],
    castShadow: false,
    receiveShadow: false,
  });

  return {
    modelRoot,
    parts: { body, head, leftArm, rightArm, weapon, eyes },
    targetHeight: 1.42,
    baseY: 0,
    breathSpeed: 3.1,
    breathAmp: 0.035,
    auraSpeed: 1.2,
    attackStyle: 'weapon',
    tail,
  };
}

/**
 * 2. Giant Rat / Virus Cluster (~1.30 units)
 * Low crouching spiked beast / faceted swarm cluster with glowing nodes, twitching tail/spines.
 */
function buildGiantRat(mats: MaterialBook): BuiltMonsterSpec {
  const modelRoot = new THREE.Group();
  const body = new THREE.Group();
  modelRoot.add(body);

  const primary = mats.get('primary');
  const secondary = mats.get('secondary');
  const accent = mats.get('accent');
  const metal = mats.get('metal');
  const emissive = mats.get('emissive');
  const emissiveSec = mats.get('emissiveSecondary');
  const dark = mats.get('dark');

  // Crouching hind haunches on y = 0
  for (const side of [-1, 1] as const) {
    addMesh(body, new THREE.DodecahedronGeometry(0.16, 0), primary, {
      pos: [side * 0.24, 0.22, -0.24],
      scale: [0.85, 1.1, 1.25],
    });
    addMesh(body, new THREE.BoxGeometry(0.11, 0.08, 0.22), metal, {
      pos: [side * 0.25, 0.04, -0.18],
    });
  }

  // Faceted hunched swarm torso (two overlapping dodecahedra)
  addMesh(body, new THREE.DodecahedronGeometry(0.32, 0), primary, {
    pos: [0, 0.42, -0.12],
    scale: [1.05, 0.88, 1.38],
  });
  addMesh(body, new THREE.IcosahedronGeometry(0.24, 0), secondary, {
    pos: [0, 0.36, 0.22],
    scale: [0.95, 0.82, 1.05],
  });

  // Dorsal spine crest + glowing viral cluster nodes (gives clean ~1.25m silhouette)
  const spinePositions: Array<[number, number, number, number, number]> = [
    [0, 0.78, -0.16, 0.32, -0.22],
    [0, 0.86, 0.02, 0.38, -0.08],
    [0, 0.72, 0.2, 0.28, 0.14],
    [-0.17, 0.68, -0.05, 0.26, -0.12],
    [0.17, 0.68, -0.05, 0.26, -0.12],
  ];
  for (const [x, y, z, h, rotX] of spinePositions) {
    addMesh(body, new THREE.ConeGeometry(0.065, h, 4), accent, {
      pos: [x, y, z],
      rot: [rotX, 0, x * -1.4],
    });
  }

  // Glowing viral cluster nodes embedded in dorsal ridges
  const nodeOffsets: Array<[number, number, number, number]> = [
    [0, 0.74, -0.06, 0.085],
    [-0.22, 0.56, -0.18, 0.065],
    [0.22, 0.56, -0.18, 0.065],
    [-0.15, 0.58, 0.12, 0.058],
    [0.15, 0.58, 0.12, 0.058],
  ];
  for (let i = 0; i < nodeOffsets.length; i++) {
    const [x, y, z, r] = nodeOffsets[i];
    addMesh(body, new THREE.OctahedronGeometry(r, 0), i % 2 === 0 ? emissive : emissiveSec, {
      pos: [x, y, z],
      castShadow: false,
      receiveShadow: false,
    });
  }

  // Front clawed forelegs (leftArm / rightArm)
  const leftArm = new THREE.Group();
  leftArm.position.set(-0.22, 0.32, 0.26);
  body.add(leftArm);
  addMesh(leftArm, new THREE.CylinderGeometry(0.06, 0.05, 0.28, 5), primary, {
    pos: [-0.02, -0.14, 0.05],
    rot: [-0.25, 0, 0.1],
  });
  addMesh(leftArm, new THREE.ConeGeometry(0.05, 0.16, 4), metal, {
    pos: [-0.03, -0.28, 0.12],
    rot: [Math.PI / 2, 0, 0],
  });

  const rightArm = new THREE.Group();
  rightArm.position.set(0.22, 0.32, 0.26);
  body.add(rightArm);
  addMesh(rightArm, new THREE.CylinderGeometry(0.06, 0.05, 0.28, 5), primary, {
    pos: [0.02, -0.14, 0.05],
    rot: [-0.25, 0, -0.1],
  });
  addMesh(rightArm, new THREE.ConeGeometry(0.05, 0.16, 4), metal, {
    pos: [0.03, -0.28, 0.12],
    rot: [Math.PI / 2, 0, 0],
  });

  // Pointed rodent head + incisors + ears + glowing eyes
  const head = new THREE.Group();
  head.position.set(0, 0.44, 0.42);
  body.add(head);

  addMesh(head, new THREE.ConeGeometry(0.18, 0.42, 5), primary, {
    pos: [0, 0.02, 0.14],
    rot: [Math.PI / 2 + 0.12, 0, 0],
  });
  // Nose tip
  addMesh(head, new THREE.OctahedronGeometry(0.045, 0), dark, {
    pos: [0, -0.01, 0.35],
  });
  // Twin curved ears
  for (const side of [-1, 1] as const) {
    addMesh(head, new THREE.ConeGeometry(0.09, 0.18, 4), secondary, {
      pos: [side * 0.13, 0.16, -0.03],
      rot: [-0.25, side * 0.3, -side * 0.45],
      scale: [0.45, 1, 1],
    });
    // Jagged incisors
    addMesh(head, new THREE.ConeGeometry(0.022, 0.1, 4), accent, {
      pos: [side * 0.035, -0.08, 0.25],
      rot: [Math.PI, 0, 0],
    });
  }

  const eyes: THREE.Mesh[] = [];
  for (const side of [-1, 1] as const) {
    eyes.push(
      addMesh(head, new THREE.OctahedronGeometry(0.048, 0), emissive, {
        pos: [side * 0.1, 0.07, 0.13],
        castShadow: false,
        receiveShadow: false,
      })
    );
  }

  // Multi-segment twitching spiked whip tail
  const tail = new THREE.Group();
  tail.position.set(0, 0.34, -0.44);
  body.add(tail);
  addMesh(tail, new THREE.CylinderGeometry(0.045, 0.065, 0.34, 5), secondary, {
    pos: [0, 0.08, -0.14],
    rot: [1.1, 0, 0],
  });
  addMesh(tail, new THREE.ConeGeometry(0.045, 0.42, 5), accent, {
    pos: [0, 0.28, -0.34],
    rot: [-0.55, 0, 0],
  });

  // Orbiting mini viral spore shards above back
  const aura = new THREE.Group();
  aura.position.set(0, 1.06, -0.04);
  modelRoot.add(aura);
  for (let i = 0; i < 3; i++) {
    const angle = (i / 3) * Math.PI * 2;
    addMesh(aura, new THREE.OctahedronGeometry(0.055, 0), i === 0 ? emissive : emissiveSec, {
      pos: [Math.cos(angle) * 0.28, (i % 2) * 0.08, Math.sin(angle) * 0.28],
      castShadow: false,
      receiveShadow: false,
    });
  }

  return {
    modelRoot,
    parts: { body, head, leftArm, rightArm, aura, eyes },
    targetHeight: 1.28,
    baseY: 0,
    breathSpeed: 4.2,
    breathAmp: 0.028,
    auraSpeed: 2.2,
    attackStyle: 'pounce',
    tail,
  };
}

/**
 * 3. Skeleton / Archive Ghost (~1.70 units)
 * Floating spectral skull + ribcage torso + tattered/holographic shroud + glowing sword + orbiting shards.
 */
function buildSkeleton(mats: MaterialBook): BuiltMonsterSpec {
  const modelRoot = new THREE.Group();
  const body = new THREE.Group();
  modelRoot.add(body);

  const primary = mats.get('primary');
  const secondary = mats.get('secondary');
  const accent = mats.get('accent');
  const metal = mats.get('metal');
  const emissive = mats.get('emissive');
  const emissiveSec = mats.get('emissiveSecondary');
  const dark = mats.get('dark');

  // Faint floating ground sigil ring near y = 0.03
  addMesh(modelRoot, new THREE.TorusGeometry(0.36, 0.018, 4, 8), emissiveSec, {
    pos: [0, 0.03, 0],
    rot: [Math.PI / 2, 0, 0],
    castShadow: false,
    receiveShadow: false,
  });

  // Floating tattered/holographic shroud skirt
  addMesh(body, new THREE.ConeGeometry(0.34, 0.72, 6, 1, true), secondary, {
    pos: [0, 0.5, 0],
  });
  // Ragged lower shroud strips
  for (let i = 0; i < 5; i++) {
    const angle = (i / 5) * Math.PI * 2;
    addMesh(body, new THREE.BoxGeometry(0.11, 0.28, 0.03), secondary, {
      pos: [Math.cos(angle) * 0.26, 0.24 + (i % 2) * 0.05, Math.sin(angle) * 0.26],
      rot: [0.12, -angle + Math.PI / 2, 0],
    });
  }

  // Exposed spine + 3 stacked ribcage rings + inner glowing soul/data crystal
  addMesh(body, new THREE.CylinderGeometry(0.045, 0.035, 0.56, 5), primary, {
    pos: [0, 0.94, -0.04],
  });
  for (let r = 0; r < 3; r++) {
    const scale = 1 - r * 0.1;
    addMesh(body, new THREE.TorusGeometry(0.19 * scale, 0.028, 4, 8), primary, {
      pos: [0, 1.08 - r * 0.12, 0.01],
      rot: [Math.PI / 2 + 0.12, 0, 0],
      scale: [1.1, 0.78, 1],
    });
  }
  // Glowing inner soul/data core
  addMesh(body, new THREE.OctahedronGeometry(0.12, 0), emissive, {
    pos: [0, 0.96, 0.02],
    scale: [0.85, 1.35, 0.85],
    castShadow: false,
    receiveShadow: false,
  });

  // Asymmetric shoulder mantle & pauldrons
  addMesh(body, new THREE.BoxGeometry(0.56, 0.09, 0.2), primary, {
    pos: [0, 1.18, 0],
  });
  addMesh(body, new THREE.ConeGeometry(0.15, 0.18, 5), metal, {
    pos: [-0.3, 1.22, 0],
    rot: [0, 0, 0.55],
  });
  addMesh(body, new THREE.ConeGeometry(0.13, 0.16, 5), secondary, {
    pos: [0.3, 1.21, 0],
    rot: [0, 0, -0.45],
  });

  // Floating spectral skull
  const head = new THREE.Group();
  head.position.set(0, 1.44, 0.03);
  body.add(head);

  // Cranium
  addMesh(head, new THREE.DodecahedronGeometry(0.2, 0), primary, {
    pos: [0, 0.08, 0],
    scale: [0.95, 1.05, 1.0],
  });
  // Recessed dark face plate / eye cavities
  addMesh(head, new THREE.BoxGeometry(0.22, 0.11, 0.05), dark, {
    pos: [0, 0.07, 0.16],
  });
  // Floating detached angular jaw
  addMesh(head, new THREE.BoxGeometry(0.17, 0.075, 0.14), accent, {
    pos: [0, -0.09, 0.07],
  });

  const eyes: THREE.Mesh[] = [];
  for (const side of [-1, 1] as const) {
    eyes.push(
      addMesh(head, new THREE.OctahedronGeometry(0.044, 0), emissive, {
        pos: [side * 0.07, 0.075, 0.19],
        castShadow: false,
        receiveShadow: false,
      })
    );
  }

  // Left skeletal arm + fragmented buckler/data shard
  const leftArm = new THREE.Group();
  leftArm.position.set(-0.34, 1.15, 0);
  body.add(leftArm);
  addMesh(leftArm, new THREE.CylinderGeometry(0.032, 0.028, 0.44, 5), primary, {
    pos: [-0.04, -0.2, 0.06],
    rot: [-0.32, 0, 0.18],
  });
  addMesh(leftArm, new THREE.OctahedronGeometry(0.14, 0), emissiveSec, {
    pos: [-0.1, -0.34, 0.16],
    scale: [0.3, 1.2, 0.9],
    castShadow: false,
    receiveShadow: false,
  });

  // Right skeletal arm + glowing spectral sword
  const rightArm = new THREE.Group();
  rightArm.position.set(0.34, 1.15, 0.02);
  body.add(rightArm);
  addMesh(rightArm, new THREE.CylinderGeometry(0.032, 0.028, 0.44, 5), primary, {
    pos: [0.04, -0.18, 0.1],
    rot: [-0.65, 0, -0.14],
  });

  const weapon = new THREE.Group();
  weapon.position.set(0.07, -0.32, 0.25);
  rightArm.add(weapon);
  addMesh(weapon, new THREE.CylinderGeometry(0.025, 0.025, 0.18, 5), metal, {
    rot: [Math.PI / 2 - 0.35, 0, 0],
  });
  addMesh(weapon, new THREE.BoxGeometry(0.24, 0.04, 0.05), metal, {
    pos: [0, 0.04, 0.08],
  });
  // Glowing spectral blade
  addMesh(weapon, new THREE.BoxGeometry(0.055, 0.025, 0.68), emissive, {
    pos: [0, 0.16, 0.38],
    rot: [-0.35, 0, 0],
    castShadow: false,
    receiveShadow: false,
  });
  addMesh(weapon, new THREE.ConeGeometry(0.045, 0.16, 4), emissive, {
    pos: [0, 0.29, 0.72],
    rot: [Math.PI / 2 - 0.35, Math.PI / 4, 0],
    scale: [0.8, 1, 0.5],
    castShadow: false,
    receiveShadow: false,
  });

  // Orbiting bone / corrupted data shards
  const aura = new THREE.Group();
  aura.position.set(0, 1.0, 0);
  modelRoot.add(aura);
  for (let i = 0; i < 4; i++) {
    const angle = (i / 4) * Math.PI * 2;
    addMesh(aura, new THREE.OctahedronGeometry(0.06, 0), i % 2 === 0 ? primary : emissiveSec, {
      pos: [Math.cos(angle) * 0.56, Math.sin(angle * 2) * 0.16, Math.sin(angle) * 0.56],
      scale: [0.6, 1.6, 0.6],
      rot: [0.3, angle, 0.4],
      castShadow: false,
      receiveShadow: false,
    });
  }

  return {
    modelRoot,
    parts: { body, head, leftArm, rightArm, weapon, aura, eyes },
    targetHeight: 1.68,
    baseY: 0.07,
    breathSpeed: 2.1,
    breathAmp: 0.065,
    auraSpeed: 1.15,
    attackStyle: 'weapon',
  };
}

/**
 * 4. Orc / Enforcer Program (~1.78 units)
 * Broad muscular armored warrior with heavy pauldrons, tusked/visored head, oversized battleaxe.
 */
function buildOrc(mats: MaterialBook): BuiltMonsterSpec {
  const modelRoot = new THREE.Group();
  const body = new THREE.Group();
  modelRoot.add(body);

  const primary = mats.get('primary');
  const secondary = mats.get('secondary');
  const accent = mats.get('accent');
  const metal = mats.get('metal');
  const emissive = mats.get('emissive');
  const dark = mats.get('dark');

  // Heavy greaved legs on y = 0
  for (const side of [-1, 1] as const) {
    addMesh(body, new THREE.CylinderGeometry(0.11, 0.13, 0.52, 6), metal, {
      pos: [side * 0.21, 0.3, 0],
    });
    addMesh(body, new THREE.BoxGeometry(0.2, 0.12, 0.28), dark, {
      pos: [side * 0.21, 0.06, 0.05],
    });
  }

  // Broad muscular V-tapered torso
  addMesh(body, new THREE.CylinderGeometry(0.38, 0.26, 0.66, 6), primary, {
    pos: [0, 0.9, 0],
  });
  // Armored chestplate + cross harness
  addMesh(body, new THREE.BoxGeometry(0.56, 0.44, 0.36), secondary, {
    pos: [0, 0.94, 0.03],
  });
  addMesh(body, new THREE.BoxGeometry(0.52, 0.12, 0.38), dark, {
    pos: [0, 0.62, 0],
  });
  addMesh(body, new THREE.BoxGeometry(0.15, 0.14, 0.07), metal, {
    pos: [0, 0.62, 0.2],
  });

  // Oversized heavy spiked pauldrons
  for (const side of [-1, 1] as const) {
    addMesh(body, new THREE.DodecahedronGeometry(0.24, 0), metal, {
      pos: [side * 0.46, 1.2, 0],
      scale: [1.15, 0.9, 1.05],
    });
    addMesh(body, new THREE.ConeGeometry(0.055, 0.22, 4), accent, {
      pos: [side * 0.54, 1.4, 0],
      rot: [0, 0, -side * 0.45],
    });
  }

  // Tusked / visored head
  const head = new THREE.Group();
  head.position.set(0, 1.38, 0.06);
  body.add(head);

  addMesh(head, new THREE.BoxGeometry(0.32, 0.32, 0.32), primary, {
    pos: [0, 0.1, 0],
  });
  // Heavy brow & helm cap
  addMesh(head, new THREE.CylinderGeometry(0.18, 0.22, 0.16, 6), metal, {
    pos: [0, 0.25, -0.01],
  });
  addMesh(head, new THREE.BoxGeometry(0.36, 0.08, 0.1), dark, {
    pos: [0, 0.15, 0.15],
  });
  // Prominent upward-curving lower tusks / visor guards
  for (const side of [-1, 1] as const) {
    addMesh(head, new THREE.ConeGeometry(0.036, 0.16, 4), accent, {
      pos: [side * 0.1, 0.0, 0.18],
      rot: [0.35, 0, -side * 0.18],
    });
  }

  const eyes: THREE.Mesh[] = [];
  for (const side of [-1, 1] as const) {
    eyes.push(
      addMesh(head, new THREE.BoxGeometry(0.08, 0.045, 0.04), emissive, {
        pos: [side * 0.08, 0.11, 0.175],
        rot: [0, 0, -side * 0.15],
        castShadow: false,
        receiveShadow: false,
      })
    );
  }

  // Left arm with armored gauntlet
  const leftArm = new THREE.Group();
  leftArm.position.set(-0.48, 1.12, 0);
  body.add(leftArm);
  addMesh(leftArm, new THREE.CylinderGeometry(0.11, 0.095, 0.5, 6), primary, {
    pos: [-0.04, -0.24, 0.04],
    rot: [-0.2, 0, 0.12],
  });
  addMesh(leftArm, new THREE.BoxGeometry(0.18, 0.18, 0.18), metal, {
    pos: [-0.07, -0.48, 0.1],
  });

  // Right arm + oversized battleaxe
  const rightArm = new THREE.Group();
  rightArm.position.set(0.48, 1.12, 0.04);
  body.add(rightArm);
  addMesh(rightArm, new THREE.CylinderGeometry(0.11, 0.095, 0.5, 6), primary, {
    pos: [0.04, -0.22, 0.1],
    rot: [-0.55, 0, -0.1],
  });

  const weapon = new THREE.Group();
  weapon.position.set(0.08, -0.4, 0.25);
  rightArm.add(weapon);
  // Long battleaxe haft
  addMesh(weapon, new THREE.CylinderGeometry(0.036, 0.04, 1.15, 6), secondary, {
    pos: [0, 0.22, 0.12],
    rot: [0.42, 0, 0],
  });
  // Heavy faceted axe blade + glowing edge
  addMesh(weapon, new THREE.BoxGeometry(0.06, 0.42, 0.36), metal, {
    pos: [0, 0.62, 0.36],
    rot: [0.42, 0, 0],
  });
  addMesh(weapon, new THREE.BoxGeometry(0.03, 0.44, 0.06), emissive, {
    pos: [0, 0.68, 0.53],
    rot: [0.42, 0, 0],
    castShadow: false,
    receiveShadow: false,
  });
  // Back spike on axe
  addMesh(weapon, new THREE.ConeGeometry(0.055, 0.22, 4), metal, {
    pos: [0, 0.56, 0.1],
    rot: [-Math.PI / 2 + 0.42, 0, 0],
  });

  return {
    modelRoot,
    parts: { body, head, leftArm, rightArm, weapon, eyes },
    targetHeight: 1.78,
    baseY: 0,
    breathSpeed: 2.3,
    breathAmp: 0.035,
    auraSpeed: 1.0,
    attackStyle: 'weapon',
  };
}

/**
 * 5. Wolf / Hound Protocol (~1.32 units)
 * Sleek quadrupedal angular predator with pricked ears, snout, glowing eyes, tail.
 */
function buildWolf(mats: MaterialBook): BuiltMonsterSpec {
  const modelRoot = new THREE.Group();
  const body = new THREE.Group();
  modelRoot.add(body);

  const primary = mats.get('primary');
  const secondary = mats.get('secondary');
  const accent = mats.get('accent');
  const emissive = mats.get('emissive');
  const emissiveSec = mats.get('emissiveSecondary');
  const dark = mats.get('dark');

  // Hind legs on y = 0
  for (const side of [-1, 1] as const) {
    addMesh(body, new THREE.CylinderGeometry(0.08, 0.055, 0.56, 5), primary, {
      pos: [side * 0.2, 0.3, -0.38],
      rot: [0.18, 0, 0],
    });
    addMesh(body, new THREE.BoxGeometry(0.1, 0.08, 0.18), dark, {
      pos: [side * 0.2, 0.04, -0.32],
    });
  }

  // Sleek tapered quadrupedal torso + layered ruff/collar
  addMesh(body, new THREE.CylinderGeometry(0.24, 0.18, 0.88, 6), primary, {
    pos: [0, 0.64, -0.04],
    rot: [Math.PI / 2 - 0.08, 0, 0],
  });
  // Layered mane / ruff collar
  addMesh(body, new THREE.ConeGeometry(0.32, 0.4, 6), secondary, {
    pos: [0, 0.72, 0.24],
    rot: [Math.PI / 2 - 0.35, 0, 0],
  });
  // Subtle dorsal spine conduit
  addMesh(body, new THREE.BoxGeometry(0.04, 0.05, 0.66), emissiveSec, {
    pos: [0, 0.85, -0.06],
    castShadow: false,
    receiveShadow: false,
  });

  // Front forelegs (leftArm / rightArm) on y = 0
  const leftArm = new THREE.Group();
  leftArm.position.set(-0.2, 0.56, 0.3);
  body.add(leftArm);
  addMesh(leftArm, new THREE.CylinderGeometry(0.075, 0.055, 0.52, 5), primary, {
    pos: [0, -0.26, 0],
    rot: [-0.06, 0, 0],
  });
  addMesh(leftArm, new THREE.BoxGeometry(0.1, 0.08, 0.18), dark, {
    pos: [0, -0.52, 0.05],
  });

  const rightArm = new THREE.Group();
  rightArm.position.set(0.2, 0.56, 0.3);
  body.add(rightArm);
  addMesh(rightArm, new THREE.CylinderGeometry(0.075, 0.055, 0.52, 5), primary, {
    pos: [0, -0.26, 0],
    rot: [-0.06, 0, 0],
  });
  addMesh(rightArm, new THREE.BoxGeometry(0.1, 0.08, 0.18), dark, {
    pos: [0, -0.52, 0.05],
  });

  // Angular lupine head with elongated snout, fangs, pricked ears & glowing eyes
  const head = new THREE.Group();
  head.position.set(0, 0.92, 0.44);
  body.add(head);

  addMesh(head, new THREE.DodecahedronGeometry(0.2, 0), primary, {
    pos: [0, 0.04, 0.02],
    scale: [0.92, 0.88, 1.15],
  });
  // Upper snout
  addMesh(head, new THREE.ConeGeometry(0.12, 0.34, 5), secondary, {
    pos: [0, 0.0, 0.25],
    rot: [Math.PI / 2, 0, 0],
  });
  // Nose tip
  addMesh(head, new THREE.OctahedronGeometry(0.04, 0), dark, {
    pos: [0, 0.01, 0.42],
  });
  // Lower jaw + fangs
  addMesh(head, new THREE.BoxGeometry(0.12, 0.05, 0.22), dark, {
    pos: [0, -0.09, 0.2],
    rot: [0.2, 0, 0],
  });
  for (const side of [-1, 1] as const) {
    addMesh(head, new THREE.ConeGeometry(0.02, 0.075, 4), accent, {
      pos: [side * 0.048, -0.06, 0.29],
      rot: [Math.PI, 0, 0],
    });
    // Tall pricked triangular ears
    addMesh(head, new THREE.ConeGeometry(0.07, 0.26, 4), primary, {
      pos: [side * 0.12, 0.26, -0.02],
      rot: [0.1, 0, -side * 0.2],
    });
  }

  const eyes: THREE.Mesh[] = [];
  for (const side of [-1, 1] as const) {
    eyes.push(
      addMesh(head, new THREE.BoxGeometry(0.07, 0.04, 0.04), emissive, {
        pos: [side * 0.09, 0.08, 0.18],
        rot: [0, side * 0.35, -side * 0.2],
        castShadow: false,
        receiveShadow: false,
      })
    );
  }

  // Sweeping angular wolf tail
  const tail = new THREE.Group();
  tail.position.set(0, 0.68, -0.48);
  body.add(tail);
  addMesh(tail, new THREE.ConeGeometry(0.095, 0.56, 5), secondary, {
    pos: [0, 0.12, -0.24],
    rot: [-Math.PI * 0.62, 0, 0],
  });

  return {
    modelRoot,
    parts: { body, head, leftArm, rightArm, eyes },
    targetHeight: 1.32,
    baseY: 0,
    breathSpeed: 3.4,
    breathAmp: 0.026,
    auraSpeed: 1.0,
    attackStyle: 'pounce',
    tail,
  };
}

/**
 * 6. Hobgoblin / Tactical Sentinel (~1.88 units)
 * Tall disciplined soldier with crested helm, kite/energy shield, longsword, cape.
 */
function buildHobgoblin(mats: MaterialBook): BuiltMonsterSpec {
  const modelRoot = new THREE.Group();
  const body = new THREE.Group();
  modelRoot.add(body);

  const primary = mats.get('primary');
  const secondary = mats.get('secondary');
  const accent = mats.get('accent');
  const metal = mats.get('metal');
  const emissive = mats.get('emissive');
  const emissiveSec = mats.get('emissiveSecondary');
  const dark = mats.get('dark');

  // Disciplined armored legs on y = 0
  for (const side of [-1, 1] as const) {
    addMesh(body, new THREE.CylinderGeometry(0.085, 0.095, 0.62, 6), primary, {
      pos: [side * 0.17, 0.34, 0],
    });
    addMesh(body, new THREE.BoxGeometry(0.15, 0.1, 0.24), dark, {
      pos: [side * 0.17, 0.05, 0.05],
    });
  }

  // Lamellar cuirass torso + tassets + flowing cape
  addMesh(body, new THREE.CylinderGeometry(0.28, 0.21, 0.68, 6), primary, {
    pos: [0, 0.98, 0],
  });
  // Central chest insignia
  addMesh(body, new THREE.OctahedronGeometry(0.09, 0), accent, {
    pos: [0, 1.08, 0.24],
    scale: [0.85, 1.3, 0.4],
  });
  // Tasset skirt plates
  for (const side of [-1, 1] as const) {
    addMesh(body, new THREE.BoxGeometry(0.18, 0.26, 0.24), primary, {
      pos: [side * 0.17, 0.62, 0.02],
      rot: [0, 0, side * 0.12],
    });
    // Sleek shoulder guards
    addMesh(body, new THREE.BoxGeometry(0.2, 0.12, 0.26), accent, {
      pos: [side * 0.34, 1.28, 0],
      rot: [0, 0, -side * 0.28],
    });
  }
  // Flowing angular cape
  addMesh(body, new THREE.BoxGeometry(0.5, 0.95, 0.05), secondary, {
    pos: [0, 0.84, -0.24],
    rot: [0.14, 0, 0],
  });

  // Tall crested war-helm head
  const head = new THREE.Group();
  head.position.set(0, 1.44, 0.02);
  body.add(head);

  addMesh(head, new THREE.CylinderGeometry(0.15, 0.17, 0.28, 6), primary, {
    pos: [0, 0.1, 0],
  });
  // Dark visor slit
  addMesh(head, new THREE.BoxGeometry(0.24, 0.075, 0.06), dark, {
    pos: [0, 0.1, 0.14],
  });
  // Iconic tall swept helm crest (reaches ~1.88m)
  addMesh(head, new THREE.BoxGeometry(0.055, 0.24, 0.36), accent, {
    pos: [0, 0.32, -0.02],
    rot: [-0.15, 0, 0],
  });
  addMesh(head, new THREE.BoxGeometry(0.03, 0.08, 0.28), emissiveSec, {
    pos: [0, 0.42, -0.03],
    rot: [-0.15, 0, 0],
    castShadow: false,
    receiveShadow: false,
  });

  const eyes: THREE.Mesh[] = [];
  for (const side of [-1, 1] as const) {
    eyes.push(
      addMesh(head, new THREE.BoxGeometry(0.068, 0.032, 0.04), emissive, {
        pos: [side * 0.062, 0.1, 0.165],
        castShadow: false,
        receiveShadow: false,
      })
    );
  }

  // Left arm + geometric kite / energy shield
  const leftArm = new THREE.Group();
  leftArm.position.set(-0.36, 1.24, 0.04);
  body.add(leftArm);
  addMesh(leftArm, new THREE.CylinderGeometry(0.07, 0.06, 0.44, 6), secondary, {
    pos: [-0.04, -0.18, 0.1],
    rot: [-0.6, 0, 0.15],
  });
  // Kite shield body + glowing emblem
  const shield = new THREE.Group();
  shield.position.set(-0.14, -0.24, 0.28);
  shield.rotation.set(0, 0.35, 0);
  leftArm.add(shield);
  addMesh(shield, new THREE.BoxGeometry(0.42, 0.56, 0.06), primary, {
    pos: [0, 0.06, 0],
  });
  addMesh(shield, new THREE.ConeGeometry(0.24, 0.32, 4), primary, {
    pos: [0, -0.34, 0],
    rot: [Math.PI, Math.PI / 4, 0],
    scale: [1.22, 1, 0.22],
  });
  addMesh(shield, new THREE.OctahedronGeometry(0.11, 0), emissive, {
    pos: [0, 0.02, 0.045],
    scale: [0.8, 1.35, 0.35],
    castShadow: false,
    receiveShadow: false,
  });

  // Right arm + crisp longsword
  const rightArm = new THREE.Group();
  rightArm.position.set(0.36, 1.24, 0.04);
  body.add(rightArm);
  addMesh(rightArm, new THREE.CylinderGeometry(0.07, 0.06, 0.44, 6), secondary, {
    pos: [0.04, -0.18, 0.1],
    rot: [-0.65, 0, -0.12],
  });

  const weapon = new THREE.Group();
  weapon.position.set(0.08, -0.34, 0.26);
  rightArm.add(weapon);
  addMesh(weapon, new THREE.CylinderGeometry(0.026, 0.026, 0.2, 5), dark, {
    rot: [Math.PI / 2 - 0.5, 0, 0],
  });
  addMesh(weapon, new THREE.BoxGeometry(0.26, 0.045, 0.055), accent, {
    pos: [0, 0.06, 0.08],
  });
  addMesh(weapon, new THREE.BoxGeometry(0.065, 0.026, 0.78), metal, {
    pos: [0, 0.26, 0.4],
    rot: [-0.5, 0, 0],
  });
  addMesh(weapon, new THREE.BoxGeometry(0.022, 0.032, 0.68), emissive, {
    pos: [0, 0.26, 0.4],
    rot: [-0.5, 0, 0],
    castShadow: false,
    receiveShadow: false,
  });

  return {
    modelRoot,
    parts: { body, head, leftArm, rightArm, weapon, eyes },
    targetHeight: 1.88,
    baseY: 0,
    breathSpeed: 2.2,
    breathAmp: 0.028,
    auraSpeed: 1.0,
    attackStyle: 'weapon',
  };
}

/**
 * 7. Ogre / Recogniser-Class Enforcer (~2.05 units)
 * Towering hulking brute with massive shoulders, horned/monolith brow, huge studded greatclub/hammer.
 */
function buildOgre(mats: MaterialBook): BuiltMonsterSpec {
  const modelRoot = new THREE.Group();
  const body = new THREE.Group();
  modelRoot.add(body);

  const primary = mats.get('primary');
  const secondary = mats.get('secondary');
  const accent = mats.get('accent');
  const metal = mats.get('metal');
  const emissive = mats.get('emissive');
  const emissiveSec = mats.get('emissiveSecondary');
  const dark = mats.get('dark');

  // Thick pillar legs planted wide on y = 0
  for (const side of [-1, 1] as const) {
    addMesh(body, new THREE.CylinderGeometry(0.16, 0.19, 0.62, 6), primary, {
      pos: [side * 0.28, 0.34, 0],
    });
    addMesh(body, new THREE.BoxGeometry(0.26, 0.14, 0.36), dark, {
      pos: [side * 0.28, 0.07, 0.06],
    });
    // Knee plates
    addMesh(body, new THREE.BoxGeometry(0.2, 0.18, 0.12), metal, {
      pos: [side * 0.28, 0.4, 0.16],
    });
  }

  // Huge barrel-chested hulking body
  addMesh(body, new THREE.DodecahedronGeometry(0.54, 0), primary, {
    pos: [0, 1.08, -0.02],
    scale: [1.12, 1.15, 0.92],
  });
  // Bolted belly guard & loin plate
  addMesh(body, new THREE.CylinderGeometry(0.46, 0.44, 0.3, 6), secondary, {
    pos: [0, 0.72, 0.04],
  });
  addMesh(body, new THREE.BoxGeometry(0.32, 0.34, 0.12), metal, {
    pos: [0, 0.76, 0.42],
  });
  addMesh(body, new THREE.OctahedronGeometry(0.08, 0), emissiveSec, {
    pos: [0, 0.78, 0.5],
    scale: [1, 1, 0.45],
    castShadow: false,
    receiveShadow: false,
  });

  // Towering monolithic shoulder blocks
  for (const side of [-1, 1] as const) {
    addMesh(body, new THREE.BoxGeometry(0.42, 0.44, 0.46), metal, {
      pos: [side * 0.6, 1.48, -0.02],
      rot: [0, 0, -side * 0.18],
    });
    addMesh(body, new THREE.ConeGeometry(0.075, 0.26, 4), accent, {
      pos: [side * 0.68, 1.76, 0],
      rot: [0, 0, -side * 0.25],
    });
  }

  // Squat imposing monolith head tucked between shoulders + horns
  const head = new THREE.Group();
  head.position.set(0, 1.66, 0.12);
  body.add(head);

  addMesh(head, new THREE.BoxGeometry(0.4, 0.36, 0.38), primary, {
    pos: [0, 0.12, 0],
  });
  // Heavy monolithic brow ridge
  addMesh(head, new THREE.BoxGeometry(0.46, 0.12, 0.18), metal, {
    pos: [0, 0.24, 0.14],
  });
  // Twin horns / stabilizer pylons reaching ~2.04m
  for (const side of [-1, 1] as const) {
    addMesh(head, new THREE.ConeGeometry(0.065, 0.28, 5), accent, {
      pos: [side * 0.2, 0.32, 0.04],
      rot: [0.18, 0, -side * 0.35],
    });
  }

  const eyes: THREE.Mesh[] = [];
  for (const side of [-1, 1] as const) {
    eyes.push(
      addMesh(head, new THREE.BoxGeometry(0.11, 0.055, 0.05), emissive, {
        pos: [side * 0.1, 0.16, 0.2],
        castShadow: false,
        receiveShadow: false,
      })
    );
  }

  // Left giant arm & gauntlet
  const leftArm = new THREE.Group();
  leftArm.position.set(-0.68, 1.36, 0.02);
  body.add(leftArm);
  addMesh(leftArm, new THREE.CylinderGeometry(0.15, 0.13, 0.66, 6), primary, {
    pos: [-0.04, -0.32, 0.05],
    rot: [-0.15, 0, 0.12],
  });
  addMesh(leftArm, new THREE.BoxGeometry(0.26, 0.24, 0.24), metal, {
    pos: [-0.08, -0.66, 0.12],
  });

  // Right giant arm + huge studded greatclub / seismic hammer
  const rightArm = new THREE.Group();
  rightArm.position.set(0.68, 1.36, 0.06);
  body.add(rightArm);
  addMesh(rightArm, new THREE.CylinderGeometry(0.15, 0.13, 0.64, 6), primary, {
    pos: [0.04, -0.28, 0.14],
    rot: [-0.55, 0, -0.1],
  });

  const weapon = new THREE.Group();
  weapon.position.set(0.08, -0.5, 0.32);
  rightArm.add(weapon);
  // Massive greatclub shaft
  addMesh(weapon, new THREE.CylinderGeometry(0.055, 0.045, 0.72, 6), secondary, {
    pos: [0, 0.16, 0.08],
    rot: [0.35, 0, 0],
  });
  // Huge faceted club / hammer head
  addMesh(weapon, new THREE.CylinderGeometry(0.22, 0.14, 0.68, 6), secondary, {
    pos: [0, 0.7, 0.28],
    rot: [0.35, 0, 0],
  });
  // Heavy iron bands + glowing impact studs
  addMesh(weapon, new THREE.CylinderGeometry(0.24, 0.23, 0.14, 6), metal, {
    pos: [0, 0.84, 0.33],
    rot: [0.35, 0, 0],
  });
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    addMesh(weapon, new THREE.OctahedronGeometry(0.055, 0), i % 2 === 0 ? metal : emissiveSec, {
      pos: [Math.cos(a) * 0.23, 0.84 + Math.sin(a) * 0.04, 0.33 + Math.sin(a) * 0.22],
      castShadow: false,
      receiveShadow: false,
    });
  }

  return {
    modelRoot,
    parts: { body, head, leftArm, rightArm, weapon, eyes },
    targetHeight: 2.05,
    baseY: 0,
    breathSpeed: 1.75,
    breathAmp: 0.032,
    auraSpeed: 0.8,
    attackStyle: 'weapon',
  };
}

/**
 * 8. Owlbear / Chimera Construct (~1.86 units)
 * Wide powerful feathered/plated torso, horned owl head with sharp beak, big slashing claws.
 */
function buildOwlbear(mats: MaterialBook): BuiltMonsterSpec {
  const modelRoot = new THREE.Group();
  const body = new THREE.Group();
  modelRoot.add(body);

  const primary = mats.get('primary');
  const secondary = mats.get('secondary');
  const accent = mats.get('accent');
  const metal = mats.get('metal');
  const emissive = mats.get('emissive');
  const emissiveSec = mats.get('emissiveSecondary');
  const dark = mats.get('dark');

  // Sturdy ursine hind legs on y = 0
  for (const side of [-1, 1] as const) {
    addMesh(body, new THREE.CylinderGeometry(0.14, 0.16, 0.54, 6), primary, {
      pos: [side * 0.28, 0.3, -0.06],
      rot: [0.1, 0, side * 0.06],
    });
    addMesh(body, new THREE.BoxGeometry(0.22, 0.12, 0.3), dark, {
      pos: [side * 0.28, 0.06, 0.04],
    });
  }

  // Wide barrel torso + layered feathered/plated mantle
  addMesh(body, new THREE.DodecahedronGeometry(0.48, 0), primary, {
    pos: [0, 0.94, 0],
    scale: [1.18, 1.08, 1.02],
  });
  // Feathered chest bib
  addMesh(body, new THREE.ConeGeometry(0.44, 0.56, 6), secondary, {
    pos: [0, 1.02, 0.14],
    rot: [Math.PI + 0.18, 0, 0],
  });
  // Layered shoulder plumage / cyber feather-plates
  for (const side of [-1, 1] as const) {
    for (let layer = 0; layer < 2; layer++) {
      addMesh(body, new THREE.ConeGeometry(0.22, 0.34, 5), layer === 0 ? secondary : accent, {
        pos: [side * (0.42 + layer * 0.08), 1.24 - layer * 0.12, 0.02],
        rot: [0, 0, -side * (0.95 + layer * 0.2)],
        scale: [0.7, 1, 1.2],
      });
    }
  }
  // Subtle chest vent/emblem
  addMesh(body, new THREE.OctahedronGeometry(0.08, 0), emissiveSec, {
    pos: [0, 1.02, 0.44],
    scale: [1.1, 0.85, 0.4],
    castShadow: false,
    receiveShadow: false,
  });

  // Iconic horned owl head with razor beak & wide glowing owl eyes
  const head = new THREE.Group();
  head.position.set(0, 1.48, 0.14);
  body.add(head);

  addMesh(head, new THREE.DodecahedronGeometry(0.28, 0), secondary, {
    pos: [0, 0.1, 0],
    scale: [1.15, 0.96, 0.95],
  });
  // Curved sharp beak
  addMesh(head, new THREE.ConeGeometry(0.095, 0.26, 4), metal, {
    pos: [0, 0.02, 0.28],
    rot: [Math.PI / 2 + 0.32, Math.PI / 4, 0],
  });
  // Large swept horn-tufts reaching ~1.86m
  for (const side of [-1, 1] as const) {
    addMesh(head, new THREE.ConeGeometry(0.085, 0.34, 4), accent, {
      pos: [side * 0.22, 0.26, 0.04],
      rot: [0.15, 0, -side * 0.65],
    });
    // Facial disc rings
    addMesh(head, new THREE.TorusGeometry(0.095, 0.022, 4, 8), primary, {
      pos: [side * 0.12, 0.12, 0.22],
      rot: [0, side * 0.22, 0],
    });
  }

  const eyes: THREE.Mesh[] = [];
  for (const side of [-1, 1] as const) {
    eyes.push(
      addMesh(head, new THREE.OctahedronGeometry(0.068, 0), emissive, {
        pos: [side * 0.12, 0.12, 0.24],
        scale: [1, 1, 0.6],
        castShadow: false,
        receiveShadow: false,
      })
    );
  }

  // Huge heavy bear forelimbs with 3 long slashing claws each
  const buildClawArm = (side: -1 | 1): THREE.Group => {
    const arm = new THREE.Group();
    arm.position.set(side * 0.56, 1.16, 0.08);
    body.add(arm);

    addMesh(arm, new THREE.CylinderGeometry(0.14, 0.12, 0.56, 6), primary, {
      pos: [side * 0.06, -0.22, 0.14],
      rot: [-0.55, 0, -side * 0.18],
    });
    // Paw block
    addMesh(arm, new THREE.DodecahedronGeometry(0.14, 0), primary, {
      pos: [side * 0.1, -0.44, 0.32],
    });
    // Three curving slashing claws
    for (const c of [-1, 0, 1] as const) {
      addMesh(arm, new THREE.ConeGeometry(0.032, 0.24, 4), metal, {
        pos: [side * 0.1 + c * 0.065, -0.49, 0.48],
        rot: [Math.PI / 2 + 0.35, 0, 0],
      });
    }
    return arm;
  };

  const leftArm = buildClawArm(-1);
  const rightArm = buildClawArm(1);

  return {
    modelRoot,
    parts: { body, head, leftArm, rightArm, eyes },
    targetHeight: 1.86,
    baseY: 0,
    breathSpeed: 2.4,
    breathAmp: 0.036,
    auraSpeed: 1.0,
    attackStyle: 'doubleClaw',
  };
}

/**
 * 9. Orc Chief / Overlord Enforcer (~2.02 units, Boss)
 * Boss warlord with horned crown, regal tattered cape, spiked pauldrons,
 * glowing enchanted twin-blade axe + aura ring.
 */
function buildOrcChief(mats: MaterialBook): BuiltMonsterSpec {
  const modelRoot = new THREE.Group();
  const body = new THREE.Group();
  modelRoot.add(body);

  const primary = mats.get('primary');
  const secondary = mats.get('secondary');
  const accent = mats.get('accent');
  const metal = mats.get('metal');
  const emissive = mats.get('emissive');
  const emissiveSec = mats.get('emissiveSecondary');
  const dark = mats.get('dark');

  // Heavy warlord greaves on y = 0
  for (const side of [-1, 1] as const) {
    addMesh(body, new THREE.CylinderGeometry(0.125, 0.145, 0.62, 6), metal, {
      pos: [side * 0.24, 0.34, 0],
    });
    addMesh(body, new THREE.BoxGeometry(0.22, 0.14, 0.32), dark, {
      pos: [side * 0.24, 0.07, 0.06],
    });
    addMesh(body, new THREE.ConeGeometry(0.06, 0.16, 4), accent, {
      pos: [side * 0.24, 0.44, 0.17],
      rot: [Math.PI / 2 - 0.3, 0, 0],
    });
  }

  // Heroic boss torso + glowing chest core + regal cape
  addMesh(body, new THREE.CylinderGeometry(0.44, 0.3, 0.78, 6), metal, {
    pos: [0, 1.04, 0],
  });
  addMesh(body, new THREE.BoxGeometry(0.62, 0.46, 0.4), metal, {
    pos: [0, 1.12, 0.03],
  });
  // Glowing warlord chest rune/core
  addMesh(body, new THREE.OctahedronGeometry(0.11, 0), emissive, {
    pos: [0, 1.14, 0.25],
    scale: [0.95, 1.25, 0.45],
    castShadow: false,
    receiveShadow: false,
  });
  // Gold belt & waist armor
  addMesh(body, new THREE.CylinderGeometry(0.34, 0.36, 0.16, 6), accent, {
    pos: [0, 0.68, 0],
  });
  // Wide regal tattered cape
  addMesh(body, new THREE.BoxGeometry(0.86, 1.12, 0.06), secondary, {
    pos: [0, 0.94, -0.28],
    rot: [0.16, 0, 0],
  });
  // Cape tattered tails
  for (const side of [-1, 0, 1] as const) {
    addMesh(body, new THREE.ConeGeometry(0.15, 0.34, 4), secondary, {
      pos: [side * 0.28, 0.28, -0.38],
      rot: [Math.PI + 0.16, 0, 0],
      scale: [1, 1, 0.25],
    });
  }

  // Towering spiked boss pauldrons
  for (const side of [-1, 1] as const) {
    addMesh(body, new THREE.DodecahedronGeometry(0.28, 0), metal, {
      pos: [side * 0.54, 1.38, 0],
      scale: [1.2, 0.95, 1.1],
    });
    addMesh(body, new THREE.ConeGeometry(0.065, 0.32, 4), accent, {
      pos: [side * 0.64, 1.66, 0],
      rot: [0, 0, -side * 0.4],
    });
    addMesh(body, new THREE.ConeGeometry(0.048, 0.22, 4), emissiveSec, {
      pos: [side * 0.72, 1.48, 0.1],
      rot: [0.3, 0, -side * 0.8],
      castShadow: false,
      receiveShadow: false,
    });
  }

  // Warlord head with horned crown (~2.02m)
  const head = new THREE.Group();
  head.position.set(0, 1.56, 0.06);
  body.add(head);

  addMesh(head, new THREE.BoxGeometry(0.34, 0.34, 0.34), primary, {
    pos: [0, 0.1, 0],
  });
  // Horned war crown band
  addMesh(head, new THREE.CylinderGeometry(0.21, 0.2, 0.12, 6), accent, {
    pos: [0, 0.26, 0],
  });
  // Central crown spire + flanking curved crown horns
  addMesh(head, new THREE.ConeGeometry(0.06, 0.24, 4), accent, {
    pos: [0, 0.4, 0.12],
    rot: [0.15, 0, 0],
  });
  for (const side of [-1, 1] as const) {
    addMesh(head, new THREE.ConeGeometry(0.055, 0.34, 5), accent, {
      pos: [side * 0.22, 0.36, 0.02],
      rot: [0.1, 0, -side * 0.52],
    });
    // Heavy tusks
    addMesh(head, new THREE.ConeGeometry(0.036, 0.16, 4), accent, {
      pos: [side * 0.11, -0.01, 0.19],
      rot: [0.35, 0, -side * 0.2],
    });
  }

  const eyes: THREE.Mesh[] = [];
  for (const side of [-1, 1] as const) {
    eyes.push(
      addMesh(head, new THREE.BoxGeometry(0.088, 0.048, 0.045), emissive, {
        pos: [side * 0.085, 0.12, 0.185],
        rot: [0, 0, -side * 0.18],
        castShadow: false,
        receiveShadow: false,
      })
    );
  }

  // Left arm with heavy gauntlet & forearm blade
  const leftArm = new THREE.Group();
  leftArm.position.set(-0.56, 1.28, 0.02);
  body.add(leftArm);
  addMesh(leftArm, new THREE.CylinderGeometry(0.12, 0.1, 0.54, 6), primary, {
    pos: [-0.05, -0.24, 0.06],
    rot: [-0.25, 0, 0.15],
  });
  addMesh(leftArm, new THREE.BoxGeometry(0.22, 0.22, 0.22), metal, {
    pos: [-0.09, -0.5, 0.14],
  });
  addMesh(leftArm, new THREE.ConeGeometry(0.045, 0.34, 4), emissiveSec, {
    pos: [-0.2, -0.48, 0.22],
    rot: [Math.PI / 2, 0, 0.2],
    castShadow: false,
    receiveShadow: false,
  });

  // Right arm + enchanted twin-blade battleaxe
  const rightArm = new THREE.Group();
  rightArm.position.set(0.56, 1.28, 0.06);
  body.add(rightArm);
  addMesh(rightArm, new THREE.CylinderGeometry(0.12, 0.1, 0.54, 6), primary, {
    pos: [0.05, -0.22, 0.12],
    rot: [-0.58, 0, -0.12],
  });

  const weapon = new THREE.Group();
  weapon.position.set(0.1, -0.42, 0.28);
  rightArm.add(weapon);
  // Long enchanted haft
  addMesh(weapon, new THREE.CylinderGeometry(0.04, 0.04, 1.38, 6), dark, {
    pos: [0, 0.26, 0.14],
    rot: [0.38, 0, 0],
  });
  // Twin symmetrical axe blades + glowing energy edges + central crystal
  for (const dir of [-1, 1] as const) {
    addMesh(weapon, new THREE.BoxGeometry(0.06, 0.48, 0.3), metal, {
      pos: [0, 0.72 + dir * 0.06, 0.32 + dir * 0.2],
      rot: [0.38, 0, 0],
    });
    addMesh(weapon, new THREE.BoxGeometry(0.032, 0.52, 0.065), emissive, {
      pos: [0, 0.72 + dir * 0.12, 0.32 + dir * 0.36],
      rot: [0.38, 0, 0],
      castShadow: false,
      receiveShadow: false,
    });
  }
  addMesh(weapon, new THREE.OctahedronGeometry(0.11, 0), emissiveSec, {
    pos: [0, 0.74, 0.32],
    castShadow: false,
    receiveShadow: false,
  });

  // Boss rotating aura ring & orbiting command sparks
  const aura = new THREE.Group();
  aura.position.set(0, 0.12, 0);
  modelRoot.add(aura);
  addMesh(aura, new THREE.TorusGeometry(0.68, 0.026, 4, 8), emissiveSec, {
    rot: [Math.PI / 2, 0, 0],
    castShadow: false,
    receiveShadow: false,
  });
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2;
    addMesh(aura, new THREE.OctahedronGeometry(0.065, 0), i % 2 === 0 ? emissive : emissiveSec, {
      pos: [Math.cos(a) * 0.72, 0.22 + (i % 2) * 0.24, Math.sin(a) * 0.72],
      castShadow: false,
      receiveShadow: false,
    });
  }

  return {
    modelRoot,
    parts: { body, head, leftArm, rightArm, weapon, aura, eyes },
    targetHeight: 2.02,
    baseY: 0,
    breathSpeed: 2.0,
    breathAmp: 0.038,
    auraSpeed: 1.3,
    attackStyle: 'weapon',
  };
}

/**
 * 10. Young Dragon / Wyrm Core (~2.10 units, Boss)
 * Dramatic boss drake with horned head, sweeping articulated wings (leftWing/rightWing),
 * sinuous tail, glowing molten/plasma chest core + floating ember aura.
 */
function buildYoungDragon(mats: MaterialBook): BuiltMonsterSpec {
  const modelRoot = new THREE.Group();
  const body = new THREE.Group();
  modelRoot.add(body);

  const primary = mats.get('primary');
  const secondary = mats.get('secondary');
  const accent = mats.get('accent');
  const metal = mats.get('metal');
  const emissive = mats.get('emissive');
  const emissiveSec = mats.get('emissiveSecondary');
  const dark = mats.get('dark');

  // Clawed draconic hind legs planted on y = 0
  for (const side of [-1, 1] as const) {
    addMesh(body, new THREE.DodecahedronGeometry(0.22, 0), primary, {
      pos: [side * 0.34, 0.44, -0.14],
      scale: [0.85, 1.25, 1.1],
    });
    addMesh(body, new THREE.CylinderGeometry(0.11, 0.09, 0.42, 5), primary, {
      pos: [side * 0.36, 0.22, -0.08],
      rot: [0.16, 0, 0],
    });
    // Clawed feet
    for (const toe of [-1, 0, 1] as const) {
      addMesh(body, new THREE.ConeGeometry(0.038, 0.2, 4), metal, {
        pos: [side * 0.36 + toe * 0.07, 0.04, 0.08],
        rot: [Math.PI / 2, 0, toe * -0.2],
      });
    }
  }

  // Upright arched draconic torso
  addMesh(body, new THREE.CylinderGeometry(0.38, 0.42, 0.88, 6), primary, {
    pos: [0, 0.94, -0.04],
    rot: [0.22, 0, 0],
  });
  // Segmented golden / steel-teal belly armor plates
  for (let i = 0; i < 4; i++) {
    addMesh(body, new THREE.BoxGeometry(0.34 - i * 0.03, 0.14, 0.12), secondary, {
      pos: [0, 0.64 + i * 0.16, 0.3 - i * 0.01],
      rot: [0.18, 0, 0],
    });
  }
  // Glowing molten / plasma chest core nestled in upper chest
  addMesh(body, new THREE.OctahedronGeometry(0.18, 0), emissive, {
    pos: [0, 1.16, 0.31],
    scale: [0.95, 1.25, 0.65],
    castShadow: false,
    receiveShadow: false,
  });
  // Dorsal ridge spines along back
  for (let i = 0; i < 4; i++) {
    addMesh(body, new THREE.ConeGeometry(0.055, 0.22, 4), secondary, {
      pos: [0, 0.72 + i * 0.22, -0.34 - i * 0.02],
      rot: [-0.9, 0, 0],
    });
  }

  // Arched dragon neck + fierce horned head (~2.0m)
  const head = new THREE.Group();
  head.position.set(0, 1.46, 0.14);
  body.add(head);

  // Armored neck
  addMesh(head, new THREE.CylinderGeometry(0.16, 0.23, 0.44, 6), primary, {
    pos: [0, 0.16, 0.04],
    rot: [0.35, 0, 0],
  });
  addMesh(head, new THREE.BoxGeometry(0.18, 0.36, 0.08), secondary, {
    pos: [0, 0.16, 0.2],
    rot: [0.35, 0, 0],
  });
  // Angular drake skull
  addMesh(head, new THREE.DodecahedronGeometry(0.24, 0), primary, {
    pos: [0, 0.42, 0.16],
    scale: [1.0, 0.85, 1.28],
  });
  // Snout + parted lower jaw with glowing throat maw
  addMesh(head, new THREE.ConeGeometry(0.15, 0.42, 5), primary, {
    pos: [0, 0.41, 0.44],
    rot: [Math.PI / 2 + 0.08, 0, 0],
  });
  addMesh(head, new THREE.BoxGeometry(0.16, 0.06, 0.28), secondary, {
    pos: [0, 0.3, 0.38],
    rot: [0.24, 0, 0],
  });
  addMesh(head, new THREE.OctahedronGeometry(0.065, 0), emissiveSec, {
    pos: [0, 0.35, 0.34],
    castShadow: false,
    receiveShadow: false,
  });
  // Sweeping twin dragon horns & cheek frills
  for (const side of [-1, 1] as const) {
    addMesh(head, new THREE.ConeGeometry(0.065, 0.52, 5), secondary, {
      pos: [side * 0.18, 0.62, -0.02],
      rot: [-0.68, side * 0.18, -side * 0.38],
    });
    addMesh(head, new THREE.ConeGeometry(0.045, 0.24, 4), metal, {
      pos: [side * 0.22, 0.42, 0.05],
      rot: [-0.3, 0, -side * 1.1],
    });
  }

  const eyes: THREE.Mesh[] = [];
  for (const side of [-1, 1] as const) {
    eyes.push(
      addMesh(head, new THREE.BoxGeometry(0.085, 0.048, 0.045), emissive, {
        pos: [side * 0.14, 0.46, 0.32],
        rot: [0, side * 0.42, -side * 0.22],
        castShadow: false,
        receiveShadow: false,
      })
    );
  }

  // Sweeping articulated wings (leftWing & rightWing)
  const buildDragonWing = (side: -1 | 1): THREE.Group => {
    const wing = new THREE.Group();
    wing.position.set(side * 0.32, 1.28, -0.14);
    body.add(wing);

    // Shoulder-to-elbow upper spar
    addMesh(wing, new THREE.CylinderGeometry(0.045, 0.055, 0.66, 5), metal, {
      pos: [side * 0.26, 0.22, -0.06],
      rot: [0.15, 0, -side * 0.85],
    });
    // Wing-thumb talon spike at peak crook
    addMesh(wing, new THREE.ConeGeometry(0.045, 0.22, 4), secondary, {
      pos: [side * 0.54, 0.54, -0.04],
      rot: [0.25, 0, -side * 0.35],
    });

    // Three radiating wing finger spars
    const apex: [number, number, number] = [side * 0.52, 0.44, -0.1];
    const tips: Array<[number, number, number]> = [
      [side * 1.26, 0.72, -0.22],
      [side * 1.18, 0.14, -0.26],
      [side * 0.78, -0.34, -0.22],
    ];
    const rootAnchor: [number, number, number] = [side * 0.04, -0.22, -0.02];

    for (const tip of tips) {
      const dx = tip[0] - apex[0];
      const dy = tip[1] - apex[1];
      const dz = tip[2] - apex[2];
      const len = Math.hypot(dx, dy, dz);
      const spar = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.032, len, 4), metal);
      spar.position.set((apex[0] + tip[0]) / 2, (apex[1] + tip[1]) / 2, (apex[2] + tip[2]) / 2);
      const dir = new THREE.Vector3(dx, dy, dz).normalize();
      spar.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
      spar.castShadow = true;
      spar.receiveShadow = true;
      wing.add(spar);
    }

    // Faceted wing membrane panels
    addMesh(wing, createTriPanelGeometry(apex, tips[0], tips[1]), accent, {
      castShadow: true,
      receiveShadow: true,
    });
    addMesh(wing, createTriPanelGeometry(apex, tips[1], tips[2]), accent, {
      castShadow: true,
      receiveShadow: true,
    });
    addMesh(wing, createTriPanelGeometry(apex, tips[2], rootAnchor), accent, {
      castShadow: true,
      receiveShadow: true,
    });

    // Subtle glowing wing node at crook
    addMesh(wing, new THREE.OctahedronGeometry(0.048, 0), emissiveSec, {
      pos: [side * 0.52, 0.44, -0.08],
      castShadow: false,
      receiveShadow: false,
    });

    return wing;
  };

  const leftWing = buildDragonWing(-1);
  const rightWing = buildDragonWing(1);

  // Tucked clawed dragon forelimbs (leftArm / rightArm)
  const buildForelimb = (side: -1 | 1): THREE.Group => {
    const arm = new THREE.Group();
    arm.position.set(side * 0.36, 1.04, 0.16);
    body.add(arm);
    addMesh(arm, new THREE.CylinderGeometry(0.075, 0.06, 0.38, 5), primary, {
      pos: [side * 0.06, -0.16, 0.12],
      rot: [-0.65, 0, -side * 0.2],
    });
    addMesh(arm, new THREE.ConeGeometry(0.045, 0.18, 4), metal, {
      pos: [side * 0.1, -0.32, 0.26],
      rot: [Math.PI / 2 + 0.3, 0, 0],
    });
    return arm;
  };
  const leftArm = buildForelimb(-1);
  const rightArm = buildForelimb(1);

  // Sinuous armored dragon tail with spade/blade tip
  const tail = new THREE.Group();
  tail.position.set(0, 0.44, -0.36);
  body.add(tail);
  addMesh(tail, new THREE.CylinderGeometry(0.14, 0.18, 0.44, 5), primary, {
    pos: [0, -0.06, -0.2],
    rot: [Math.PI / 2 + 0.25, 0, 0],
  });
  addMesh(tail, new THREE.CylinderGeometry(0.08, 0.14, 0.46, 5), primary, {
    pos: [0.08, -0.02, -0.58],
    rot: [Math.PI / 2 - 0.18, 0.24, 0],
  });
  addMesh(tail, new THREE.OctahedronGeometry(0.13, 0), secondary, {
    pos: [0.16, 0.12, -0.84],
    scale: [0.7, 0.4, 1.4],
  });

  // Floating ember / plasma aura orbiting the wyrm
  const aura = new THREE.Group();
  aura.position.set(0, 1.12, 0.06);
  modelRoot.add(aura);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const radius = 0.72 + (i % 2) * 0.16;
    addMesh(aura, new THREE.OctahedronGeometry(0.055, 0), i % 2 === 0 ? emissive : emissiveSec, {
      pos: [Math.cos(a) * radius, Math.sin(a * 2) * 0.32, Math.sin(a) * radius],
      castShadow: false,
      receiveShadow: false,
    });
  }
  // Base heat/plasma floor sigil
  addMesh(modelRoot, new THREE.TorusGeometry(0.62, 0.02, 4, 8), dark, {
    pos: [0, 0.02, 0],
    rot: [Math.PI / 2, 0, 0],
    castShadow: false,
    receiveShadow: false,
  });

  return {
    modelRoot,
    parts: { body, head, leftArm, rightArm, leftWing, rightWing, aura, eyes },
    targetHeight: 2.1,
    baseY: 0,
    breathSpeed: 2.2,
    breathAmp: 0.042,
    auraSpeed: 1.5,
    attackStyle: 'dragonBreath',
    tail,
  };
}

/**
 * Fallback Stylized Arcane / Cyber Sentinel (~1.68 units)
 * Used cleanly for any unknown or future monster ID.
 */
function buildFallbackSentinel(mats: MaterialBook): BuiltMonsterSpec {
  const modelRoot = new THREE.Group();
  const body = new THREE.Group();
  modelRoot.add(body);

  const primary = mats.get('primary');
  const secondary = mats.get('secondary');
  const accent = mats.get('accent');
  const emissive = mats.get('emissive');
  const emissiveSec = mats.get('emissiveSecondary');

  // Ground halo
  addMesh(modelRoot, new THREE.TorusGeometry(0.38, 0.02, 4, 8), accent, {
    pos: [0, 0.03, 0],
    rot: [Math.PI / 2, 0, 0],
    castShadow: false,
    receiveShadow: false,
  });

  // Lower obelisk plinth & upper faceted monolith torso
  addMesh(body, new THREE.ConeGeometry(0.28, 0.56, 6), secondary, {
    pos: [0, 0.44, 0],
    rot: [Math.PI, 0, 0],
  });
  addMesh(body, new THREE.CylinderGeometry(0.32, 0.24, 0.62, 6), primary, {
    pos: [0, 0.96, 0],
  });
  // Central glowing core
  addMesh(body, new THREE.OctahedronGeometry(0.16, 0), emissive, {
    pos: [0, 0.96, 0.22],
    scale: [0.9, 1.3, 0.5],
    castShadow: false,
    receiveShadow: false,
  });

  // Floating geometric prism head
  const head = new THREE.Group();
  head.position.set(0, 1.46, 0);
  body.add(head);

  addMesh(head, new THREE.OctahedronGeometry(0.22, 0), primary, {
    scale: [0.9, 1.15, 0.9],
  });
  const eyes: THREE.Mesh[] = [
    addMesh(head, new THREE.BoxGeometry(0.2, 0.06, 0.06), emissive, {
      pos: [0, 0.02, 0.18],
      castShadow: false,
      receiveShadow: false,
    }),
  ];

  // Levitating forearm pylons
  const leftArm = new THREE.Group();
  leftArm.position.set(-0.46, 1.02, 0.04);
  body.add(leftArm);
  addMesh(leftArm, new THREE.OctahedronGeometry(0.14, 0), accent, {
    pos: [0, -0.14, 0],
    scale: [0.65, 1.8, 0.65],
  });

  const rightArm = new THREE.Group();
  rightArm.position.set(0.46, 1.02, 0.04);
  body.add(rightArm);
  addMesh(rightArm, new THREE.OctahedronGeometry(0.14, 0), accent, {
    pos: [0, -0.14, 0],
    scale: [0.65, 1.8, 0.65],
  });

  const weapon = new THREE.Group();
  weapon.position.set(0, -0.26, 0.18);
  rightArm.add(weapon);
  addMesh(weapon, new THREE.ConeGeometry(0.06, 0.44, 4), emissiveSec, {
    pos: [0, 0, 0.18],
    rot: [Math.PI / 2, 0, 0],
    castShadow: false,
    receiveShadow: false,
  });

  // Rotating gyro ring aura
  const aura = new THREE.Group();
  aura.position.set(0, 1.02, 0);
  modelRoot.add(aura);
  addMesh(aura, new THREE.TorusGeometry(0.56, 0.024, 4, 8), accent, {
    rot: [0.42, 0, 0.3],
    castShadow: false,
    receiveShadow: false,
  });

  return {
    modelRoot,
    parts: { body, head, leftArm, rightArm, weapon, aura, eyes },
    targetHeight: 1.68,
    baseY: 0.08,
    breathSpeed: 2.2,
    breathAmp: 0.06,
    auraSpeed: 1.4,
    attackStyle: 'weapon',
  };
}

type MonsterBuilderFn = (mats: MaterialBook) => BuiltMonsterSpec;

const MONSTER_BUILDERS: Record<string, MonsterBuilderFn> = {
  monster_kobold_001: buildKobold,
  monster_giant_rat_001: buildGiantRat,
  monster_skeleton_001: buildSkeleton,
  monster_orc_001: buildOrc,
  monster_wolf_001: buildWolf,
  monster_hobgoblin_001: buildHobgoblin,
  monster_ogre_001: buildOgre,
  monster_owlbear_001: buildOwlbear,
  monster_orc_chief_001: buildOrcChief,
  monster_young_dragon_001: buildYoungDragon,
};

function captureRest(obj?: THREE.Object3D): TransformRest | undefined {
  if (!obj) return undefined;
  return {
    position: obj.position.clone(),
    rotation: obj.rotation.clone(),
  };
}

/**
 * Factory for creating charismatic Tunic × Vaporum stylized low-poly 3D monster models
 * with dual-theme support, procedural animations, combat feedback, and seamless
 * optional Blender `.glb` replacement via `ModelAssetLoader`.
 */
export class MonsterModelFactory {
  /**
   * List all explicitly modeled monster IDs.
   */
  static getSupportedMonsterIds(): string[] {
    return Object.keys(MONSTER_BUILDERS);
  }

  /**
   * Create an articulated 3D monster handle for the given monster ID and theme.
   * Immediately builds the procedural low-poly model and asynchronously swaps in
   * a custom `/assets/models/${monsterId}.glb` if present.
   */
  static createMonster(
    monsterId: string,
    theme: VisualThemeMode = 'cyber',
    options: MonsterCreateOptions = {}
  ): AnimatedMonsterHandle {
    const palette = MONSTER_PALETTES[monsterId] ?? MONSTER_PALETTES.default;
    const builder = MONSTER_BUILDERS[monsterId] ?? buildFallbackSentinel;
    const matBook = new MaterialBook(palette, theme);

    const spec = builder(matBook);
    const group = new THREE.Group();
    group.name = `monster_${monsterId}`;
    group.add(spec.modelRoot);

    let activeModelRoot = spec.modelRoot;
    const phaseOffset = options.phaseOffset ?? Math.random() * Math.PI * 2;

    // Capture rest poses for all procedural joints
    const restPoses = {
      body: captureRest(spec.parts.body),
      head: captureRest(spec.parts.head),
      leftArm: captureRest(spec.parts.leftArm),
      rightArm: captureRest(spec.parts.rightArm),
      leftWing: captureRest(spec.parts.leftWing),
      rightWing: captureRest(spec.parts.rightWing),
      weapon: captureRest(spec.parts.weapon),
      tail: captureRest(spec.tail),
    };

    // Optional GLB animation clip actions populated on async GLB swap
    let glbActions: {
      idle?: THREE.AnimationAction;
      attack?: THREE.AnimationAction;
      hit?: THREE.AnimationAction;
      death?: THREE.AnimationAction;
    } = {};

    const playOneShotGLBAction = (action?: THREE.AnimationAction): void => {
      if (!action) return;
      action.reset();
      action.setLoop(THREE.LoopOnce, 1);
      action.clampWhenFinished = false;
      action.fadeIn(0.08).play();
    };

    const handle: AnimatedMonsterHandle = {
      group,
      monsterId,
      isGLB: false,
      mixer: undefined,
      parts: { ...spec.parts },
      baseY: spec.baseY,
      phaseOffset,
      lungeProgress: 0,
      hitFlashProgress: 0,
      deathProgress: 0,
      isDead: false,

      triggerAttack: () => {
        if (handle.isDead) return;
        handle.lungeProgress = 1.0;
        if (handle.isGLB && glbActions.attack) {
          playOneShotGLBAction(glbActions.attack);
        }
      },

      triggerHit: () => {
        if (handle.isDead) return;
        handle.hitFlashProgress = 1.0;
        if (handle.isGLB && glbActions.hit) {
          playOneShotGLBAction(glbActions.hit);
        }
      },

      triggerDeath: () => {
        if (handle.isDead) return;
        handle.isDead = true;
        handle.lungeProgress = 0;
        handle.hitFlashProgress = 0.55;
        handle.deathProgress = 0.001;
        if (handle.isGLB && glbActions.death) {
          if (glbActions.idle) {
            glbActions.idle.fadeOut(0.15);
          }
          glbActions.death.reset();
          glbActions.death.setLoop(THREE.LoopOnce, 1);
          glbActions.death.clampWhenFinished = true;
          glbActions.death.fadeIn(0.1).play();
        }
      },

      setTheme: (nextTheme: VisualThemeMode) => {
        if (!handle.isGLB) {
          matBook.applyTheme(nextTheme);
        }
      },

      update: (dtSeconds: number, elapsedSeconds: number) => {
        const dt = Math.min(Math.max(dtSeconds, 0), 0.1);
        const t = elapsedSeconds + handle.phaseOffset;

        if (handle.mixer) {
          handle.mixer.update(dt);
        }

        // Advance transient timers
        if (handle.lungeProgress > 0) {
          handle.lungeProgress = Math.max(0, handle.lungeProgress - dt / ATTACK_DURATION);
        }
        if (handle.hitFlashProgress > 0) {
          handle.hitFlashProgress = Math.max(0, handle.hitFlashProgress - dt / HIT_DURATION);
        }

        // Death collapse + shrink/dissolve
        if (handle.isDead) {
          handle.deathProgress = Math.min(1, handle.deathProgress + dt / DEATH_DURATION);
          const d = handle.deathProgress;
          const ease = d < 0.5 ? 2 * d * d : 1 - Math.pow(-2 * d + 2, 2) / 2;

          activeModelRoot.rotation.x = -ease * (Math.PI * 0.48);
          activeModelRoot.rotation.z = ease * 0.28;
          activeModelRoot.position.y = handle.baseY * (1 - ease) - ease * 0.16;
          activeModelRoot.position.z = -ease * 0.28;
          activeModelRoot.position.x = 0;

          const dissolve = d > 0.4 ? (d - 0.4) / 0.6 : 0;
          const shrink = Math.max(0.02, 1 - dissolve * 0.88);
          activeModelRoot.scale.setScalar(shrink);

          matBook.applyVisualState(0, dissolve, 1);
          if (d >= 1) {
            activeModelRoot.visible = false;
          }
          return;
        }

        // Compute attack lunge curve (fast snap forward in first 32%, smooth ease-out return)
        let lungeCurve = 0;
        let swingCurve = 0;
        if (handle.lungeProgress > 0) {
          const p = 1 - handle.lungeProgress;
          if (p < 0.32) {
            lungeCurve = Math.sin((p / 0.32) * (Math.PI / 2));
            swingCurve = lungeCurve;
          } else {
            const ret = (p - 0.32) / 0.68;
            lungeCurve = Math.pow(Math.cos(ret * (Math.PI / 2)), 2);
            swingCurve = Math.cos(ret * (Math.PI / 2));
          }
        }

        // Compute hit recoil & high-frequency shudder
        const hitAmt = handle.hitFlashProgress;
        const recoilZ = hitAmt > 0 ? -Math.sin(hitAmt * Math.PI) * 0.24 : 0;
        const shudderX = hitAmt > 0 ? Math.sin(elapsedSeconds * 58) * hitAmt * 0.08 : 0;
        const recoilTiltX = hitAmt > 0 ? -hitAmt * 0.24 : 0;

        // Breathing / bobbing on root
        const breathWave = Math.sin(t * spec.breathSpeed);
        const breathOffsetY = breathWave * spec.breathAmp;

        activeModelRoot.position.set(
          shudderX,
          handle.baseY + breathOffsetY + (spec.attackStyle === 'pounce' ? lungeCurve * 0.22 : 0),
          lungeCurve * 0.52 + recoilZ
        );
        activeModelRoot.rotation.set(
          lungeCurve * 0.2 + recoilTiltX,
          0,
          hitAmt > 0 ? Math.sin(elapsedSeconds * 44) * hitAmt * 0.09 : 0
        );

        // Emissive idle pulse + hit flash
        const pulse =
          1 +
          Math.sin(t * 2.8) * 0.14 +
          (spec.attackStyle === 'dragonBreath' ? lungeCurve * 0.9 : lungeCurve * 0.3);
        matBook.applyVisualState(hitAmt, 0, pulse);

        // Procedural sub-part animations (when not replaced by a GLB rig)
        if (!handle.isGLB) {
          if (handle.parts.body && restPoses.body) {
            handle.parts.body.scale.set(
              1 - breathWave * 0.016,
              1 + breathWave * 0.026,
              1 - breathWave * 0.012
            );
          }

          if (handle.parts.head && restPoses.head) {
            const scanYaw = Math.sin(t * 1.15) * 0.14;
            const scanPitch = Math.sin(t * 0.78) * 0.055;
            const attackHeadPitch =
              spec.attackStyle === 'dragonBreath' ? -lungeCurve * 0.24 : lungeCurve * 0.12;
            handle.parts.head.rotation.set(
              restPoses.head.rotation.x + scanPitch + attackHeadPitch,
              restPoses.head.rotation.y + scanYaw,
              restPoses.head.rotation.z + Math.sin(t * 0.9) * 0.04
            );
          }

          if (handle.parts.leftArm && restPoses.leftArm) {
            const idleSwing = Math.sin(t * spec.breathSpeed) * 0.09;
            let attackSwingX = 0;
            let attackSwingZ = 0;
            if (spec.attackStyle === 'doubleClaw') {
              attackSwingX = -swingCurve * 1.2;
              attackSwingZ = swingCurve * 0.35;
            } else if (spec.attackStyle === 'pounce') {
              attackSwingX = -swingCurve * 0.85;
            } else {
              attackSwingX = swingCurve * 0.28;
            }
            handle.parts.leftArm.rotation.set(
              restPoses.leftArm.rotation.x + idleSwing + attackSwingX,
              restPoses.leftArm.rotation.y,
              restPoses.leftArm.rotation.z + attackSwingZ
            );
          }

          if (handle.parts.rightArm && restPoses.rightArm) {
            const idleSwing = -Math.sin(t * spec.breathSpeed) * 0.09;
            let attackSwingX = 0;
            let attackSwingZ = 0;
            if (spec.attackStyle === 'weapon') {
              attackSwingX = -swingCurve * 1.35;
              attackSwingZ = -swingCurve * 0.25;
            } else if (spec.attackStyle === 'doubleClaw') {
              attackSwingX = -swingCurve * 1.35;
              attackSwingZ = -swingCurve * 0.35;
            } else if (spec.attackStyle === 'pounce') {
              attackSwingX = -swingCurve * 0.85;
            } else {
              attackSwingX = -swingCurve * 0.45;
            }
            handle.parts.rightArm.rotation.set(
              restPoses.rightArm.rotation.x + idleSwing + attackSwingX,
              restPoses.rightArm.rotation.y,
              restPoses.rightArm.rotation.z + attackSwingZ
            );
          }

          if (handle.parts.weapon && restPoses.weapon) {
            const weaponSway = Math.sin(t * 2.4) * 0.06;
            handle.parts.weapon.rotation.set(
              restPoses.weapon.rotation.x + weaponSway + swingCurve * 0.55,
              restPoses.weapon.rotation.y,
              restPoses.weapon.rotation.z + Math.cos(t * 1.9) * 0.04
            );
          }

          if (
            handle.parts.leftWing &&
            handle.parts.rightWing &&
            restPoses.leftWing &&
            restPoses.rightWing
          ) {
            const flapSpeed = 3.2 + lungeCurve * 2.4;
            const flapAmp = 0.3 + lungeCurve * 0.22;
            const flapZ = Math.sin(t * flapSpeed) * flapAmp;
            const sweepY = Math.cos(t * flapSpeed) * 0.16;

            handle.parts.leftWing.rotation.set(
              restPoses.leftWing.rotation.x,
              restPoses.leftWing.rotation.y + sweepY,
              restPoses.leftWing.rotation.z + flapZ
            );
            handle.parts.rightWing.rotation.set(
              restPoses.rightWing.rotation.x,
              restPoses.rightWing.rotation.y - sweepY,
              restPoses.rightWing.rotation.z - flapZ
            );
          }

          if (spec.tail && restPoses.tail) {
            const tailWag = Math.sin(t * (spec.attackStyle === 'pounce' ? 5.6 : 2.6)) * 0.24;
            spec.tail.rotation.set(
              restPoses.tail.rotation.x,
              restPoses.tail.rotation.y + tailWag,
              restPoses.tail.rotation.z
            );
          }

          if (handle.parts.aura) {
            handle.parts.aura.rotation.y += dt * (spec.auraSpeed + lungeCurve * 2.0);
          }
        }
      },
    };

    // Asynchronously check for an optional Blender `.glb` override and swap seamlessly
    if (!options.skipGLB) {
      void ModelAssetLoader.loadGLB(monsterId).then((loaded) => {
        if (!loaded) return;

        // Abort safely if handle was disposed before the async load completed
        if (group.userData.__disposed) {
          disposeObject3D(loaded.scene);
          return;
        }

        // Normalize GLB height to match the monster's target silhouette and align base to y = 0
        const glbContainer = new THREE.Group();
        glbContainer.name = `glb_${monsterId}`;

        const box = new THREE.Box3().setFromObject(loaded.scene);
        const size = new THREE.Vector3();
        box.getSize(size);

        if (size.y > 0.0001) {
          const uniformScale = spec.targetHeight / size.y;
          loaded.scene.scale.multiplyScalar(uniformScale);
          loaded.scene.updateMatrixWorld(true);

          const scaledBox = new THREE.Box3().setFromObject(loaded.scene);
          const center = new THREE.Vector3();
          scaledBox.getCenter(center);
          loaded.scene.position.x -= center.x;
          loaded.scene.position.z -= center.z;
          loaded.scene.position.y -= scaledBox.min.y;
        }

        glbContainer.add(loaded.scene);

        // Swap procedural geometry out and dispose it cleanly
        const oldRoot = activeModelRoot;
        group.remove(oldRoot);
        disposeObject3D(oldRoot);

        group.add(glbContainer);
        activeModelRoot = glbContainer;
        handle.isGLB = true;
        handle.baseY = 0;
        handle.parts = {};

        // Re-bind material tracking so hit-flash and death dissolve work on the GLB
        matBook.replaceWithGLBMaterials(loaded.scene);

        // Set up AnimationMixer if the GLB includes animation clips
        if (loaded.animations.length > 0) {
          const mixer = new THREE.AnimationMixer(loaded.scene);
          handle.mixer = mixer;

          const findClip = (pattern: RegExp): THREE.AnimationClip | undefined =>
            loaded.animations.find((clip) => pattern.test(clip.name));

          const idleClip = findClip(/idle|breath|stand|loop/i) ?? loaded.animations[0];
          const attackClip = findClip(/attack|strike|slash|bite|hit_out|cast/i);
          const hitClip = findClip(/hurt|hit|damage|flinch|recoil/i);
          const deathClip = findClip(/death|die|fall|defeat/i);

          glbActions = {
            idle: idleClip ? mixer.clipAction(idleClip) : undefined,
            attack: attackClip ? mixer.clipAction(attackClip) : undefined,
            hit: hitClip ? mixer.clipAction(hitClip) : undefined,
            death: deathClip ? mixer.clipAction(deathClip) : undefined,
          };

          if (glbActions.idle && !handle.isDead) {
            glbActions.idle.play();
          }
        }
      });
    }

    return handle;
  }

  /**
   * Convenience alias for `createMonster`.
   */
  static create(
    monsterId: string,
    theme: VisualThemeMode = 'cyber',
    options?: MonsterCreateOptions
  ): AnimatedMonsterHandle {
    return this.createMonster(monsterId, theme, options);
  }
}

/**
 * Convenience function export for creating an articulated 3D monster handle.
 */
export function createMonsterModel(
  monsterId: string,
  theme: VisualThemeMode = 'cyber',
  options?: MonsterCreateOptions
): AnimatedMonsterHandle {
  return MonsterModelFactory.createMonster(monsterId, theme, options);
}
