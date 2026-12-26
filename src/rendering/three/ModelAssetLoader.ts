import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';

export interface LoadedGLBAsset {
  scene: THREE.Group;
  animations: THREE.AnimationClip[];
}

interface CachedGLBEntry {
  scene: THREE.Group;
  animations: THREE.AnimationClip[];
}

const BASE_URL =
  typeof import.meta !== 'undefined' && (import.meta as any).env?.BASE_URL
    ? String((import.meta as any).env.BASE_URL)
    : '/';
const MODEL_BASE_PATH = `${BASE_URL.endsWith('/') ? BASE_URL : `${BASE_URL}/`}assets/models/`;
/** Binary glTF (.glb) header magic: ASCII 'glTF' in little-endian uint32 */
const GLB_MAGIC_LE = 0x46546c67;

/**
 * Optional runtime loader for custom Blender `.glb` assets placed under
 * `/assets/models/${assetKey}.glb` (e.g. `monster_kobold_001.glb`, `door.glb`, `chest.glb`).
 *
 * Caches both successful loads and 404/invalid misses silently so missing assets
 * never throw unhandled rejections or spam the browser console.
 */
export class ModelAssetLoader {
  private static readonly loader = new GLTFLoader();
  private static readonly cache = new Map<string, CachedGLBEntry | null>();
  private static readonly inFlight = new Map<string, Promise<CachedGLBEntry | null>>();
  private static manifestKeys: Set<string> | null = null;
  private static manifestPromise: Promise<Set<string>> | null = null;

  private static async getManifestKeys(): Promise<Set<string>> {
    if (this.manifestKeys) return this.manifestKeys;
    if (this.manifestPromise) return this.manifestPromise;

    this.manifestPromise = (async () => {
      if (typeof window === 'undefined' || typeof window.fetch !== 'function') {
        this.manifestKeys = new Set();
        return this.manifestKeys;
      }
      try {
        const res = await window.fetch(`${MODEL_BASE_PATH}manifest.json`, { method: 'GET' });
        if (!res.ok) {
          this.manifestKeys = new Set();
          return this.manifestKeys;
        }
        const json = await res.json();
        const list = Array.isArray(json?.models) ? json.models : [];
        this.manifestKeys = new Set(list.map((k: string) => this.normalizeKey(String(k))));
        return this.manifestKeys;
      } catch {
        this.manifestKeys = new Set();
        return this.manifestKeys;
      }
    })();

    return this.manifestPromise;
  }

  /**
   * Normalize an asset key by stripping leading slashes and optional `.glb` suffix.
   */
  private static normalizeKey(assetKey: string): string {
    return assetKey
      .trim()
      .replace(/^\/+/, '')
      .replace(/\.glb$/i, '');
  }

  /**
   * Load and return a freshly cloned scene & animation clips for `/assets/models/${assetKey}.glb`,
   * or `null` cleanly if the asset is not listed in `/assets/models/manifest.json` or cannot be parsed.
   */
  static async loadGLB(assetKey: string): Promise<LoadedGLBAsset | null> {
    const key = this.normalizeKey(assetKey);
    if (!key) {
      return null;
    }

    const entry = await this.getOrFetchEntry(key);
    if (!entry) {
      return null;
    }

    return this.cloneEntry(entry);
  }

  /**
   * Preload a list of asset keys concurrently into the cache (both hits and misses).
   * Never throws if individual assets are missing.
   */
  static async preloadManifest(keys: string[]): Promise<void> {
    const uniqueKeys = Array.from(
      new Set(keys.map((k) => this.normalizeKey(k)).filter((k) => k.length > 0))
    );
    if (uniqueKeys.length === 0) {
      return;
    }

    await Promise.allSettled(uniqueKeys.map((key) => this.getOrFetchEntry(key)));
  }

  /**
   * Check whether an asset key has already been resolved (hit or miss).
   */
  static isCached(assetKey: string): boolean {
    const key = this.normalizeKey(assetKey);
    return this.cache.has(key);
  }

  /**
   * Check whether an asset key is cached as a successfully loaded GLB.
   */
  static hasLoadedAsset(assetKey: string): boolean {
    const key = this.normalizeKey(assetKey);
    return this.cache.get(key) != null;
  }

