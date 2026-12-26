import type * as THREE from 'three';

export type VisualThemeMode = 'cyber' | 'classic';
export type RenderMode = '3d' | 'wireframe';

export interface AnimatedMonsterHandle {
  group: THREE.Group;
  monsterId: string;
  isGLB: boolean;
  mixer?: THREE.AnimationMixer;
  /** Animated sub-parts for procedural low-poly motion */
  parts: {
    body?: THREE.Object3D;
    head?: THREE.Object3D;
    leftArm?: THREE.Object3D;
    rightArm?: THREE.Object3D;
    leftWing?: THREE.Object3D;
    rightWing?: THREE.Object3D;
    weapon?: THREE.Object3D;
    aura?: THREE.Object3D;
    eyes?: THREE.Mesh[];
  };
  baseY: number;
  phaseOffset: number;
  /** Transient animation states */
  lungeProgress: number;
  hitFlashProgress: number;
  deathProgress: number;
  isDead: boolean;
  /** Trigger an attack lunge animation */
  triggerAttack: () => void;
  /** Trigger a hit-flash & recoil animation */
  triggerHit: () => void;
  /** Trigger death dissolve/fall animation */
  triggerDeath: () => void;
  /** Update per frame */
  update: (dtSeconds: number, elapsedSeconds: number) => void;
  /** Switch theme colors on procedural models */
  setTheme: (theme: VisualThemeMode) => void;
}

export interface DungeonRaycastHit {
  kind: 'door' | 'treasure' | 'monster' | 'stairs';
  x: number;
  y: number;
  distance: number;
  label: string;
}
