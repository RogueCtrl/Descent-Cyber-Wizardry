import { Viewport3D } from './Viewport3D.ts';
import { ViewportThree } from './three/ViewportThree.ts';
import { MiniMapRenderer } from './MiniMapRenderer.ts';
import type { DungeonRaycastHit, RenderMode, VisualThemeMode } from './three/types.ts';

/**
 * Main Renderer
 * Orchestrates the stylized Three.js 3D viewport (default), optional Classic Wireframe
 * fallback viewport, and standalone stylized minimap / full automap rendering.
 */
export class Renderer {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D;
  width: number;
  height: number;
  backgroundColor: string;
  wireframeColor: string;
  textColor: string;
  font: string;
  lineWidth: number;
  viewport3D: Viewport3D;
  viewportThree: ViewportThree | null;
  miniMapRenderer: MiniMapRenderer;
  renderMode: RenderMode;
  theme: VisualThemeMode;

  constructor(
    canvas: HTMLCanvasElement,
    context: CanvasRenderingContext2D,
    initialTheme: VisualThemeMode = 'cyber'
  ) {
    this.canvas = canvas;
    this.ctx = context;
    this.width = canvas.width;
    this.height = canvas.height;
    this.theme = initialTheme;
    this.renderMode = '3d';

    this.backgroundColor = '#0c131d';
    this.wireframeColor = '#38d9c0';
    this.textColor = '#38d9c0';

    this.font = '12px "JetBrains Mono", monospace';
    this.lineWidth = 1;

    // Classic 2D wireframe viewport (toggleable retro mode)
    this.viewport3D = new Viewport3D(canvas, context);
    this.miniMapRenderer = new MiniMapRenderer();

    // Primary Three.js stylized 3D viewport
    const stageRoot = document.getElementById('stage-root') || canvas.parentElement;
    this.viewportThree = null;
    if (stageRoot) {
      try {
        this.viewportThree = new ViewportThree(stageRoot, initialTheme);
      } catch (err) {
        console.warn('WebGL / Three.js unavailable; falling back to classic wireframe:', err);
        this.renderMode = 'wireframe';
        document.body.classList.add('render-mode-wireframe');
      }
    }
  }

  setRenderMode(mode: RenderMode): void {
    if (mode === '3d' && !this.viewportThree) {
      this.renderMode = 'wireframe';
      return;
    }
    this.renderMode = mode;
    if (mode === 'wireframe') {
      document.body.classList.add('render-mode-wireframe');
      this.viewportThree?.setVisible(false);
    } else {
      document.body.classList.remove('render-mode-wireframe');
      this.viewportThree?.setVisible(true);
    }
  }

  toggleRenderMode(): RenderMode {
    const next: RenderMode = this.renderMode === '3d' ? 'wireframe' : '3d';
    this.setRenderMode(next);
    return this.renderMode;
  }

  setTheme(theme: VisualThemeMode): void {
    this.theme = theme;
    this.viewportThree?.setTheme(theme);
    this.backgroundColor = theme === 'cyber' ? '#0c131d' : '#17141a';
    this.wireframeColor = theme === 'cyber' ? '#38d9c0' : '#eab354';
    this.textColor = this.wireframeColor;
  }

  /**
   * Render atmospheric 3D hero corridor behind Loading, Title, and Town screens
   */
  renderBackdrop(): void {
    if (this.viewportThree && this.renderMode === '3d') {
      this.viewportThree.setCombatState(false);
      this.viewportThree.renderBackdrop();
    }
  }

  /**
   * Clear the 2D canvas
   */
  clear(): void {
    this.ctx.fillStyle = this.backgroundColor;
    this.ctx.fillRect(0, 0, this.width, this.height);
  }

  /**
   * Render the dungeon view (3D stylized or classic wireframe) + HUD minimap
   */
  renderDungeon(dungeon: any, party: any): void {
    if (this.renderMode === '3d' && this.viewportThree) {
      this.viewportThree.setCombatState(false);
      this.viewportThree.renderDungeon(dungeon);
    } else if (dungeon && dungeon.getViewingInfo) {
      this.viewport3D.render(dungeon, party);
    } else {
      this.renderBasicDungeon();
    }

    this.renderHudMinimap(dungeon);
  }