  /**
   * Dispose all cached master scenes and clear the cache.
   */
  static clearCache(): void {
    for (const entry of this.cache.values()) {
      if (!entry) continue;
      entry.scene.traverse((child) => {
        const mesh = child as THREE.Mesh;
        if (mesh.isMesh) {
          if (mesh.geometry) {
            mesh.geometry.dispose();
          }
          const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
          for (const mat of materials) {
            if (mat) {
              mat.dispose();
            }
          }
        }
      });
    }
    this.cache.clear();
    this.inFlight.clear();
    this.manifestKeys = null;
    this.manifestPromise = null;
  }

  private static async getOrFetchEntry(key: string): Promise<CachedGLBEntry | null> {
    if (this.cache.has(key)) {
      return this.cache.get(key) ?? null;
    }

    const existingPromise = this.inFlight.get(key);
    if (existingPromise) {
      return existingPromise;
    }

    const loadPromise = this.fetchAndParseGLB(key)
      .then((entry) => {
        this.cache.set(key, entry);
        this.inFlight.delete(key);
        return entry;
      })
      .catch(() => {
        this.cache.set(key, null);
        this.inFlight.delete(key);
        return null;
      });

    this.inFlight.set(key, loadPromise);
    return loadPromise;
  }

  private static async fetchAndParseGLB(key: string): Promise<CachedGLBEntry | null> {
    if (typeof window === 'undefined' || typeof window.fetch !== 'function') {
      return null;
    }

    const available = await this.getManifestKeys();
    if (!available.has(key)) {
      return null;
    }

    const url = `${MODEL_BASE_PATH}${encodeURIComponent(key)}.glb`;

    try {
      const response = await window.fetch(url, { method: 'GET' });
      if (!response.ok) {
        return null;
      }

      // Guard against dev-server SPA HTML fallbacks returning 200 OK for missing files
      const contentType = response.headers.get('content-type') ?? '';
      if (contentType.toLowerCase().includes('text/html')) {
        return null;
      }

      const buffer = await response.arrayBuffer();
      if (buffer.byteLength < 12) {
        return null;
      }

      const magic = new DataView(buffer).getUint32(0, true);
      if (magic !== GLB_MAGIC_LE) {
        return null;
      }

      const gltf = await this.loader.parseAsync(buffer, MODEL_BASE_PATH);
      if (!gltf || !gltf.scene) {
        return null;
      }

      // Tag cached master geometries so instance disposal never frees shared GPU buffers
      gltf.scene.traverse((child) => {
        const mesh = child as THREE.Mesh;
        if (mesh.isMesh) {
          mesh.castShadow = true;
          mesh.receiveShadow = true;
          if (mesh.geometry) {
            mesh.geometry.userData.__sharedGLBGeometry = true;
          }
        }
      });

      return {
        scene: gltf.scene,
        animations: gltf.animations ?? [],
      };
    } catch {
      return null;
    }
  }

  private static cloneEntry(entry: CachedGLBEntry): LoadedGLBAsset {
    const clonedObj = SkeletonUtils.clone(entry.scene);

    let sceneGroup: THREE.Group;
    if (clonedObj instanceof THREE.Group) {
      sceneGroup = clonedObj;
    } else {
      sceneGroup = new THREE.Group();
      sceneGroup.add(clonedObj);
    }

    // Clone materials per instance so hit-flash / dissolve effects remain isolated per monster
    sceneGroup.traverse((child) => {
      const mesh = child as THREE.Mesh;
      if (mesh.isMesh) {
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        if (Array.isArray(mesh.material)) {
          mesh.material = mesh.material.map((mat) => mat.clone());
        } else if (mesh.material) {
          mesh.material = mesh.material.clone();
        }
      }
    });

    const clonedAnimations = entry.animations.map((clip) => clip.clone());

    return {
      scene: sceneGroup,
      animations: clonedAnimations,
    };
  }
}

export const loadGLB = (assetKey: string): Promise<LoadedGLBAsset | null> =>
  ModelAssetLoader.loadGLB(assetKey);

export const preloadManifest = (keys: string[]): Promise<void> =>
  ModelAssetLoader.preloadManifest(keys);