  /**
   * Render live 3D combat scene directly in the dungeon corridor
   */
  renderCombat(dungeon: any = null, enemies: any[] = []): void {
    if (this.renderMode === '3d' && this.viewportThree) {
      this.viewportThree.setCombatState(true, enemies);
      if (dungeon && dungeon.currentFloorData) {
        this.viewportThree.renderDungeon(dungeon);
      } else {
        this.viewportThree.renderBackdrop();
      }
      return;
    }

    // Wireframe fallback
    this.clear();
  }

  renderHudMinimap(dungeon: any): void {
    if (!dungeon || !dungeon.currentFloorData) return;

    const miniCanvas = document.getElementById('minimap-canvas') as HTMLCanvasElement | null;
    if (miniCanvas) {
      this.miniMapRenderer.renderStylized(miniCanvas, dungeon, this.theme, false);
    }

    const automapOverlay = document.getElementById('automap-overlay');
    if (automapOverlay && automapOverlay.style.display !== 'none') {
      const fullCanvas = document.getElementById('automap-canvas') as HTMLCanvasElement | null;
      if (fullCanvas) {
        this.miniMapRenderer.renderStylized(fullCanvas, dungeon, this.theme, true);
      }
    }
  }

  raycastInteractable(clientX: number, clientY: number): DungeonRaycastHit | null {
    if (this.renderMode !== '3d' || !this.viewportThree) return null;
    return this.viewportThree.raycastInteractable(clientX, clientY);
  }

  triggerBump(direction: 'forward' | 'backward' = 'forward'): void {
    this.viewportThree?.triggerBump(direction);
  }

  triggerCameraShake(intensity: number = 0.16): void {
    this.viewportThree?.triggerCameraShake(intensity);
  }

  triggerCombatEnemyAttack(index: number = 0): void {
    this.viewportThree?.triggerCombatEnemyAttack(index);
  }

  triggerCombatEnemyHit(index: number = 0): void {
    this.viewportThree?.triggerCombatEnemyHit(index);
  }

  triggerCombatEnemyDeath(index: number = 0): void {
    this.viewportThree?.triggerCombatEnemyDeath(index);
  }

  getPrimaryEnemyScreenPosition(): { x: number; y: number } {
    if (this.viewportThree) {
      return this.viewportThree.getPrimaryEnemyScreenPosition();
    }
    return { x: window.innerWidth * 0.5, y: window.innerHeight * 0.4 };
  }

  renderBasicDungeon(): void {
    this.clear();
  }

  renderCharacterCreation(): void {
    this.renderBackdrop();
  }

  renderDefaultScreen(): void {
    this.renderBackdrop();
  }

  renderText(text: string, x: number, y: number, font: string | null = null): void {
    this.ctx.fillStyle = this.textColor;
    this.ctx.font = font || this.font;
    this.ctx.fillText(text, x, y);
  }

  drawLine(x1: number, y1: number, x2: number, y2: number, color: string | null = null): void {
    this.ctx.strokeStyle = color || this.wireframeColor;
    this.ctx.beginPath();
    this.ctx.moveTo(x1, y1);
    this.ctx.lineTo(x2, y2);
    this.ctx.stroke();
  }

  drawRect(
    x: number,
    y: number,
    width: number,
    height: number,
    filled: boolean = false,
    color: string | null = null
  ): void {
    this.ctx.strokeStyle = color || this.wireframeColor;
    this.ctx.fillStyle = color || this.wireframeColor;
    if (filled) {
      this.ctx.fillRect(x, y, width, height);
    } else {
      this.ctx.strokeRect(x, y, width, height);
    }
  }

  /**
   * Resize both 2D wireframe canvas and Three.js WebGL viewport cleanly
   */
  setSize(width: number, height: number): void {
    const safeW = Math.max(Math.floor(width || window.innerWidth), 320);
    const safeH = Math.max(Math.floor(height || window.innerHeight), 240);
    this.width = safeW;
    this.height = safeH;
    this.canvas.width = safeW;
    this.canvas.height = safeH;
    this.viewport3D.setSize(safeW, safeH);
    this.viewportThree?.setSize(safeW, safeH);
  }
}
