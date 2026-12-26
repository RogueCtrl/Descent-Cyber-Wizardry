import { CharacterUI } from './CharacterUI.ts';
import { TextManager } from '../utils/TextManager.ts';
import { Modal } from '../utils/Modal.ts';
import { Helpers } from '../utils/Helpers.ts';
import { TerminologyUtils } from '../data/terminology.ts';
import { MonsterPortraitRenderer } from './MonsterPortraitRenderer.ts';
import { Random } from '../utils/Random.ts';
import { Storage } from '../utils/Storage.ts';
import { EventSystem } from '../core/EventSystem.ts';
import { GameState } from '../core/GameState.ts';
import { deathSystem } from '../game/DeathSystem.ts';
import { restSystem } from '../game/RestSystem.ts';
import type { CharacterData } from '../types/index.ts';

/**
 * User Interface Manager
 * Handles all UI interactions and display updates
 */
export class UI {
  gameState!: GameState | null;
  engine: any;
  eventSystem: EventSystem;
  isInitialized: boolean;
  partyDisplay: HTMLElement | null;
  messageLog: HTMLElement | null;
  controlButtons: Record<string, any>;
  modals: Record<string, any>;
  messages: { text: string; type: string }[];
  maxMessages: number;
  characterUI: CharacterUI;
  townModal: any;
  templeModal: any;
  tradingPostModal: any;
  trainingModal: any;
  postCombatModal: any;
  treasureModal: any;
  strikeTeamModal: any;
  deleteConfirmModal: any;
  rosterModal: any;
  rosterModeChangeCallback!: (() => void) | null;
  characterDetailModal: any;
  lostAgentsModal: any;
  lostAgentsModeChangeCallback!: (() => void) | null;
  deleteCharacterModal: any;
  playerCheckTimeout!: ReturnType<typeof setTimeout> | null;
  portraitRenderer!: MonsterPortraitRenderer | null;
  monsterTurnTimeout!: ReturnType<typeof setTimeout> | null;
  deathModal: any;
  dungeonEntranceOrigin!: string | null;
  postCombatReturn!: boolean;
  dungeonEntranceModal: any;
  dungeonCasualtyModal: any;
  _combatKeydownHandler: ((e: KeyboardEvent) => void) | null = null;
  _titleListenersBound: boolean = false;

  constructor(eventSystem: EventSystem) {
    this.eventSystem = eventSystem;
    this.engine = null;
    this.isInitialized = false;

    // UI Elements
    this.partyDisplay = null;
    this.messageLog = null;
    this.controlButtons = {};
    this.modals = {};

    this.messages = [];
    this.maxMessages = 50;

    // Character UI
    this.characterUI = new CharacterUI(eventSystem);

    // Town Modal
    this.townModal = null;

    // Temple / Restoration Center Modal
    this.templeModal = null;

    // Trading Post Modal
    this.tradingPostModal = null;

    // Training Grounds Modal
    this.trainingModal = null;

    // Post-Combat Results Modal
    this.postCombatModal = null;

    // Treasure Modal
    this.treasureModal = null;

    // Strike Team Management Modal
    this.strikeTeamModal = null;

    this.initialize();
  }

  setEngine(engine: any) {
    this.engine = engine;
    this.characterUI.engine = engine;
  }

  /**
   * Initialize UI elements and event listeners
   */
  initialize() {
    try {
      // Get UI elements
      this.partyDisplay = document.getElementById('party-display');
      this.messageLog = document.getElementById('message-log');

      // Get control buttons
      this.controlButtons = {
        moveForward: document.getElementById('move-forward'),
        moveBackward: document.getElementById('move-backward'),
        turnLeft: document.getElementById('turn-left'),
        turnRight: document.getElementById('turn-right'),
        castSpell: document.getElementById('cast-spell'),
        useItem: document.getElementById('use-item'),
        rest: document.getElementById('rest'),
        search: document.getElementById('search'),
        camp: document.getElementById('camp'),
        openDoor: document.getElementById('open-door'),
      };

      // Apply TextManager to existing UI elements
      this.applyGlobalTextManager();

      this.setupEventListeners();
      this.isInitialized = true;

      console.log('UI initialized successfully');
    } catch (error: any) {
      console.error('Failed to initialize UI:', error);
    }
  }

  /**
   * Apply TextManager to global UI elements with data-text-key attributes
   */
  applyGlobalTextManager() {
    if (typeof TextManager === 'undefined') {
      console.warn('TextManager not available during UI initialization');
      return;
    }

    // Apply TextManager to all elements with data-text-key attributes
    const textElements = document.querySelectorAll('[data-text-key]');
    textElements.forEach((element) => {
      const textKey = element.getAttribute('data-text-key');
      if (textKey) {
        TextManager.applyToElement(element as HTMLElement, textKey);
      }
    });

    console.log(`Applied TextManager to ${textElements.length} elements`);
  }

  /**
   * Set up event listeners for UI elements
   */
  setupEventListeners() {
    // Movement controls are handled by Engine.js to prevent duplicate event listeners

    // Action controls
    if (this.controlButtons.castSpell) {
      this.controlButtons.castSpell.addEventListener('click', () => {
        this.eventSystem.emit('player-action', 'cast-spell');
      });
    }

    if (this.controlButtons.useItem) {
      this.controlButtons.useItem.addEventListener('click', () => {
        this.eventSystem.emit('player-action', 'use-item');
      });
    }

    if (this.controlButtons.rest) {
      this.controlButtons.rest.addEventListener('click', () => {
        this.eventSystem.emit('player-action', 'rest');
      });
    }

    if (this.controlButtons.search) {
      this.controlButtons.search.addEventListener('click', () => {
        this.eventSystem.emit('player-action', 'search');
      });
    }

    if (this.controlButtons.camp) {
      this.controlButtons.camp.addEventListener('click', () => {
        this.eventSystem.emit('player-action', 'camp');
      });
    }

    if (this.controlButtons.openDoor) {
      this.controlButtons.openDoor.addEventListener('click', () => {
        const action = this.controlButtons.openDoor.dataset.action || 'open-door';
        this.eventSystem.emit('player-action', action);
      });
    }

    // Audio controls
    const audioToggle = document.getElementById('toggle-audio');
    if (audioToggle) {
      audioToggle.addEventListener('click', () => {
        this.toggleAudio();
      });
    }

    // Modern HUD Quick Tools
    const hudThemeToggle = document.getElementById('hud-theme-toggle');
    if (hudThemeToggle) {
      hudThemeToggle.addEventListener('click', () => {
        this.toggleTerminologyMode();
      });
    }

    const hudRenderToggle = document.getElementById('hud-render-toggle');
    if (hudRenderToggle) {
      hudRenderToggle.addEventListener('click', () => {
        if (this.engine?.renderer) {
          const nextMode = this.engine.renderer.toggleRenderMode();
          const label = document.getElementById('hud-render-label');
          if (label) label.textContent = nextMode === '3d' ? '3D' : 'Wire';
          this.addMessage(
            nextMode === '3d'
              ? 'Switched to Stylized 3D Viewport'
              : 'Switched to Classic Wireframe Mode',
            'system'
          );
          if (this.engine.dungeon) {
            this.engine.updateDungeonView();
          }
        }
      });
    }

    const hudMapToggle = document.getElementById('hud-map-toggle');
    if (hudMapToggle) {
      hudMapToggle.addEventListener('click', () => this.toggleAutomap());
    }

    const minimapCard = document.getElementById('hud-minimap-card');
    if (minimapCard) {
      minimapCard.addEventListener('click', () => this.toggleAutomap());
    }

    const automapClose = document.getElementById('automap-close');
    if (automapClose) {
      automapClose.addEventListener('click', () => this.closeAutomap());
    }

    const automapOverlay = document.getElementById('automap-overlay');
    if (automapOverlay) {
      automapOverlay.addEventListener('click', (e) => {
        if (e.target === automapOverlay) this.closeAutomap();
      });
    }

    const hudTownBtn = document.getElementById('hud-town-btn');
    if (hudTownBtn) {
      hudTownBtn.addEventListener('click', () => {
        this.showGameMenu();
      });
    }

    const hudLogExpand = document.getElementById('hud-log-expand');
    if (hudLogExpand) {
      hudLogExpand.addEventListener('click', () => this.toggleLogExpanded());
    }

    const contextualPrompt = document.getElementById('contextual-prompt');
    if (contextualPrompt) {
      contextualPrompt.addEventListener('click', () => {
        this.eventSystem.emit('player-action', 'action');
      });
    }

    this.refreshThemeControls();

    // Keyboard controls
    this.eventSystem.on('keydown', (event: KeyboardEvent) => {
      this.handleKeydown(event);
    });

    // Message system
    this.eventSystem.on('show-message', (data: { text: string; type?: string }) => {
      this.addMessage(data.text, data.type);
    });

    // Combat ended event
    this.eventSystem.on(
      'combat-ended',
      (data: { rewards: any; disconnectedCharacters?: any[] }) => {
        this.showPostCombatResults(data.rewards, data.disconnectedCharacters || []);
      }
    );

    // Party defeated event
    this.eventSystem.on(
      'party-defeated',
      async (data: {
        disconnectedCharacters?: any[];
        casualties?: any[];
        totalDefeat?: boolean;
      }) => {
        const hasDisconnectedCharacters = (data.disconnectedCharacters || []).length > 0;
        const hasCasualties = (data.casualties || []).length > 0;

        if (data.totalDefeat || (!hasDisconnectedCharacters && hasCasualties)) {
          await this.showTotalPartyKillScreen(data.casualties || []);
        } else if (hasDisconnectedCharacters) {
          await this.showDefeatWithDisconnectScreen(
            data.casualties || [],
            data.disconnectedCharacters || []
          );
        } else {
          await this.showPartyDeathScreen(data.casualties || [], data.disconnectedCharacters || []);
        }
      }
    );

    // Character updated event (for real-time HP updates)
    this.eventSystem.on('character-updated', (_data: { character: CharacterData }) => {
      this.refreshCombatDisplay();
      if (this.engine?.party) {
        this.updatePartyDisplay(this.engine.party);
      }
    });
  }

  /**
   * Handle global keyboard shortcuts (safe when typing in input fields)
   */
  handleKeydown(event: KeyboardEvent) {
    const target = event.target as HTMLElement | null;
    if (
      target &&
      (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)
    ) {
      return;
    }

    const automapOverlay = document.getElementById('automap-overlay');
    if (automapOverlay && automapOverlay.style.display !== 'none' && event.key === 'Escape') {
      event.preventDefault();
      this.closeAutomap();
      return;
    }

    switch (event.key) {
      case ' ':
        if (this.gameState?.isState('playing')) {
          event.preventDefault();
          this.eventSystem.emit('player-action', 'action');
        }
        break;

      case 'Escape':
        if (this.gameState?.isState('playing')) {
          event.preventDefault();
          if (this.modals.gameMenu) {
            this.hideGameMenu();
          } else {
            this.showGameMenu();
          }
        }
        break;
    }
  }

  /**
   * Show the sleek 3D-backed Title / Launch Screen
   */
  showTitleScreen(party: any = null) {
    const titleEl = document.getElementById('title-screen');
    if (!titleEl) return;

    this.bindTitleScreenListeners();

    const activeParty = party || this.engine?.party;
    const hasParty = Boolean(activeParty && activeParty.size > 0 && !activeParty._isTemporary);
    const continueWrap = document.getElementById('title-continue-wrap');
    const continueMeta = document.getElementById('title-continue-meta');
    const quickDiveLabel = document.getElementById('title-quick-dive-label');

    if (continueWrap) {
      continueWrap.style.display = hasParty ? 'block' : 'none';
    }
    if (hasParty && continueMeta) {
      const alive = activeParty.aliveMembers?.length ?? activeParty.size;
      continueMeta.textContent = `${activeParty.name || 'Expedition'} · ${alive}/${activeParty.size} Ready`;
    }
    if (quickDiveLabel) {
      quickDiveLabel.textContent = hasParty ? 'New Quick Dive' : 'Quick Dive';
    }

    this.refreshThemeControls();
    titleEl.style.display = 'flex';
  }

  hideTitleScreen() {
    const titleEl = document.getElementById('title-screen');
    if (titleEl) {
      titleEl.style.display = 'none';
    }
  }

  bindTitleScreenListeners() {
    if (this._titleListenersBound) return;
    this._titleListenersBound = true;

    const cyberBtn = document.getElementById('title-mode-cyber');
    const classicBtn = document.getElementById('title-mode-classic');
    const continueBtn = document.getElementById('title-continue-btn');
    const quickDiveBtn = document.getElementById('title-quick-dive-btn');
    const townBtn = document.getElementById('title-town-btn');
    const audioBtn = document.getElementById('title-audio-btn');
    const nameInput = document.getElementById('title-party-name') as HTMLInputElement | null;

    cyberBtn?.addEventListener('click', () => {
      if (!TextManager.isCyberMode()) {
        TextManager.updateMode('cyber');
      }
      this.refreshThemeControls();
    });

    classicBtn?.addEventListener('click', () => {
      if (TextManager.isCyberMode()) {
        TextManager.updateMode('classic');
      }
      this.refreshThemeControls();
    });

    continueBtn?.addEventListener('click', () => {
      this.engine?.continueFromTitle();
    });

    quickDiveBtn?.addEventListener('click', () => {
      this.engine?.startQuickDiveFromTitle(nameInput?.value || '');
    });

    nameInput?.addEventListener('keydown', (e: KeyboardEvent) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        this.engine?.startQuickDiveFromTitle(nameInput.value || '');
      }
    });

    townBtn?.addEventListener('click', () => {
      this.engine?.enterTownFromTitle();
    });

    audioBtn?.addEventListener('click', () => {
      this.toggleAudio();
      if (audioBtn && this.engine?.audioManager) {
        audioBtn.textContent = this.engine.audioManager.isEnabled ? 'Audio: On' : 'Audio: Off';
      }
    });
  }

  /**
   * Sync Title Screen, Top Bar, and Town theme toggle indicators with TextManager.mode
   */
  refreshThemeControls() {
    const isCyber = TextManager.isCyberMode();

    const hudThemeLabel = document.getElementById('hud-theme-label');
    if (hudThemeLabel) {
      hudThemeLabel.textContent = isCyber ? 'Cyber' : 'Fantasy';
    }

    const titleCyber = document.getElementById('title-mode-cyber');
    const titleClassic = document.getElementById('title-mode-classic');
    titleCyber?.classList.toggle('active', isCyber);
    titleClassic?.classList.toggle('active', !isCyber);

    const tagline = document.getElementById('title-tagline');
    if (tagline) {
      tagline.textContent = isCyber
        ? 'Cyber Wizardry — Tactical Vault Crawler'
        : 'Wizardry Chronicles — Stylized Ruins Crawler';
    }

    const nameInput = document.getElementById('title-party-name') as HTMLInputElement | null;
    if (nameInput) {
      nameInput.placeholder = isCyber
        ? 'Name your Strike Team (optional)...'
        : 'Name your Adventuring Party (optional)...';
    }

    const townThemeLabel = document.getElementById('town-theme-label');
    if (townThemeLabel) {
      townThemeLabel.textContent = isCyber ? 'Mode: Cyber Vault' : 'Mode: Classic Ruins';
    }
  }

  /**
   * Update the top floating compass, depth badge, coordinates, and automap title
   */
  updateLocationHud(dungeon: any) {
    if (!dungeon) return;

    const floorVal = document.getElementById('hud-floor-value');
    if (floorVal) floorVal.textContent = String(dungeon.currentFloor || 1);

    const coordsEl = document.getElementById('hud-coords');
    if (coordsEl) coordsEl.textContent = `${dungeon.playerX}, ${dungeon.playerY}`;

    const dir = dungeon.playerDirection ?? 0;
    document.querySelectorAll('#hud-location .compass-dir').forEach((el) => {
      const d = parseInt(el.getAttribute('data-dir') || '-1', 10);
      el.classList.toggle('active', d === dir);
    });

    const automapTitle = document.getElementById('automap-title');
    if (automapTitle) {
      const prefix = TextManager.isCyberMode() ? 'Sector' : 'Floor';
      automapTitle.textContent = `${prefix} ${dungeon.currentFloor || 1} — Cartography`;
    }
  }

  toggleAutomap() {
    const overlay = document.getElementById('automap-overlay');
    if (!overlay) return;
    const willOpen = overlay.style.display === 'none' || !overlay.style.display;
    overlay.style.display = willOpen ? 'grid' : 'none';
    if (willOpen && this.engine?.renderer && this.engine?.dungeon) {
      this.engine.renderer.renderHudMinimap(this.engine.dungeon);
    }
  }

  closeAutomap() {
    const overlay = document.getElementById('automap-overlay');
    if (overlay) overlay.style.display = 'none';
  }

  toggleLogExpanded() {
    const shell = document.getElementById('hud-log-shell');
    const btn = document.getElementById('hud-log-expand');
    if (!shell) return;
    const expanded = shell.classList.toggle('expanded');
    if (btn) {
      btn.innerHTML = `${expanded ? 'Collapse' : 'Expand'} <span class="kbd-hint">L</span>`;
    }
  }

  /**
   * Spawn a floating 3D-projected damage or status popup over the combat viewport
   */
  spawnDamagePopup(
    text: string,
    variant: 'damage' | 'crit' | 'miss' | 'heal' | 'enemy-hit' = 'damage'
  ) {
    const layer = document.getElementById('combat-fx-layer');
    if (!layer) return;

    const pos = this.engine?.renderer?.getPrimaryEnemyScreenPosition() || {
      x: window.innerWidth * 0.5,
      y: window.innerHeight * 0.42,
    };

    const el = document.createElement('div');
    const jitterX = (Math.random() - 0.5) * 64;
    const jitterY = (Math.random() - 0.5) * 28;
    const variantClass =
      variant === 'crit'
        ? 'is-crit'
        : variant === 'miss'
          ? 'is-miss'
          : variant === 'heal'
            ? 'is-heal'
            : variant === 'enemy-hit'
              ? 'is-enemy-hit'
              : '';
    el.className = `dmg-popup ${variantClass}`.trim();
    el.textContent = text;
    el.style.left = `${(variant === 'enemy-hit' ? window.innerWidth * 0.5 : pos.x) + jitterX}px`;
    el.style.top = `${(variant === 'enemy-hit' ? window.innerHeight * 0.72 : pos.y) + jitterY}px`;
    layer.appendChild(el);

    setTimeout(() => {
      el.remove();
    }, 980);
  }

  getClassGlyph(className: string): string {
    const map: Record<string, string> = {
      fighter: '⚔',
      mage: '✦',
      priest: '✚',
      thief: '◈',
      bishop: '✧',
      samurai: '⚔',
      lord: '♛',
      ninja: '❖',
    };
    return map[(className || '').toLowerCase()] || '◈';
  }

  /**
   * Update the tactile bottom-center Party Dock
   */
  updatePartyDisplay(party: any) {
    if (!this.partyDisplay) return;

    this.partyDisplay.innerHTML = '';

    if (!party || party.size === 0) {
      this.partyDisplay.innerHTML = `
        <div class="no-party">
          <span>No active heroes</span>
          <button id="create-character-btn" class="btn-primary" type="button">Recruit Hero</button>
        </div>
      `;

      const createBtn = this.partyDisplay.querySelector('#create-character-btn');
      if (createBtn) {
        createBtn.addEventListener('click', () => {
          if (this.engine?.gameState?.setState) {
            const transitioned = this.engine.gameState.setState('character-creation');
            if (!transitioned) {
              this.showCharacterCreation();
            }
          } else {
            this.showCharacterCreation();
          }
        });
      }
      return;
    }

    const activeActor = this.engine?.combatInterface?.combat?.isActive
      ? this.engine.combatInterface.combat.getCurrentActor()?.combatant
      : null;

    if (party.members && Array.isArray(party.members)) {
      party.members.forEach((character: CharacterData, index: number) => {
        const isDead =
          character.status === 'DEAD' ||
          character.status === 'ASHES' ||
          character.status === 'LOST' ||
          (character.currentHP ?? 1) <= 0;
        const isActiveTurn = activeActor && activeActor.id === character.id;
        const isLeader = party.currentLeader === character;

        const characterElement = document.createElement('div');
        characterElement.className = [
          'character-summary',
          isLeader ? 'leader' : '',
          isActiveTurn ? 'active-turn' : '',
          isDead ? 'is-dead' : '',
        ]
          .filter(Boolean)
          .join(' ');
        characterElement.dataset.characterId = character.id;
        characterElement.title = 'Click to inspect character sheet';

        const hpPercentage = Math.max(
          0,
          Math.min(
            100,
            Math.round(((character.currentHP || 0) / Math.max(1, character.maxHP || 1)) * 100)
          )
        );
        const hpBarClass =
          hpPercentage > 55 ? 'healthy' : hpPercentage > 25 ? 'wounded' : 'critical';

        const classLabel = TextManager.getText(
          `class_${(character.class || '').toLowerCase()}`,
          character.class || 'Adventurer'
        );
        const rowLabel = index < 3 ? 'FRT' : 'BCK';

        characterElement.innerHTML = `
          <div class="character-header">
            <div class="character-identity">
              <span class="class-emblem" aria-hidden="true">${this.getClassGlyph(character.class)}</span>
              <div class="character-name">${character.name}</div>
            </div>
            <div class="character-level">L${character.level || 1}</div>
          </div>
          <div class="character-race-class">${classLabel}</div>
          <div class="character-hp">
            <div class="hp-bar-container">
              <div class="hp-bar ${hpBarClass}" style="width: ${hpPercentage}%"></div>
            </div>
            <div class="hp-meta-row">
              <span class="hp-text">${character.currentHP}/${character.maxHP}</span>
              <span class="row-badge">${rowLabel}</span>
            </div>
          </div>
          <div class="character-status ${(character.status || 'ok').toLowerCase()}">${character.status || 'OK'}</div>
        `;

        characterElement.addEventListener('click', () => {
          this.selectCharacter(character.id);
          this.viewCharacter(character.id);
        });

        this.partyDisplay!.appendChild(characterElement);
      });
    }

    this.updatePartyNameDisplay(party);
  }

  /**
   * Update party name display in the Strike Team Manifest
   */
  updatePartyNameDisplay(party: any) {
    const partyNameDisplay = document.querySelector('.party-name-display');
    if (partyNameDisplay) {
      const partyName = party ? party.name || 'Unnamed Party' : 'No Active Party';
      partyNameDisplay.innerHTML = `<span data-text-key="party">Strike Team</span>: ${partyName}`;

      if (typeof TextManager !== 'undefined') {
        const textElement = partyNameDisplay.querySelector('[data-text-key="party"]');
        if (textElement) {
          TextManager.applyToElement(textElement as HTMLElement, 'party');
        }
      }
    }
  }

  /**
   * Select a character as the current leader
   */
  selectCharacter(characterId: string) {
    this.partyDisplay?.querySelectorAll('.character-summary').forEach((el: Element) => {
      el.classList.remove('leader');
    });

    const characterElement = this.partyDisplay?.querySelector(
      `[data-character-id="${characterId}"]`
    );
    if (characterElement) {
      characterElement.classList.add('leader');
    }

    this.eventSystem.emit('party-leader-change', characterId);
  }

  /**
   * Open the real Character Detail Sheet modal when clicking a party card
   */
  viewCharacter(characterId: string) {
    if (typeof this.showCharacterDetails === 'function') {
      this.showCharacterDetails(characterId);
    }
  }

  /**
   * Open Strike Team / Party Management modal
   */
  showPartyManagement() {
    this.showStrikeTeamManagement();
  }

  /**
   * Show redesigned responsive Tunic x Vaporum Town Hub over the live 3D corridor
   */
  async showTown(party = null) {
    this.hideTown();

    const partyObj = party || (this.engine?.party ?? null);
    const hasActiveParty = Boolean(partyObj && partyObj.size > 0);
    const isCyber = TextManager.isCyberMode();
    let lastSaveText = 'Ready';
    let charStats: Record<string, any> | null = null;
    let hasCamps = false;
    let campingCount = 0;

    try {
      charStats = await Storage.getCharacterStatistics();
      const [allParties, campingParties] = await Promise.all([
        Storage.loadAllParties(),
        Storage.getCampingParties(),
      ]);
      campingCount = Array.isArray(campingParties) ? campingParties.length : 0;
      const nonEmptyParties = Array.isArray(allParties)
        ? allParties.filter((p: any) => {
            const count =
              p.memberCount ??
              (Array.isArray(p.memberIds) ? p.memberIds.length : 0) ??
              (Array.isArray(p.members) ? p.members.length : 0);
            return Boolean(p.campId || p.isLost || count > 0);
          })
        : [];
      hasCamps = campingCount > 0 || nonEmptyParties.length > 0;
    } catch (error: any) {
      console.error('Error fetching stats/camps for town:', error);
    }

    if (charStats && charStats.lastModified) {
      const date = new Date(charStats.lastModified);
      lastSaveText = date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    }

    // Determine whether active party needs Temple care (wounded, ailments, or fallen)
    let needsCareCount = 0;
    if (hasActiveParty && Array.isArray(partyObj.members)) {
      needsCareCount = partyObj.members.filter((m: any) => {
        const st = String(m.status || 'ok').toLowerCase();
        return !m.isAlive || st !== 'ok' || (m.currentHP ?? 0) < (m.maxHP ?? 1);
      }).length;
    }

    const squadStripHTML = hasActiveParty
      ? `
        <div class="town-squad-strip">
          <div class="town-squad-strip-head">
            <div class="town-squad-title">
              <strong>${partyObj.name || (isCyber ? 'Active Strike Team' : 'Active Party')}</strong>
              <span class="town-squad-pill">${partyObj.aliveMembers.length}/${partyObj.size} Ready</span>
              <span class="town-squad-pill pill-gold">${partyObj.gold ?? 0}G</span>
              ${needsCareCount > 0 ? `<span class="town-squad-pill pill-warn">${needsCareCount} Need Care</span>` : ''}
            </div>
            <span class="town-hero-meta">${isCyber ? 'Select an agent to inspect loadout' : 'Select a hero to inspect sheet'}</span>
          </div>
          <div class="town-squad-members">
            ${partyObj.members
              .map((member: any) => {
                const maxHP = Math.max(1, member.maxHP || 1);
                const curHP = Math.max(0, member.currentHP ?? 0);
                const pct = Math.min(100, Math.round((curHP / maxHP) * 100));
                const hpClass = pct <= 25 ? 'hp-crit' : pct <= 60 ? 'hp-warn' : '';
                const st = String(member.status || 'ok').toUpperCase();
                const classLabel = TextManager.getText(
                  `class_${String(member.class || 'fighter').toLowerCase()}`,
                  member.class || 'Fighter'
                );
                return `
                  <button type="button" class="town-hero-chip" data-character-id="${member.id}">
                    <div class="town-hero-chip-top">
                      <div class="town-hero-identity">
                        <span class="town-hero-glyph">${this.getClassIcon(member.class)}</span>
                        <span class="town-hero-name">${member.name}</span>
                      </div>
                      <span class="town-hero-meta">Lv.${member.level || 1}</span>
                    </div>
                    <div class="town-hero-meta">${classLabel}${st !== 'OK' ? ` · ${st}` : ''}</div>
                    <div class="town-hero-hp-row">
                      <div class="town-hero-hp-track">
                        <div class="town-hero-hp-fill ${hpClass}" style="width: ${pct}%"></div>
                      </div>
                      <span class="town-hero-hp-num">${curHP}/${maxHP}</span>
                    </div>
                  </button>
                `;
              })
              .join('')}
          </div>
        </div>
      `
      : `
        <div class="town-squad-strip">
          <div class="town-empty-squad">
            <div class="town-empty-copy">
              <strong>${isCyber ? 'No Active Strike Team Loaded' : 'No Active Party in Town'}</strong>
              <p>${
                hasCamps
                  ? isCyber
                    ? `${campingCount > 0 ? `${campingCount} camped team(s) waiting in the network.` : 'Saved strike teams available.'} Resume an expedition or assemble a fresh squad.`
                    : `${campingCount > 0 ? `${campingCount} camped party waiting in the dungeon.` : 'Saved parties available.'} Resume an expedition or recruit a new company.`
                  : isCyber
                    ? 'Assemble a quick 4-agent squad or initialize custom agents in AgentOps.'
                    : 'Recruit a quick 4-hero party or create custom adventurers at the Training Grounds.'
              }</p>
            </div>
            <div class="town-empty-actions">
              ${
                hasCamps
                  ? `<button id="town-quick-resume-btn" class="btn-primary" type="button">${isCyber ? 'Resume Camped Team' : 'Resume Camped Party'}</button>`
                  : ''
              }
              <button id="town-quick-recruit-btn" class="${hasCamps ? 'btn-secondary' : 'btn-primary'}" type="button">
                ${isCyber ? 'Quick Assemble 4-Agent Squad' : 'Quick Recruit 4-Hero Party'}
              </button>
              <button id="town-create-hero-btn" class="btn-secondary" type="button">
                ${isCyber ? 'Initialize Custom Agent' : 'Create Custom Hero'}
              </button>
            </div>
          </div>
        </div>
      `;

    const townContent = `
      <div class="town-menu">
        <div class="town-header-bar">
          <div class="town-header-copy">
            <span class="town-kicker">${isCyber ? 'TACTICAL SANCTUARY' : 'SAFE HAVEN'}</span>
            <h2 data-text-key="town">${TextManager.getText('town', 'Town Hub')}</h2>
            <p class="town-subtitle" data-text-key="town_description">${TextManager.getText('town_description', 'Prepare your squad, acquire gear, and descend into the labyrinth.')}</p>
          </div>
          <div class="town-header-actions">
            <button id="terminology-mode-toggle" class="btn-secondary" type="button">
              <span id="town-theme-label">${isCyber ? 'Mode: Cyber Vault' : 'Mode: Classic Ruins'}</span>
            </button>
            <button id="town-return-title-btn" class="btn-ghost" type="button">
              Title Screen
            </button>
          </div>
        </div>

        ${squadStripHTML}

        <div class="town-grid-container">
          <!-- Primary Hero Action: Enter Dungeon -->
          <div class="town-card town-card-hero ${hasActiveParty ? '' : 'disabled'}" id="dungeon-entrance-btn">
            <div class="town-card-top">
              <div class="town-card-glyph">❖</div>
              <span class="town-card-tag">${hasActiveParty ? 'Expedition Ready' : 'Party Required'}</span>
            </div>
            <div class="town-card-body">
              <h3 data-text-key="dungeon_entrance">${TextManager.getText('dungeon_entrance', 'Dungeon Entrance')}</h3>
              <p data-text-key="dungeon_entrance_flavor">${TextManager.getText('dungeon_entrance_flavor', 'Descend into the persistent 3D labyrinth.')}</p>
            </div>
            <div class="town-card-cta">
              ${hasActiveParty ? (isCyber ? 'Deploy into Sector 1 →' : 'Descend into Ruins →') : 'Assemble a Party First'}
            </div>
          </div>

          <!-- Primary Hero Action: Training Grounds -->
          <div class="town-card town-card-hero" id="training-grounds-btn">
            <div class="town-card-top">
              <div class="town-card-glyph">⚔</div>
              <span class="town-card-tag">Roster &amp; Recruitment</span>
            </div>
            <div class="town-card-body">
              <h3 data-text-key="training_grounds">${TextManager.getText('training_grounds', 'Training Grounds')}</h3>
              <p data-text-key="training_grounds_flavor">${TextManager.getText('training_grounds_flavor', 'Recruit heroes, inspect stats, and build your squad.')}</p>
            </div>
            <div class="town-card-cta" data-text-key="initialize_agent">
              ${TextManager.getText('initialize_agent', 'Manage Heroes')} →
            </div>
          </div>

          <!-- Trading Post -->
          <div class="town-card ${hasActiveParty ? '' : 'disabled'}" id="trading-post-btn">
            <div class="town-card-top">
              <div class="town-card-glyph">◈</div>
              <span class="town-card-tag">${partyObj?.gold ?? 0}G</span>
            </div>
            <div class="town-card-body">
              <h3 data-text-key="data_exchange">${TextManager.getText('data_exchange', 'Trading Post')}</h3>
              <p data-text-key="data_exchange_flavor">${TextManager.getText('data_exchange_flavor', 'Acquire weapons, armor, and identify mysterious relics.')}</p>
            </div>
            <div class="town-card-cta">${hasActiveParty ? 'Open Market →' : 'Party Required'}</div>
          </div>

          <!-- Temple / Restoration Center -->
          <div class="town-card ${hasActiveParty ? '' : 'disabled'}" id="temple-btn">
            <div class="town-card-top">
              <div class="town-card-glyph">✚</div>
              <span class="town-card-tag">${
                !hasActiveParty
                  ? 'Party Required'
                  : needsCareCount > 0
                    ? `${needsCareCount} Need Care`
                    : 'Rest & Recovery'
              }</span>
            </div>
            <div class="town-card-body">
              <h3 data-text-key="restoration_center">${TextManager.getText('restoration_center', 'Temple')}</h3>
              <p data-text-key="restoration_center_flavor">${TextManager.getText('restoration_center_flavor', 'Rest to recover HP/SP, cure ailments, and restore fallen heroes.')}</p>
            </div>
            <div class="town-card-cta">${hasActiveParty ? (isCyber ? 'Enter Restoration Center →' : 'Enter Sanctuary →') : 'Party Required'}</div>
          </div>

          <!-- Strike Team Manifest -->
          <div class="town-card ${hasCamps ? '' : 'disabled'}" id="strike-team-management-btn">
            <div class="town-card-top">
              <div class="town-card-glyph">⚑</div>
              <span class="town-card-tag">${campingCount > 0 ? `${campingCount} Camped` : 'Saved Expeditions'}</span>
            </div>
            <div class="town-card-body">
              <h3 data-text-key="party_management">${TextManager.getText('party_management', 'Party Management')}</h3>
              <p data-text-key="party_management_flavor">${TextManager.getText('party_management_flavor', 'Resume camped expeditions or review fallen heroes.')}</p>
            </div>
            <div class="town-card-cta">${hasCamps ? 'Open Manifest →' : 'No Saved Camps'}</div>
          </div>
        </div>

        <div class="party-status-footer">
          <div class="status-left">
            <span class="status-label">Active Squad</span>
            <span class="status-value ${hasActiveParty ? 'status-active' : 'status-inactive'}">
              ${hasActiveParty ? `${partyObj.name} (${partyObj.aliveMembers.length}/${partyObj.size} Active)` : 'No Active Party'}
            </span>
          </div>
          <div class="status-right">
            <span class="status-label">Archive Sync</span>
            <span class="status-value">${lastSaveText}</span>
          </div>
        </div>
      </div>
    `;

    // Guard against concurrent async showTown() calls leaving duplicate modals
    this.hideTown();

    this.townModal = new Modal({
      className: 'modal town-modal',
      closeOnEscape: false,
      closeOnBackdrop: false,
    });

    this.townModal.setOnClose(() => {
      this.hideTown();
    });

    this.townModal.create(townContent);
    this.townModal.show();

    this.applyGlobalTextManager();
    this.setupTownCenterEventListeners(this.townModal.getBody());
  }

  /**
   * Set up event listeners for the Town Hub
   */
  setupTownCenterEventListeners(viewport: HTMLElement) {
    const trainingBtn = viewport.querySelector('#training-grounds-btn');
    const dungeonBtn = viewport.querySelector('#dungeon-entrance-btn');
    const tradingPostBtn = viewport.querySelector('#trading-post-btn');
    const templeBtn = viewport.querySelector('#temple-btn');
    const modeToggleBtn = viewport.querySelector('#terminology-mode-toggle');
    const titleBtn = viewport.querySelector('#town-return-title-btn');
    const quickRecruitBtn = viewport.querySelector('#town-quick-recruit-btn');
    const quickResumeBtn = viewport.querySelector('#town-quick-resume-btn');
    const createHeroBtn = viewport.querySelector('#town-create-hero-btn');

    // Interactive active hero chips open Character Detail sheet directly
    viewport.querySelectorAll('.town-hero-chip').forEach((chip: Element) => {
      chip.addEventListener('click', () => {
        if (this.engine?.audioManager) {
          this.engine.audioManager.playSoundEffect('buttonClick');
        }
        const charId = (chip as HTMLElement).dataset.characterId;
        if (charId) {
          this.showCharacterDetails(charId);
        }
      });
    });

    if (quickRecruitBtn) {
      quickRecruitBtn.addEventListener('click', async () => {
        if (this.engine?.audioManager) {
          this.engine.audioManager.playSoundEffect('buttonClick');
        }
        await this.engine?.createQuickSquadInTown?.();
      });
    }

    if (quickResumeBtn) {
      quickResumeBtn.addEventListener('click', () => {
        if (this.engine?.audioManager) {
          this.engine.audioManager.playSoundEffect('strikeTeamClick');
        }
        this.showStrikeTeamManagement();
      });
    }

    if (createHeroBtn) {
      createHeroBtn.addEventListener('click', () => {
        if (this.engine?.audioManager) {
          this.engine.audioManager.playSoundEffect('buttonClick');
        }
        this.engine?.gameState?.setState('character-creation');
      });
    }

    if (titleBtn) {
      titleBtn.addEventListener('click', () => {
        this.hideTown();
        this.engine?.gameState?.setState('title');
      });
    }

    if (trainingBtn) {
      trainingBtn.addEventListener('click', () => {
        if (this.engine?.audioManager) {
          this.engine.audioManager.playSoundEffect('trainingGroundsClick');
        }
        this.eventSystem.emit('town-location-selected', 'training-grounds');
      });
    }

    if (dungeonBtn && !dungeonBtn.classList.contains('disabled')) {
      dungeonBtn.addEventListener('click', () => {
        if (this.engine?.audioManager) {
          this.engine.audioManager.playSoundEffect('dungeonClick');
        }
        this.eventSystem.emit('town-location-selected', 'dungeon');
      });
    }

    if (tradingPostBtn && !tradingPostBtn.classList.contains('disabled')) {
      tradingPostBtn.addEventListener('click', () => {
        if (this.engine?.audioManager) {
          this.engine.audioManager.playSoundEffect('menuClick');
        }
        this.eventSystem.emit('town-location-selected', 'trading-post');
      });
    }

    if (templeBtn && !templeBtn.classList.contains('disabled')) {
      templeBtn.addEventListener('click', () => {
        if (this.engine?.audioManager) {
          this.engine.audioManager.playSoundEffect('templeClick');
        }
        this.eventSystem.emit('town-location-selected', 'temple');
      });
    }

    const strikeTeamBtn = viewport.querySelector('#strike-team-management-btn');
    if (strikeTeamBtn && !strikeTeamBtn.classList.contains('disabled')) {
      strikeTeamBtn.addEventListener('click', () => {
        if (this.engine?.audioManager) {
          this.engine.audioManager.playSoundEffect('strikeTeamClick');
        }
        this.showStrikeTeamManagement();
      });
    }

    if (modeToggleBtn) {
      modeToggleBtn.addEventListener('click', () => {
        this.toggleTerminologyMode();
        // Refresh Town Hub copy smoothly
        this.showTown(this.engine?.party ?? null);
      });
    }
  }

  /**
   * Show Temple / Restoration Center modal (Inn Rest, Sanctuary Purification, Healing & Resurrection)
   */
  showTemple(party: any = null, feedback: { text: string; isError?: boolean } | null = null) {
    const activeParty = party || this.engine?.party;
    if (!activeParty || !Array.isArray(activeParty.members) || activeParty.members.length === 0) {
      this.addMessage('An active party is required to use the sanctuary.', 'warning');
      return;
    }

    this.hideTemple();

    const isCyber = TextManager.isCyberMode();
    const innCost = restSystem.getRestCost(activeParty, 'inn');
    const templeRestCost = restSystem.getRestCost(activeParty, 'temple');
    const canAffordInn = restSystem.canAffordRest(activeParty, 'inn');
    const canAffordTempleRest = restSystem.canAffordRest(activeParty, 'temple');
    const partyGold = activeParty.gold ?? 0;

    const needsRest = activeParty.members.some((m: any) => {
      const st = String(m.status || 'ok').toLowerCase();
      return (
        m.isAlive &&
        (st !== 'ok' ||
          (m.currentHP ?? 0) < (m.maxHP ?? 1) ||
          (m.currentSP ?? 0) < (m.spellPoints ?? 0))
      );
    });

    const memberRowsHTML = activeParty.members
      .map((member: any) => {
        const st = deathSystem.normalizeStatus(member);
        const maxHP = Math.max(1, member.maxHP || 1);
        const curHP = Math.max(0, member.currentHP ?? 0);
        const isWounded = curHP < maxHP || st !== 'ok';
        const classLabel = TextManager.getText(
          `class_${String(member.class || 'fighter').toLowerCase()}`,
          member.class || 'Fighter'
        );

        let actionHTML = `<span class="status-badge status-ok">${isCyber ? 'Optimal' : 'Healthy'}</span>`;

        if (st === 'dead' || st === 'ashes' || st === 'lost') {
          const serviceKey =
            st === 'dead' ? 'resurrection' : st === 'ashes' ? 'restoration' : 'miracle';
          const cost = deathSystem.calculateRevivalCost(member, serviceKey);
          const odds = deathSystem.calculateResurrectionChance(member, serviceKey);
          const canAfford = partyGold >= cost;
          const label =
            serviceKey === 'resurrection'
              ? isCyber
                ? 'Reboot Core'
                : 'Resurrect'
              : serviceKey === 'restoration'
                ? isCyber
                  ? 'Reconstruct'
                  : 'Restore'
                : isCyber
                  ? 'Deep Recovery'
                  : 'Miracle';
          actionHTML = `
            <span class="status-badge status-${st}">${st.toUpperCase()}</span>
            <button
              type="button"
              class="btn-primary temple-service-btn"
              data-member-id="${member.id}"
              data-service="${serviceKey}"
              ${canAfford ? '' : 'disabled'}
            >
              ${label} (${cost}G · ${odds}%)
            </button>
          `;
        } else if (isWounded) {
          const healCost = deathSystem.calculateRevivalCost(member, 'healing');
          const canAfford = partyGold >= healCost;
          actionHTML = `
            <span class="status-badge status-${st === 'ok' ? 'unconscious' : st}">${st === 'ok' ? 'WOUNDED' : st.toUpperCase()}</span>
            <button
              type="button"
              class="btn-primary temple-service-btn"
              data-member-id="${member.id}"
              data-service="healing"
              ${canAfford ? '' : 'disabled'}
            >
              ${isCyber ? 'Repair & Purge' : 'Heal & Cure'} (${healCost}G)
            </button>
          `;
        }

        return `
          <div class="temple-hero-row">
            <div class="temple-hero-info">
              <div class="temple-hero-icon">${this.getClassIcon(member.class)}</div>
              <div class="temple-hero-meta">
                <span class="temple-hero-name">${member.name}</span>
                <span class="temple-hero-stats">Lv.${member.level || 1} ${classLabel} · HP ${curHP}/${maxHP}</span>
              </div>
            </div>
            <div class="temple-hero-actions">
              ${actionHTML}
            </div>
          </div>
        `;
      })
      .join('');

    const content = `
      <div class="temple-shell">
        <div class="temple-banner">
          <div>
            <strong>${activeParty.name || 'Active Squad'}</strong>
            <div class="town-hero-meta">${
              isCyber
                ? 'Full-squad recharge, status purge, and core reconstruction protocols.'
                : 'Full-party rest, wound mending, and divine resurrection rites.'
            }</div>
          </div>
          <div class="temple-gold">${partyGold}G</div>
        </div>

        ${
          feedback
            ? `<div class="temple-feedback ${feedback.isError ? 'is-error' : ''}">${feedback.text}</div>`
            : ''
        }

        <div class="temple-rest-grid">
          <div class="temple-rest-card">
            <div>
              <h4>${isCyber ? 'Bunk Recharge (Standard)' : 'Inn Quarters (Standard Rest)'}</h4>
              <p>${
                isCyber
                  ? 'Restore 100% Integrity and Energy for all operational agents. Low credit cost.'
                  : 'Restore 100% HP and Spell Points for all living heroes in warm quarters.'
              }</p>
            </div>
            <button
              type="button"
              id="temple-inn-rest-btn"
              class="btn-primary"
              ${canAffordInn && needsRest ? '' : 'disabled'}
            >
              ${needsRest ? `${isCyber ? 'Recharge Squad' : 'Rest at Inn'} (${innCost}G)` : 'Squad Fully Rested'}
            </button>
          </div>

          <div class="temple-rest-card">
            <div>
              <h4>${isCyber ? 'Sanctuary Diagnostics (Zero Wear)' : 'Sanctuary Blessing (Zero Aging)'}</h4>
              <p>${
                isCyber
                  ? 'Full squad restoration with zero chassis degradation and complete system stabilization.'
                  : 'Sacred temple rest restoring full HP and Spell Points with zero aging.'
              }</p>
            </div>
            <button
              type="button"
              id="temple-sacred-rest-btn"
              class="btn-secondary"
              ${canAffordTempleRest && needsRest ? '' : 'disabled'}
            >
              ${needsRest ? `${isCyber ? 'Run Diagnostics' : 'Sanctuary Rest'} (${templeRestCost}G)` : 'Squad Fully Rested'}
            </button>
          </div>
        </div>

        <div class="temple-roster">
          <h3>${isCyber ? 'Individual Agent Restoration' : 'Individual Healing & Resurrection'}</h3>
          ${memberRowsHTML}
        </div>

        <div class="temple-footer">
          <button type="button" id="close-temple-btn" class="btn-secondary">
            ${isCyber ? 'Return to Hub' : 'Return to Town'}
          </button>
        </div>
      </div>
    `;

    this.templeModal = new Modal({
      title: TextManager.getText('restoration_center', isCyber ? 'Restoration Center' : 'Temple'),
      className: 'modal temple-modal',
      closeOnEscape: true,
      closeOnBackdrop: true,
    });

    this.templeModal.setOnClose(() => {
      this.templeModal = null;
      if (this.engine?.gameState?.currentState === 'town') {
        this.showTown(this.engine.party);
      }
    });

    this.templeModal.create(content);
    this.templeModal.show();

    const body = this.templeModal.getBody();
    const persistPartyAndRefresh = async (msg: string, isError = false) => {
      for (const member of activeParty.members) {
        await Storage.saveCharacter(member);
      }
      await activeParty.save();
      this.updatePartyDisplay(activeParty);
      this.addMessage(msg, isError ? 'error' : 'success');
      this.showTemple(activeParty, { text: msg, isError });
    };

    body.querySelector('#temple-inn-rest-btn')?.addEventListener('click', async () => {
      if (this.engine?.audioManager) {
        this.engine.audioManager.playSoundEffect('templeClick');
      }
      const res = await restSystem.restParty(activeParty, 'inn');
      await persistPartyAndRefresh(res.message, !res.success);
    });

    body.querySelector('#temple-sacred-rest-btn')?.addEventListener('click', async () => {
      if (this.engine?.audioManager) {
        this.engine.audioManager.playSoundEffect('templeClick');
      }
      const res = await restSystem.restParty(activeParty, 'temple');
      await persistPartyAndRefresh(res.message, !res.success);
    });

    body.querySelectorAll('.temple-service-btn').forEach((btn: Element) => {
      btn.addEventListener('click', async () => {
        if (this.engine?.audioManager) {
          this.engine.audioManager.playSoundEffect('templeClick');
        }
        const memberId = (btn as HTMLElement).dataset.memberId;
        const serviceKey = (btn as HTMLElement).dataset.service || 'healing';
        const target = activeParty.members.find((m: any) => m.id === memberId);
        if (!target) return;

        const expectedCost = deathSystem.calculateRevivalCost(target, serviceKey);
        if ((activeParty.gold ?? 0) < expectedCost) {
          this.showTemple(activeParty, {
            text: `Not enough gold (need ${expectedCost}G, have ${activeParty.gold ?? 0}G).`,
            isError: true,
          });
          return;
        }

        const result =
          serviceKey === 'healing'
            ? deathSystem.healCharacter(target)
            : deathSystem.attemptResurrection(target, serviceKey);

        const charged = result.cost ?? expectedCost;
        activeParty.gold = Math.max(0, (activeParty.gold ?? 0) - charged);
        await persistPartyAndRefresh(`${result.message} (-${charged}G)`, !result.success);
      });
    });

    body.querySelector('#close-temple-btn')?.addEventListener('click', () => {
      this.hideTemple();
      if (this.engine?.gameState?.currentState === 'town') {
        this.showTown(this.engine.party);
      }
    });
  }

  /**
   * Hide Temple / Restoration Center modal
   */
  hideTemple() {
    if (this.templeModal) {
      const m = this.templeModal;
      this.templeModal = null;
      m.hide();
    }
  }

  /**
   * Toggle between Fantasy and Cyber visual & terminology modes
   */
  toggleTerminologyMode() {
    if (typeof TextManager === 'undefined') return;

    TextManager.toggleMode();
    this.refreshThemeControls();

    const newMode = TextManager.getMode();
    const modeLabel = newMode === 'cyber' ? 'Cyber Vault' : 'Classic Ruins';
    this.addMessage(`World theme switched to ${modeLabel}.`, 'system');
  }

  /**
   * Update mode toggle button display (compatibility helper)
   */
  updateModeToggleDisplay(toggleBtn: Element) {
    if (!toggleBtn || typeof TextManager === 'undefined') return;
    const currentMode = TextManager.getMode();
    const modeDisplay = toggleBtn.querySelector('#current-mode-display');
    if (modeDisplay) {
      modeDisplay.textContent = currentMode === 'cyber' ? 'Cyber' : 'Fantasy';
    }
    toggleBtn.className = `mode-toggle-btn ${currentMode}-mode`;
  }

  /**
   * Update contextual quick-action buttons AND floating center-bottom prompt pill
   */
  updateContextualActions(dungeon: any) {
    if (!dungeon) return;

    const tileInFront = dungeon.getTileInFront();
    const currentTile = dungeon.getTile(dungeon.playerX, dungeon.playerY);

    let targetX = dungeon.playerX;
    let targetY = dungeon.playerY;
    switch (dungeon.playerDirection) {
      case 0:
        targetY -= 1;
        break;
      case 1:
        targetX += 1;
        break;
      case 2:
        targetY += 1;
        break;
      case 3:
        targetX -= 1;
        break;
    }

    let canOpen = false;
    let canClose = false;

    if (tileInFront === 'door') {
      canOpen = true;
    } else if (tileInFront === 'open_door') {
      canClose = true;
    } else if (tileInFront === 'hidden_door' || tileInFront === 'secret_passage') {
      const secretKey = `${dungeon.currentFloor}:${targetX}:${targetY}:${tileInFront}`;
      if (dungeon.discoveredSecrets && dungeon.discoveredSecrets.has(secretKey)) {
        canOpen = true;
      }
    } else if (tileInFront === 'open_hidden_door' || tileInFront === 'open_secret_passage') {
      canClose = true;
    }

    if (this.controlButtons.openDoor) {
      if (canOpen) {
        this.controlButtons.openDoor.textContent = 'Open Door';
        this.controlButtons.openDoor.dataset.action = 'open-door';
        this.controlButtons.openDoor.style.display = 'block';
      } else if (canClose) {
        this.controlButtons.openDoor.textContent = 'Close Door';
        this.controlButtons.openDoor.dataset.action = 'close-door';
        this.controlButtons.openDoor.style.display = 'block';
      } else {
        this.controlButtons.openDoor.style.display = 'none';
      }
    }

    // Update the crisp floating Tunic-style center-bottom interaction prompt
    const promptEl = document.getElementById('contextual-prompt');
    if (!promptEl) return;

    const isCyber = TextManager.isCyberMode();
    let promptLabel = '';
    if (canOpen) {
      promptLabel = isCyber ? 'Open Bulkhead' : 'Open Door';
    } else if (currentTile === 'treasure') {
      promptLabel = isCyber ? 'Claim Data Cache' : 'Open Treasure Chest';
    } else if (currentTile === 'exit') {
      promptLabel = isCyber ? 'Extract to Town Hub' : 'Exit to Town';
    } else if (currentTile === 'jack_entry' || currentTile === 'stairs_up') {
      promptLabel = isCyber ? 'Ascend Uplink' : 'Ascend Stairs';
    } else if (currentTile === 'jack_deep' || currentTile === 'stairs_down') {
      promptLabel = isCyber ? 'Descend Deeper' : 'Descend Stairs';
    }

    if (promptLabel && this.gameState?.isState('playing')) {
      promptEl.innerHTML = `<span class="kbd-hint">Space</span> <span>${promptLabel}</span>`;
      promptEl.style.display = 'inline-flex';
    } else {
      promptEl.style.display = 'none';
    }
  }

  /**
   * Show Strike Team Management interface
   */
  async showStrikeTeamManagement() {
    console.log('Opening Strike Team Management...');

    try {
      // Get all parties and camp metadata from storage
      const [allParties, campingPartiesRaw, allCamps] = await Promise.all([
        Storage.loadAllParties(),
        Storage.getCampingParties(),
        Storage.getAllCamps(),
      ]);
      const activePartyId = Storage.getActivePartyId();

      // Enrich camping parties with their real dungeon floor & location from CAMP_STORE
      const campById = new Map<string, any>();
      if (Array.isArray(allCamps)) {
        for (const camp of allCamps as any[]) {
          const cid = camp?.campId || camp?.id;
          if (cid) {
            campById.set(cid, camp);
          }
        }
      }

      const campingParties = (campingPartiesRaw || []).map((party: any) => {
        const camp = party.campId ? campById.get(party.campId) : null;
        if (!camp) return party;
        return {
          ...party,
          dungeonLevel: camp.location?.currentFloor ?? party.dungeonLevel ?? 1,
          dungeonName:
            camp.location?.dungeonName ||
            party.dungeonName ||
            (TextManager ? TextManager.getText('dungeon', 'Corrupted Network') : 'Dungeon'),
          campCoords:
            camp.location?.playerX !== undefined
              ? `(${camp.location.playerX}, ${camp.location.playerY})`
              : null,
        };
      });

      console.log('Loaded parties:', { allParties, campingParties, activePartyId });

      // Create the management interface
      const content = this.buildStrikeTeamManagementContent(
        allParties,
        campingParties,
        activePartyId
      );

      // Hide existing modal if present
      this.hideStrikeTeamManagement();

      // Create modal with roster styling
      this.strikeTeamModal = new Modal({
        title: TextManager
          ? TextManager.getText('manifest_title', 'Strike Team Manifest')
          : 'Strike Team Manifest',
        className: 'modal strike-team-management-modal roster-modal',
        width: '90vw',
        height: '80vh',
      });

      this.strikeTeamModal.setOnClose(() => {
        console.log('Strike Team Management modal closed');
        this.strikeTeamModal = null;
      });

      this.strikeTeamModal.create(content);
      this.strikeTeamModal.show();

      // Apply TextManager to modal content
      if (typeof TextManager !== 'undefined') {
        const modalBody = this.strikeTeamModal.getBody();
        const textElements = modalBody.querySelectorAll('[data-text-key]');
        textElements.forEach((element: Element) => {
          const textKey = element.getAttribute('data-text-key');
          if (textKey) {
            TextManager.applyToElement(element as HTMLElement, textKey);
          }
        });
      }

      // Set up event listeners
      this.setupStrikeTeamEventListeners(this.strikeTeamModal.getBody());
    } catch (error: any) {
      console.error('Failed to show Strike Team Management:', error);
      this.addMessage('Failed to load Strike Team Management', 'error');
    }
  }

  /**
   * Hide Strike Team Management modal
   */
  hideStrikeTeamManagement() {
    if (this.strikeTeamModal) {
      const m = this.strikeTeamModal;
      this.strikeTeamModal = null;
      m.hide();
    }
  }

  /**
   * Build content for Strike Team Management
   */
  buildStrikeTeamManagementContent(
    allParties: any[],
    campingParties: any[],
    activePartyId: string | null
  ) {
    // Filter parties into sections (excluding active party & empty temporary stubs)
    const inactiveParties = allParties.filter((p: any) => {
      if (p.id === activePartyId) return false;
      const memberCount =
        p.memberCount ??
        (Array.isArray(p.memberIds) ? p.memberIds.length : 0) ??
        (Array.isArray(p.members) ? p.members.length : 0);
      if (memberCount === 0 && (p.name === 'Temporary Party' || p.name === 'Unnamed Party')) {
        return false;
      }
      return true;
    });
    const inTownParties = inactiveParties.filter((p: any) => !p.campId && !p.isLost);
    const lostParties = allParties.filter((p: any) => p.isLost);

    console.log('Party filtering:', {
      total: allParties.length,
      inactive: inactiveParties.length,
      camping: campingParties.length,
      inTown: inTownParties.length,
      lost: lostParties.length,
    });

    return `
            <div class="strike-team-management">
                <div class="manifest-header">
                    <p class="manifest-subtitle" data-text-key="manifest_subtitle">Resume camped expeditions, switch standby squads, or review fallen teams.</p>
                </div>
                
                <div class="teams-section">
                    <div class="camping-teams-section">
                        <h3>
                            <span class="section-icon" data-text-key="camping_icon">🔌</span>
                            <span data-text-key="camping_teams">Disconnected Teams</span> 
                            (${campingParties.length})
                        </h3>
                        <div class="camping-teams-grid">
                            ${
                              campingParties.length > 0
                                ? campingParties
                                    .map((party: any) => this.buildPartyCard(party, false, true))
                                    .join('')
                                : '<p class="no-parties">No camping parties</p>'
                            }
                        </div>
                    </div>
                    
                    <div class="in-town-teams-section">
                        <h3>
                            <span class="section-icon">🏛️</span>
                            <span data-text-key="in_town_teams">In Hub</span> 
                            (${inTownParties.length})
                        </h3>
                        <div class="in-town-teams-grid">
                            ${
                              inTownParties.length > 0
                                ? inTownParties
                                    .map((party: any) => this.buildPartyCard(party, false))
                                    .join('')
                                : '<p class="no-parties">No inactive parties</p>'
                            }
                        </div>
                    </div>
                    
                    <div class="lost-teams-section">
                        <h3>
                            <span class="section-icon">💀</span>
                            <span data-text-key="lost_teams">Lost Strike Teams</span> 
                            (${lostParties.length})
                        </h3>
                        <div class="lost-teams-grid">
                            ${
                              lostParties.length > 0
                                ? lostParties
                                    .map((party: any) =>
                                      this.buildPartyCard(party, false, false, true)
                                    )
                                    .join('')
                                : '<p class="no-parties">No lost parties</p>'
                            }
                        </div>
                    </div>
                </div>
                
                <div class="manifest-actions">
                    <button id="close-management-btn" class="action-btn secondary">Close</button>
                </div>
            </div>
        `;
  }

  /**
   * Build party card HTML
   */
  buildPartyCard(party: any, isActive = false, isCamping = false, isLost = false) {
    let status, statusClass, statusIcon;

    if (isLost) {
      status = 'Lost';
      statusClass = 'lost';
      statusIcon = '💀';
    } else if (isCamping) {
      status = TextManager ? TextManager.getText('camping_teams', 'Camping') : 'Camping';
      statusClass = 'camping';
      statusIcon = TextManager ? TextManager.getText('camping_icon', '🔌') : '🔌';
    } else {
      status = TextManager ? TextManager.getText('in_town_teams', 'In Town') : 'In Town';
      statusClass = 'inactive';
      statusIcon = '🏛️';
    }

    // Dynamic location display
    let locationDisplay = '';
    if (isCamping && party.campId) {
      const dungeonName =
        party.dungeonName ||
        (TextManager ? TextManager.getText('dungeon', 'Corrupted Network') : 'Dungeon');
      const levelLabel = TextManager ? TextManager.getText('level', 'Floor') : 'Floor';
      const coords = party.campCoords ? ` ${party.campCoords}` : '';
      locationDisplay = `${dungeonName} — ${levelLabel} ${party.dungeonLevel || 1}${coords}`;
    } else if (!isCamping && !isLost) {
      locationDisplay = TextManager ? TextManager.getText('town', 'Terminal Hub') : 'Town';
    } else if (isLost) {
      // Display lost location info if available
      if (party.lastKnownLocation) {
        const dungeonName = party.lastKnownLocation.dungeon || 'Unknown Dungeon';
        const levelLabel = TextManager ? TextManager.getText('level', 'Level') : 'Level';
        const level = party.lastKnownLocation.level || '?';
        locationDisplay = `Lost in ${dungeonName} - ${levelLabel} ${level}`;
      } else {
        locationDisplay = 'Lost in unknown location';
      }
    }

    // Compute safe member counts and created date even on raw IndexedDB records
    const totalMembers =
      party.memberCount ??
      (Array.isArray(party.memberIds) ? party.memberIds.length : undefined) ??
      (Array.isArray(party.members) ? party.members.length : 0);
    const aliveMembers = party.aliveCount ?? totalMembers;
    const createdTimestamp = party.dateCreated || party.lastModified;
    const createdLabel = createdTimestamp
      ? new Date(createdTimestamp).toLocaleDateString()
      : 'Recent';

    return `
            <div class="party-card ${statusClass}" data-party-id="${party.id}">
                <div class="party-header">
                    <div class="party-status-icon">${statusIcon}</div>
                    <h4>${party.name || 'Unnamed Team'}</h4>
                    <span class="party-status ${statusClass}">${status}</span>
                </div>
                <div class="party-info">
                    <p><strong data-text-key="members">Members:</strong> ${aliveMembers}/${totalMembers}</p>
                    <p><strong>Gold:</strong> ${party.gold || 0}G</p>
                    <p><strong>Created:</strong> ${createdLabel}</p>
                    ${
                      locationDisplay
                        ? `
                        <div class="party-location">
                            <span class="location-label">Location:</span>
                            <span class="location-value">${locationDisplay}</span>
                        </div>
                    `
                        : ''
                    }
                </div>
                <div class="party-actions">
                    ${!isActive && !isLost ? `<button type="button" class="action-btn small resume-party-btn" data-party-id="${party.id}">Resume</button>` : ''}
                    ${!isActive ? `<button type="button" class="action-btn small delete-party-btn" data-party-id="${party.id}">Delete</button>` : ''}
                </div>
            </div>
        `;
  }

  /**
   * Set up event listeners for Strike Team Management
   */
  setupStrikeTeamEventListeners(modalBody: HTMLElement) {
    const closeBtn = modalBody.querySelector('#close-management-btn');
    const resumeButtons = modalBody.querySelectorAll('.resume-party-btn');
    const deleteButtons = modalBody.querySelectorAll('.delete-party-btn');

    if (closeBtn) {
      closeBtn.addEventListener('click', () => {
        if (this.engine?.audioManager) {
          this.engine.audioManager.playSoundEffect('buttonClick');
        }
        this.hideStrikeTeamManagement();
      });
    }

    resumeButtons.forEach((btn: Element) => {
      btn.addEventListener('click', async () => {
        if (this.engine?.audioManager) {
          this.engine.audioManager.playSoundEffect('buttonClick');
        }
        const partyId = (btn as HTMLElement).dataset.partyId;
        if (partyId) await this.resumeParty(partyId);
      });
    });

    deleteButtons.forEach((btn: Element) => {
      btn.addEventListener('click', async () => {
        if (this.engine?.audioManager) {
          this.engine.audioManager.playSoundEffect('buttonClick');
        }
        const partyId = (btn as HTMLElement).dataset.partyId;
        if (partyId) await this.deleteParty(partyId);
      });
    });
  }

  /**
   * Resume a party
   */
  async resumeParty(partyId: string) {
    console.log('Resuming party:', partyId);

    try {
      if (this.engine?.resumeCampedParty) {
        console.log('Calling engine.resumeCampedParty...');
        const resumed = await this.engine.resumeCampedParty(partyId);
        if (!resumed) {
          console.warn('resumeCampedParty returned false — keeping modal open');
          return;
        }

        // Hide Strike Team Management modal
        this.hideStrikeTeamManagement();

        // Hide town if party resumed into dungeon; refresh town if staying in town
        if (this.engine.gameState.currentState !== 'town') {
          this.hideTown();
          console.log('Party went to dungeon, hiding town...');
        } else {
          await this.showTown(this.engine.party);
        }
      } else {
        console.error('Engine or resumeCampedParty not available:', {
          engine: !!this.engine,
          resumeMethod: !!this.engine?.resumeCampedParty,
        });
        this.addMessage('Failed to resume party - engine not available', 'error');
      }
    } catch (error: any) {
      console.error('Failed to resume party:', error);
      this.addMessage('Failed to resume party', 'error');
    }
  }

  /**
   * Show delete party confirmation modal
   */
  async showDeletePartyConfirmation(partyId: string) {
    try {
      // Load party data to get name
      const allParties = await Storage.loadAllParties();
      const party = (allParties as any).find((p: any) => p.id === partyId);
      const partyName = party ? party.name || 'Unnamed Team' : 'Unknown Party';

      // NEW: Check if party is in town and prevent deletion (Agents Always Part of Teams)
      const isInTown =
        party && !party.campId && !party.dungeonName && !party.isInDungeon && !party.isLost;

      if (isInTown) {
        // Show prevention message instead of allowing deletion
        const preventionContent = `
                    <div class="delete-prevention-content">
                        <div class="warning-header">
                            <div class="warning-icon">🛡️</div>
                            <h3>Strike Team Protected</h3>
                        </div>
                        
                        <div class="warning-content">
                            <p>Strike Teams currently in town cannot be deleted.</p>
                            <p class="party-name"><strong>${partyName}</strong></p>
                            <div class="info-box">
                                <div class="info-icon">ℹ️</div>
                                <p>All agents must always be part of a Strike Team. Teams in town are protected to prevent orphaning active agents.</p>
                            </div>
                        </div>
                        
                        <div class="confirmation-actions">
                            <button id="acknowledge-btn" class="action-btn primary">Understood</button>
                        </div>
                    </div>
                `;

        this.deleteConfirmModal = new Modal({
          className: 'modal delete-prevention-modal',
          closeOnEscape: true,
          closeOnBackdrop: true,
        });

        this.deleteConfirmModal.create(preventionContent);
        this.deleteConfirmModal.show();

        // Event listener for acknowledge button
        const modalBody = this.deleteConfirmModal.getBody();
        const acknowledgeBtn = modalBody.querySelector('#acknowledge-btn');

        if (acknowledgeBtn) {
          acknowledgeBtn.addEventListener('click', () => {
            if (this.engine?.audioManager) {
              this.engine.audioManager.playSoundEffect('buttonClick');
            }
            this.deleteConfirmModal.hide();
            this.deleteConfirmModal = null;
          });
        }

        return; // Exit early - no deletion allowed
      }

      const deleteContent = `
                <div class="delete-confirmation-content">
                    <div class="warning-header">
                        <div class="warning-icon">⚠️</div>
                        <h3 data-text-key="delete_party_title">Delete Strike Team</h3>
                    </div>
                    
                    <div class="warning-content">
                        <p data-text-key="delete_party_confirm">Are you sure you want to delete this strike team?</p>
                        <p class="party-name"><strong>${partyName}</strong></p>
                        <div class="danger-warning">
                            <div class="danger-icon">🚨</div>
                            <p data-text-key="delete_party_warning">Strike teams currently in the corrupted network will be lost forever. This action cannot be undone.</p>
                        </div>
                    </div>
                    
                    <div class="confirmation-actions">
                        <button id="cancel-delete-btn" class="action-btn secondary">Cancel</button>
                        <button id="confirm-delete-btn" class="action-btn danger">
                            <span data-text-key="delete_party_button">Delete Strike Team</span>
                        </button>
                    </div>
                </div>
            `;

      this.deleteConfirmModal = new Modal({
        className: 'modal delete-confirmation-modal',
        closeOnEscape: true,
        closeOnBackdrop: false,
      });

      this.deleteConfirmModal.create(deleteContent);
      this.deleteConfirmModal.show();

      // Play warning sound effect
      if (this.engine?.audioManager) {
        this.engine.audioManager.playSoundEffect('deletePartyWarning');
      }

      // Apply TextManager to modal content
      if (typeof TextManager !== 'undefined') {
        const modalBody = this.deleteConfirmModal.getBody();
        const textElements = modalBody.querySelectorAll('[data-text-key]');
        textElements.forEach((element: Element) => {
          const textKey = element.getAttribute('data-text-key');
          if (textKey) {
            TextManager.applyToElement(element as HTMLElement, textKey);
          }
        });
      }

      // Event listeners
      const modalBody = this.deleteConfirmModal.getBody();
      const cancelBtn = modalBody.querySelector('#cancel-delete-btn');
      const confirmBtn = modalBody.querySelector('#confirm-delete-btn');

      if (cancelBtn) {
        cancelBtn.addEventListener('click', () => {
          if (this.engine?.audioManager) {
            this.engine.audioManager.playSoundEffect('buttonClick');
          }
          this.deleteConfirmModal.hide();
          this.deleteConfirmModal = null;
        });
      }

      if (confirmBtn) {
        confirmBtn.addEventListener('click', async () => {
          if (this.engine?.audioManager) {
            this.engine.audioManager.playSoundEffect('partyWipe');
          }
          await this.executePartyDeletion(partyId);
          this.deleteConfirmModal.hide();
          this.deleteConfirmModal = null;
        });
      }
    } catch (error: any) {
      console.error('Error showing delete confirmation:', error);
      this.addMessage('Failed to show delete confirmation', 'error');
    }
  }

  /**
   * Execute party deletion with proper state management
   */
  async executePartyDeletion(partyId: string) {
    try {
      // Load party data before deletion
      const allParties = await Storage.loadAllParties();
      const basicPartyInfo = (allParties as any).find((p: any) => p.id === partyId);
      if (!basicPartyInfo) {
        console.error('Party not found for deletion:', partyId);
        return;
      }

      // Load the full party with character objects (not just references)
      let party;
      try {
        party = await Storage.loadParty(partyId);
      } catch (error: any) {
        console.error('Failed to load full party, using basic info:', error);
        party = basicPartyInfo;
      }

      console.log(`Deleting party: ${party.name} (${partyId})`);

      // Use memberIds if members is undefined
      const memberList = party.members || party.memberIds || [];

      // Load the actual character objects
      let actualMembers: any[] = [];
      if (memberList && memberList.length > 0) {
        for (const member of memberList) {
          // Check if this is just an ID string or a full character object
          if (typeof member === 'string') {
            const fullCharacter = await Storage.loadCharacter(member);
            if (fullCharacter) {
              actualMembers.push(fullCharacter);
            } else {
              console.error(`Failed to load character: ${member}`);
            }
          } else if (member && member.id) {
            // Already a full character object
            actualMembers.push(member);
          }
        }
      }

      // 1. Delete associated camp if it exists
      if (party.campId) {
        console.log(`Deleting camp: ${party.campId}`);
        await Storage.deleteCampFromDB(party.campId);
      }

      // 2. Handle party members based on party location
      if (actualMembers.length > 0) {
        // Check if party is in town (not in dungeon or lost)
        // Lost parties should ALWAYS be treated as "in dungeon" for deletion
        const isInTown = !party.campId && !party.dungeonName && !party.isInDungeon && !party.isLost;

        for (const member of actualMembers) {
          if (isInTown) {
            // Party is in town - preserve character state, just remove party association
            console.log(
              `Removing party association for character in town: ${member.name} (${member.id})`
            );
            member.partyId = null; // Remove party association only
          } else {
            // Party is in dungeon - transition to "lost" state (using death system helper)
            console.log(`Transitioning character to lost state: ${member.name} (${member.id})`);

            // Update character status using death system helper for consistency
            Helpers.setDeathState(member, Helpers.DEATH_STATES.LOST);
            member.partyId = null; // Remove party association
            member.lostDate = new Date().toISOString();
            member.lostReason = 'Strike Team Deleted';
            member.lastKnownLocation = party.dungeonName || 'Corrupted Network';
          }

          // Save updated character state
          try {
            await Storage.saveCharacter(member);

            // Add small delay before verification to ensure save is complete
            await new Promise((resolve) => setTimeout(resolve, 100));

            // Verify it was saved by immediately reloading
            const reloadedChar = await Storage.loadCharacter(member.id);
            if (isInTown) {
              if (reloadedChar && (reloadedChar as any).partyId !== null) {
                console.error(
                  `Failed to remove party association for ${member.name}! PartyId: ${(reloadedChar as any).partyId}`
                );
              } else {
                console.log(`Successfully removed party association for ${member.name}`);
              }
            } else {
              if (!reloadedChar || !Helpers.isPermanentlyLost(reloadedChar)) {
                console.error(
                  `Failed to save character state for ${member.name}! Status: ${(reloadedChar as any)?.status}, isLost: ${(reloadedChar as any)?.isLost}`
                );
              } else {
                console.log(
                  `Successfully set ${member.name} to lost state (${(reloadedChar as any).status})`
                );
              }
            }
          } catch (error: any) {
            console.error(`Error saving character ${member.name}:`, error);
          }
        }
      }

      // 3. Delete the party itself
      await Storage.deleteParty(partyId);

      // 4. Update game state and active party
      const activePartyId = Storage.getActivePartyId();
      if (activePartyId === partyId) {
        Storage.setActiveParty(null);
      }

      // Always ensure we're in a proper state after party deletion
      if (this.engine?.gameState) {
        const currentState = this.engine.gameState.getState();
        if (currentState === 'playing' || currentState === 'town') {
          this.engine.gameState.setState('town');
          console.log('Game state set to town after party deletion');
        }
      }

      // 5. Force refresh of all character displays
      if (this.engine?.party) {
        try {
          await this.engine.party.refreshFromStorage();
          console.log('Engine party refreshed from storage');
        } catch (error: any) {
          console.log('Engine party refresh not available:', error.message);
        }
      }

      // 6. Emit events for UI updates
      if (this.eventSystem) {
        this.eventSystem.emit('party-deleted', { partyId, partyName: party.name });
        this.eventSystem.emit('party-roster-changed');
        this.eventSystem.emit('character-state-changed'); // Additional event for character updates
      }

      // 7. Refresh the Strike Team Management interface
      await this.refreshStrikeTeamManagement();

      console.log(`Successfully deleted party: ${party.name}`);
      this.addMessage('Party deleted successfully', 'info');
    } catch (error: any) {
      console.error('Error deleting party:', error);
      this.addMessage('Failed to delete party', 'error');
    }
  }

  /**
   * Delete a party (legacy method - now calls confirmation modal)
   */
  async deleteParty(partyId: string) {
    await this.showDeletePartyConfirmation(partyId);
  }

  /**
   * Refresh the Strike Team Management modal after changes
   */
  async refreshStrikeTeamManagement() {
    if (this.strikeTeamModal && this.strikeTeamModal.isOpen && this.strikeTeamModal.isOpen()) {
      try {
        // Reload data and rebuild content
        const allParties = await Storage.loadAllParties();
        const campingParties = await Storage.getCampingParties();
        const activePartyId = Storage.getActivePartyId();

        const content = this.buildStrikeTeamManagementContent(
          allParties,
          campingParties,
          activePartyId
        );

        // Update content if modal has updateContent method, otherwise recreate
        if (this.strikeTeamModal.updateContent) {
          this.strikeTeamModal.updateContent(content);
        } else {
          // Fallback: recreate modal content
          const modalBody = this.strikeTeamModal.getBody();
          if (modalBody) {
            modalBody.innerHTML = content;
          }
        }

        // Reapply event listeners
        this.setupStrikeTeamEventListeners(this.strikeTeamModal.getBody());

        // Apply TextManager
        if (typeof TextManager !== 'undefined') {
          const modalBody = this.strikeTeamModal.getBody();
          const textElements = modalBody.querySelectorAll('[data-text-key]');
          textElements.forEach((element: any) => {
            const textKey = element.getAttribute('data-text-key');
            if (textKey) {
              TextManager.applyToElement(element, textKey);
            }
          });
        }
      } catch (error: any) {
        console.error('Error refreshing Strike Team Management:', error);
      }
    }
  }

  /**
   * Get party status information for display
   */
  getPartyStatusInfo(party: any) {
    if (!party || party.size === 0) {
      // Check if this is a temporary party
      if (party && party._isTemporary) {
        return 'Temporary Party';
      }
      return 'No Active Party';
    }

    const livingMembers = party.members.filter(
      (member: any) => member.status !== 'dead' && member.status !== 'lost'
    ).length;

    if (livingMembers === 0) {
      return 'Party Defeated';
    } else if (livingMembers < party.size) {
      return `${livingMembers}/${party.size} Members Active`;
    } else {
      return `${party.size} Members Ready`;
    }
  }

  /**
   * Get last save information
   */
  getLastSaveInfo() {
    // TODO: Integrate with actual save system
    // For now, return placeholder
    return 'Never';
  }

  /**
   * Hide town modal
   */
  hideTown() {
    if (this.townModal) {
      const m = this.townModal;
      this.townModal = null;
      if (typeof m.destroy === 'function') {
        m.destroy();
      } else {
        m.hide();
      }
    }
    document.querySelectorAll('.town-modal').forEach((el) => el.remove());
  }

  /**
   * Show training grounds as modal overlay
   */
  showTrainingGrounds() {
    console.log('UI.showTrainingGrounds() called');

    // Hide any existing training modal
    this.hideTrainingGrounds();

    // Get party info from the engine
    const party = this.engine?.party ?? null;
    const hasActiveParty = Boolean(party && party.size > 0);
    const isCyber = TextManager.isCyberMode();

    const memberPreviewHTML = hasActiveParty
      ? `
        <div class="town-squad-members">
          ${party.members
            .map((member: any) => {
              const maxHP = Math.max(1, member.maxHP || 1);
              const curHP = Math.max(0, member.currentHP ?? 0);
              const pct = Math.min(100, Math.round((curHP / maxHP) * 100));
              const hpClass = pct <= 25 ? 'hp-crit' : pct <= 60 ? 'hp-warn' : '';
              const classLabel = TextManager.getText(
                `class_${String(member.class || 'fighter').toLowerCase()}`,
                member.class || 'Fighter'
              );
              return `
                <button type="button" class="town-hero-chip training-hero-chip" data-character-id="${member.id}">
                  <div class="town-hero-chip-top">
                    <div class="town-hero-identity">
                      <span class="town-hero-glyph">${this.getClassIcon(member.class)}</span>
                      <span class="town-hero-name">${member.name}</span>
                    </div>
                    <span class="town-hero-meta">Lv.${member.level || 1}</span>
                  </div>
                  <div class="town-hero-meta">${classLabel}</div>
                  <div class="town-hero-hp-row">
                    <div class="town-hero-hp-track">
                      <div class="town-hero-hp-fill ${hpClass}" style="width: ${pct}%"></div>
                    </div>
                    <span class="town-hero-hp-num">${curHP}/${maxHP}</span>
                  </div>
                </button>
              `;
            })
            .join('')}
        </div>
      `
      : '';

    // Create modal content
    const trainingContent = `
            <div class="training-grounds-interface">
                <div class="training-header">
                    <h1 class="training-title" data-text-key="training_grounds">Training Grounds</h1>
                    <p class="training-subtitle" data-text-key="training_grounds_flavor">Create and manage your party of adventurers</p>
                </div>
                
                <div class="training-content">
                    <div class="training-actions">
                        <button type="button" id="create-character-btn" class="action-btn primary large">
                            <div class="btn-icon">⚔️</div>
                            <div class="btn-text">
                                <span class="btn-title" data-text-key="create_new_character">Create New Character</span>
                                <span class="btn-desc" data-text-key="roll_adventurer">Roll a new adventurer</span>
                            </div>
                        </button>
                        
                        <button type="button" id="view-roster-btn" class="action-btn secondary large">
                            <div class="btn-icon">📋</div>
                            <div class="btn-text">
                                <span class="btn-title" data-text-key="view_roster">View Roster</span>
                                <span class="btn-desc" data-text-key="browse_characters">Browse all characters</span>
                            </div>
                        </button>
                    </div>
                    
                    <div class="party-status-section">
                        <h3><span data-text-key="current_party">Current Party</span> (${party ? party.size : 0}/${party ? party.maxSize : 4})</h3>
                        <div class="party-status-info">
                            ${
                              hasActiveParty
                                ? `
                                <p class="status-ready">✅ <span data-text-key="strike_team_ready">Your party is ready for adventure!</span></p>
                                <button type="button" id="strike-team-status-btn" class="action-btn compact enabled">
                                    <span data-text-key="view_party_stats">View Party Stats</span>
                                </button>
                            `
                                : `<p class="status-empty">⚠️ <span data-text-key="strike_team_required">${isCyber ? 'Initialize at least one agent to enter the network.' : 'Create at least one character to enter the dungeon.'}</span></p>`
                            }
                        </div>
                        ${memberPreviewHTML}
                    </div>
                </div>
                
                <div class="training-footer">
                    <button type="button" id="back-to-town-btn" class="action-btn secondary">
                        <span>← <span data-text-key="back_to_town">Back to Town</span></span>
                    </button>
                </div>
            </div>
        `;

    // Create and show modal
    this.trainingModal = new Modal({
      className: 'modal training-modal',
      closeOnEscape: false, // Consistent with town menu
      closeOnBackdrop: false,
    });

    // Set up close callback
    this.trainingModal.setOnClose(() => {
      this.hideTrainingGrounds();
    });

    // Create and show modal
    this.trainingModal.create(trainingContent);
    this.trainingModal.show();

    // Apply TextManager to training grounds modal elements
    this.applyGlobalTextManager();

    // Add event listeners
    this.setupTrainingGroundsEventListeners(this.trainingModal.getBody());
  }

  /**
   * Set up event listeners for training grounds interface
   */
  setupTrainingGroundsEventListeners(container: HTMLElement) {
    const createBtn = container.querySelector('#create-character-btn');
    const backBtn = container.querySelector('#back-to-town-btn');
    const viewRosterBtn = container.querySelector('#view-roster-btn');
    const strikeTeamStatusBtn = container.querySelector('#strike-team-status-btn');

    container.querySelectorAll('.training-hero-chip').forEach((chip: Element) => {
      chip.addEventListener('click', () => {
        if (this.engine?.audioManager) {
          this.engine.audioManager.playSoundEffect('buttonClick');
        }
        const charId = (chip as HTMLElement).dataset.characterId;
        if (charId) {
          this.showCharacterDetails(charId);
        }
      });
    });

    if (createBtn) {
      createBtn.addEventListener('click', () => {
        if (this.engine?.audioManager) {
          this.engine.audioManager.playSoundEffect('buttonClick');
        }
        this.eventSystem.emit('training-action', 'create-character');
      });
    }

    if (backBtn) {
      backBtn.addEventListener('click', () => {
        if (this.engine?.audioManager) {
          this.engine.audioManager.playSoundEffect('buttonClick');
        }
        this.eventSystem.emit('training-action', 'back-to-town');
      });
    }

    if (viewRosterBtn) {
      viewRosterBtn.addEventListener('click', () => {
        if (this.engine?.audioManager) {
          this.engine.audioManager.playSoundEffect('characterRosterClick');
        }
        this.showCharacterRoster();
      });
    }

    if (strikeTeamStatusBtn && !(strikeTeamStatusBtn as HTMLButtonElement).disabled) {
      strikeTeamStatusBtn.addEventListener('click', () => {
        if (this.engine?.audioManager) {
          this.engine.audioManager.playSoundEffect('characterRosterClick');
        }
        this.showCharacterRoster();
      });
    }
  }

  /**
   * Hide training grounds modal
   */
  hideTrainingGrounds() {
    if (this.trainingModal) {
      this.trainingModal.hide();
      this.trainingModal = null;
    }
  }

  /**
   * Add a message to the message log
   */
  addMessage(text: string, type = 'info') {
    const message = {
      text: text,
      type: type,
    };

    this.messages.push(message);

    // Keep message count under limit
    if (this.messages.length > this.maxMessages) {
      this.messages.shift();
    }

    this.updateMessageLog();
  }

  /**
   * Update the message log display
   */
  updateMessageLog() {
    if (!this.messageLog) return;

    this.messageLog.innerHTML = '';

    this.messages.forEach((message) => {
      const messageElement = document.createElement('div');
      messageElement.className = `message message-${message.type}`;
      messageElement.innerHTML = message.text;

      this.messageLog!.appendChild(messageElement);
    });

    // Scroll to bottom
    this.messageLog!.scrollTop = this.messageLog!.scrollHeight;
  }

  /**
   * Show character creation interface
   */
  showCharacterCreation() {
    this.characterUI.showCharacterCreation();
  }

  /**
   * Hide character creation interface
   */
  hideCharacterCreation() {
    this.characterUI.hideCharacterCreation();
  }

  /**
   * Show character roster interface
   */
  async showCharacterRoster() {
    try {
      // Get all characters from storage
      const allCharacters = await Storage.loadAllCharacters();

      console.log(`Loading character roster: ${(allCharacters as any).length} characters found`);

      // Create roster modal content
      const rosterContent = await this.createCharacterRosterContent(allCharacters);

      // Create and show modal
      this.rosterModal = new Modal({
        className: 'modal roster-modal',
        closeOnEscape: true,
        closeOnBackdrop: true,
      });

      // Set up close callback
      this.rosterModal.setOnClose(() => {
        this.hideCharacterRoster();
      });

      // Get dynamic title from TextManager
      const modalTitle =
        typeof TextManager !== 'undefined'
          ? TextManager.getText('character_roster')
          : 'Character Roster';

      this.rosterModal.create(rosterContent, modalTitle);
      this.rosterModal.show();

      // Apply TextManager to modal content
      this.applyGlobalTextManager();

      // Register callback for dynamic roster updates when mode changes
      this.rosterModeChangeCallback = () => {
        if (this.rosterModal && this.rosterModal.isVisible) {
          this.refreshCharacterRosterContent(allCharacters);
        }
      };

      if (typeof TextManager !== 'undefined') {
        TextManager.onModeChange(this.rosterModeChangeCallback);
      }

      // Add event listeners after modal is created
      this.setupRosterEventListeners();
    } catch (error: any) {
      console.error('Failed to show character roster:', error);
      this.addMessage('Failed to load character roster', 'error');
    }
  }

  /**
   * Hide character roster interface
   */
  hideCharacterRoster() {
    if (this.rosterModal) {
      this.rosterModal.hide();
      this.rosterModal = null;
    }

    // Clean up TextManager callback
    if (this.rosterModeChangeCallback && typeof TextManager !== 'undefined') {
      TextManager.offModeChange(this.rosterModeChangeCallback);
      this.rosterModeChangeCallback = null;
    }
  }

  /**
   * Refresh character roster content for mode changes
   */
  async refreshCharacterRosterContent(characters: CharacterData[]) {
    if (!this.rosterModal) return;

    try {
      // Regenerate content with current mode
      const rosterContent = await this.createCharacterRosterContent(characters);

      // Update modal title
      const modalTitle =
        typeof TextManager !== 'undefined'
          ? TextManager.getText('character_roster')
          : 'Character Roster';

      // Update modal content
      const modalBody = this.rosterModal.getBody();
      if (modalBody) {
        modalBody.innerHTML = rosterContent;
      }

      // Update modal title if header exists
      const modalHeader = this.rosterModal.element?.querySelector('.modal-header h2');
      if (modalHeader) {
        modalHeader.textContent = modalTitle;
      }

      // Reapply TextManager to new content
      this.applyGlobalTextManager();

      // Reattach event listeners
      this.setupRosterEventListeners();
    } catch (error: any) {
      console.error('Failed to refresh character roster content:', error);
    }
  }

  /**
   * Set up event listeners for roster modal
   */
  setupRosterEventListeners() {
    const modalBody = this.rosterModal.getBody();

    // Close button
    const closeBtn = modalBody.querySelector('#close-roster-btn');
    if (closeBtn) {
      closeBtn.addEventListener('click', () => {
        if (this.engine?.audioManager) {
          this.engine.audioManager.playSoundEffect('buttonClick');
        }
        this.hideCharacterRoster();
      });
    }

    // Character card click handlers (both old and new styles)
    const characterCards = modalBody.querySelectorAll(
      '.character-roster-card, .summary-character-card'
    );
    characterCards.forEach((card: Element) => {
      card.addEventListener('click', () => {
        const characterId = (card as HTMLElement).dataset.characterId;
        if (!characterId) {
          this.addMessage('Invalid character selection', 'error');
          return;
        }
        this.showCharacterDetails(characterId);
      });
    });

    // Lost Agents button
    const lostCharactersBtn = modalBody.querySelector('#view-lost-characters-btn');
    if (lostCharactersBtn) {
      lostCharactersBtn.addEventListener('click', () => {
        if (this.engine?.audioManager) {
          this.engine.audioManager.playSoundEffect('buttonClick');
        }
        this.showLostAgentsModal();
      });
    }
  }

  /**
   * Show detailed character sheet
   */
  async showCharacterDetails(characterId: string) {
    try {
      if (!characterId) {
        this.addMessage('No character ID provided', 'error');
        return;
      }

      // Prefer live in-memory party character when present (has up-to-date HP/equipment)
      const liveMember = this.engine?.party?.members?.find((m: any) => m.id === characterId);
      const character = liveMember || (await Storage.loadCharacter(characterId));
      if (!character) {
        this.addMessage('Character not found', 'error');
        return;
      }

      console.log(`Loading character details for: ${(character as any).name}`);

      // Create character sheet content
      const detailContent = await this.createCharacterDetailContent(character);

      // Hide existing detail modal if already open
      this.hideCharacterDetails();

      // Create and show character detail modal
      this.characterDetailModal = new Modal({
        className: 'modal character-sheet-modal',
        closeOnEscape: true,
        closeOnBackdrop: true,
      });

      this.characterDetailModal.setOnClose(() => {
        this.hideCharacterDetails();
      });

      this.characterDetailModal.create(detailContent);
      this.characterDetailModal.show();

      this.applyGlobalTextManager();

      // Add event listeners for character detail modal
      this.setupCharacterDetailEventListeners();
    } catch (error: any) {
      console.error('Failed to show character details:', error);
      this.addMessage('Failed to load character details', 'error');
    }
  }

  /**
   * Hide character details modal
   */
  hideCharacterDetails() {
    if (this.characterDetailModal) {
      const m = this.characterDetailModal;
      this.characterDetailModal = null;
      m.hide();
    }
  }

  /**
   * Create character detail modal content
   */
  async createCharacterDetailContent(character: any) {
    // Calculate derived stats
    const hpPercentage =
      character.maxHP > 0 ? Math.round((character.currentHP / character.maxHP) * 100) : 100;
    const hpStatusClass =
      hpPercentage > 75
        ? 'excellent'
        : hpPercentage > 50
          ? 'good'
          : hpPercentage > 25
            ? 'wounded'
            : 'critical';

    // Get status and location
    const rawStatus = character.status || 'OK';
    const status = String(rawStatus).toUpperCase();
    const statusClass = String(rawStatus).toLowerCase().replace(/\s+/g, '-');
    const location = this.getCharacterLocation(character);
    const classIcon = this.getClassIcon(character.class);

    // Format attributes (check both direct properties and nested attributes object)
    const attrs = character.attributes || character;
    const attributes = [
      { name: 'Strength', value: attrs.strength || character.strength || 0, abbr: 'STR' },
      {
        name: 'Intelligence',
        value: attrs.intelligence || character.intelligence || 0,
        abbr: 'INT',
      },
      { name: 'Piety', value: attrs.piety || character.piety || 0, abbr: 'PIE' },
      { name: 'Vitality', value: attrs.vitality || character.vitality || 0, abbr: 'VIT' },
      { name: 'Agility', value: attrs.agility || character.agility || 0, abbr: 'AGI' },
      { name: 'Luck', value: attrs.luck || character.luck || 0, abbr: 'LUC' },
    ];

    // Format equipment (resolve any catalog or legacy string IDs cleanly)
    const equipment = await this.formatCharacterEquipment(character);

    // Format spells (simplified for now)
    const spells = this.formatCharacterSpells(character);
    const closeLabel = this.rosterModal ? '← Back to Roster' : 'Close Sheet';

    return `
            <div class="character-detail-interface">
                <div class="character-detail-header">
                    <div class="character-detail-title">
                        <div class="character-detail-icon">${classIcon}</div>
                        <div class="character-detail-name-block">
                            <h1 class="character-detail-name">${character.name}</h1>
                            <p class="character-detail-subtitle">Level ${character.level} ${TextManager.getText(`race_${character.race.toLowerCase()}`, character.race)} ${TextManager.getText(`class_${character.class.toLowerCase()}`, character.class)}</p>
                        </div>
                    </div>
                    <div class="character-detail-status">
                        <div class="status-badge status-${statusClass}">${status}</div>
                        <div class="location-badge">${location}</div>
                    </div>
                </div>
                
                <div class="character-detail-content">
                    <div class="character-detail-section">
                        <h3>Attributes</h3>
                        <div class="attributes-grid">
                            ${attributes
                              .map(
                                (attr) => `
                                <div class="attribute-item">
                                    <div class="attribute-name">${attr.abbr}</div>
                                    <div class="attribute-value">${attr.value}</div>
                                </div>
                            `
                              )
                              .join('')}
                        </div>
                    </div>
                    
                    <div class="character-detail-section">
                        <h3>Health &amp; Experience</h3>
                        <div class="health-exp-grid">
                            <div class="health-section">
                                <div class="health-label">Hit Points</div>
                                <div class="health-bar-section">
                                    <div class="hp-indicator ${hpStatusClass}">
                                        <div class="hp-bar" style="width: ${hpPercentage}%"></div>
                                    </div>
                                    <div class="hp-text">${character.currentHP}/${character.maxHP}</div>
                                </div>
                            </div>
                            <div class="exp-section">
                                <div class="exp-label">Experience</div>
                                <div class="exp-value">${character.experience || 0}</div>
                            </div>
                            ${
                              character.spellPoints !== undefined
                                ? `
                                <div class="sp-section">
                                    <div class="sp-label">Spell Points</div>
                                    <div class="sp-value">${character.currentSP || 0}/${character.spellPoints || 0}</div>
                                </div>
                            `
                                : ''
                            }
                        </div>
                    </div>
                    
                    <div class="character-detail-section">
                        <h3>Equipment</h3>
                        <div class="equipment-grid">
                            ${equipment}
                        </div>
                    </div>
                    
                    ${
                      spells
                        ? `
                        <div class="character-detail-section">
                            <h3>Memorized Spells</h3>
                            <div class="spells-section">
                                ${spells}
                            </div>
                        </div>
                    `
                        : ''
                    }
                </div>
                
                <div class="character-detail-footer">
                    <button type="button" id="close-character-detail-btn" class="action-btn secondary">
                        <span>${closeLabel}</span>
                    </button>
                </div>
            </div>
        `;
  }

  /**
   * Format character equipment for display (resolves object or string IDs cleanly)
   */
  async formatCharacterEquipment(character: any) {
    const equipment = character.equipment || {};
    const slots = [
      {
        key: 'weapon',
        name: 'Weapon',
        cyberName: 'Attack Algorithm',
        icon: '⚔️',
        cyberIcon: '🔸',
        legacyFallback: 'Standard Weapon',
        cyberFallback: 'Standard Attack Routine',
      },
      {
        key: 'armor',
        name: 'Armor',
        cyberName: 'Defense Protocol',
        icon: '🛡️',
        cyberIcon: '🔷',
        legacyFallback: 'Standard Armor',
        cyberFallback: 'Standard Defense Protocol',
      },
      {
        key: 'shield',
        name: 'Shield',
        cyberName: 'Firewall Module',
        icon: '🔰',
        cyberIcon: '🔶',
        legacyFallback: 'Standard Shield',
        cyberFallback: 'Basic Firewall',
      },
      {
        key: 'accessory',
        name: 'Accessory',
        cyberName: 'Enhancement Chip',
        icon: '💍',
        cyberIcon: '🔹',
        legacyFallback: 'Equipped Relic',
        cyberFallback: 'Enhancement Module',
      },
    ];

    const isCyberMode = typeof TextManager !== 'undefined' && TextManager.isCyberMode();
    const charInventory = Array.isArray(character.inventory) ? character.inventory : [];
    const partyInventory = Array.isArray(this.engine?.party?.inventory)
      ? this.engine.party.inventory
      : [];

    const renderedSlots = await Promise.all(
      slots.map(async (slot) => {
        const rawItem = equipment[slot.key];
        let resolvedItem: any = rawItem;

        // Resolve string IDs from inventory or IndexedDB entity catalog
        if (typeof rawItem === 'string') {
          const fromInv =
            charInventory.find((i: any) => i && (i.id === rawItem || i.templateId === rawItem)) ||
            partyInventory.find((i: any) => i && (i.id === rawItem || i.templateId === rawItem));
          if (fromInv) {
            resolvedItem = fromInv;
          } else if (!rawItem.startsWith('item_')) {
            try {
              const storeName =
                slot.key === 'weapon'
                  ? Storage.WEAPON_STORE
                  : slot.key === 'armor' || slot.key === 'shield'
                    ? Storage.ARMOR_STORE
                    : Storage.ACCESSORY_STORE;
              const fromDb = await Storage.getEntity(storeName, rawItem);
              if (fromDb) {
                resolvedItem = fromDb;
              }
            } catch {
              // Ignore catalog lookup miss
            }
          }
        }

        // Get contextual item name using TerminologyUtils if available
        let itemName = isCyberMode ? '(Uninstalled)' : 'None';
        let digitalInfo = '';

        if (resolvedItem) {
          if (typeof resolvedItem === 'string') {
            itemName = resolvedItem.startsWith('item_')
              ? isCyberMode
                ? slot.cyberFallback
                : slot.legacyFallback
              : resolvedItem;
          } else if (typeof TerminologyUtils !== 'undefined') {
            itemName = TerminologyUtils.getContextualName(resolvedItem);
          } else {
            itemName = resolvedItem.name || 'Unknown';
          }

          // Add digital classification in cyber mode
          if (isCyberMode && typeof resolvedItem === 'object') {
            if (resolvedItem.digitalClassification) {
              digitalInfo = `<span class="digital-classification">[${resolvedItem.digitalClassification}]</span>`;
            } else if (resolvedItem.programClass) {
              digitalInfo = `<span class="program-class">[${resolvedItem.programClass}]</span>`;
            } else if (resolvedItem.encryptionLevel) {
              digitalInfo = `<span class="encryption-level">[${resolvedItem.encryptionLevel}]</span>`;
            }
          }
        }

        // Get contextual slot name and icon
        const slotName = isCyberMode ? slot.cyberName : slot.name;
        const slotIcon = isCyberMode ? slot.cyberIcon : slot.icon;

        return `
                <div class="equipment-item cyber-enhanced">
                    <div class="equipment-slot">
                        <span class="equipment-icon">${slotIcon}</span>
                        ${slotName}:
                    </div>
                    <div class="equipment-details">
                        <div class="equipment-name" data-cyber-enhanced="${isCyberMode}">${itemName}</div>
                        ${digitalInfo}
                    </div>
                </div>
            `;
      })
    );

    return renderedSlots.join('');
  }

  /**
   * Format character spells for display
   */
  formatCharacterSpells(character: any) {
    const memorizedSpells = character.memorizedSpells || {};
    const hasSpells = Object.keys(memorizedSpells).length > 0;
    const isCyberMode = typeof TextManager !== 'undefined' && TextManager.isCyberMode();

    // Get contextual "no spells" message
    const noSpellsMessage = isCyberMode ? 'No subroutines loaded' : 'No spells memorized';

    if (!hasSpells) {
      return `<div class="no-spells cyber-enhanced">${noSpellsMessage}</div>`;
    }

    // Get contextual level label
    const levelLabel = isCyberMode ? 'Tier' : 'Level';

    return Object.entries(memorizedSpells)
      .map(([level, spells]) => {
        if (!spells || (spells as any).length === 0) return '';

        return `
                <div class="spell-level program-tier">
                    <h4 class="tier-header">
                        <span class="tier-icon">${isCyberMode ? '📊' : '🔮'}</span>
                        ${levelLabel} ${level}
                    </h4>
                    <div class="spell-list program-suite">
                        ${(spells as any)
                          .map((spell: any) => {
                            // Get contextual spell name
                            let spellName = 'Unknown';
                            let digitalInfo = '';

                            if (typeof spell === 'string') {
                              spellName = spell;
                            } else if (typeof TerminologyUtils !== 'undefined') {
                              spellName = TerminologyUtils.getContextualName(spell);
                            } else {
                              spellName = spell.name || 'Unknown Spell';
                            }

                            // Add program type information in cyber mode
                            if (isCyberMode && typeof spell === 'object') {
                              if (spell.programType) {
                                digitalInfo = `<span class="program-type">[${spell.programType}]</span>`;
                              } else if (spell.executionMethod) {
                                digitalInfo = `<span class="execution-method">[${spell.executionMethod}]</span>`;
                              } else if (spell.algorithmClass) {
                                digitalInfo = `<span class="algorithm-class">[${spell.algorithmClass}]</span>`;
                              }
                            }

                            return `
                                <div class="spell-item cyber-enhanced" data-cyber-enhanced="${isCyberMode}">
                                    <div class="spell-name">${spellName}</div>
                                    ${digitalInfo}
                                </div>
                            `;
                          })
                          .join('')}
                    </div>
                </div>
            `;
      })
      .join('');
  }

  /**
   * Set up event listeners for character detail modal
   */
  setupCharacterDetailEventListeners() {
    const modalBody = this.characterDetailModal.getBody();

    // Close button
    const closeBtn = modalBody.querySelector('#close-character-detail-btn');
    if (closeBtn) {
      closeBtn.addEventListener('click', () => {
        this.hideCharacterDetails();
      });
    }
  }

  /**
   * Create character roster modal content
   */
  async createCharacterRosterContent(characters: CharacterData[]) {
    // Filter lost characters for memorial section
    const lostCharacters = characters.filter((character: any) =>
      this.isCharacterPermanentlyLost(character)
    );

    // Load all parties/strike teams first (including lost/camped ones)
    const allParties = await Storage.loadAllParties();

    // First pass: load member counts for sorting
    const partiesWithCounts = await Promise.all(
      (allParties as any).map(async (party: any) => {
        let aliveCount = 0;

        if (party.memberIds && party.memberIds.length > 0) {
          for (const memberId of party.memberIds) {
            try {
              const character = await Storage.loadCharacter(memberId);
              if (character && !this.isCharacterPermanentlyLost(character)) {
                aliveCount++;
              }
            } catch {
              // Ignore loading errors for counting
            }
          }
        }

        return {
          party: party,
          aliveCount: aliveCount,
        };
      })
    );

    // Sort parties by alive member count (largest first)
    const sortedParties = partiesWithCounts
      .sort((a, b) => b.aliveCount - a.aliveCount)
      .map((item) => item.party);

    // Build strike team data by loading each team's members
    const strikeTeamData: any[] = [];
    let totalActiveCharacters = 0;

    for (const party of sortedParties) {
      // Load all characters for this party
      const partyMembers: any[] = [];

      if (party.memberIds && party.memberIds.length > 0) {
        for (const memberId of party.memberIds) {
          try {
            const character = await Storage.loadCharacter(memberId);
            if (character && !this.isCharacterPermanentlyLost(character)) {
              partyMembers.push(character);
            }
          } catch (error: any) {
            console.warn(`Failed to load character ${memberId}:`, error);
          }
        }
      }

      // Include ALL teams, even if they have no active members (shows empty teams)
      strikeTeamData.push({
        party: party,
        members: partyMembers,
      });
      totalActiveCharacters += partyMembers.length;
    }

    const hasActiveCharacters = totalActiveCharacters > 0;
    const hasLostCharacters = lostCharacters.length > 0;

    // Build content for each strike team
    let strikeTeamContent = '';

    for (const teamData of strikeTeamData) {
      strikeTeamContent += await this.createStrikeTeamSection(teamData.party, teamData.members);
    }

    return `
            <div class="roster-interface">
                <div class="roster-header">
                    <p class="roster-subtitle">
                        <span data-text-key="character_roster_subtitle">All Created Characters</span>
                        <span class="character-count">(${totalActiveCharacters})</span>
                    </p>
                </div>
                
                <div class="roster-content">
                    ${
                      hasActiveCharacters
                        ? `
                        <div class="strike-teams-container">
                            ${strikeTeamContent}
                        </div>
                    `
                        : `
                        <div class="no-characters">
                            <div class="no-characters-icon">⚔️</div>
                            <h3 data-text-key="no_characters_created">No Characters Created</h3>
                            <p data-text-key="visit_training_grounds">Visit the Training Grounds to create your first adventurer!</p>
                        </div>
                    `
                    }
                </div>
                
                ${
                  hasLostCharacters
                    ? `
                    <div class="roster-memorial-section">
                        <button id="view-lost-characters-btn" class="action-btn memorial">
                            <div class="btn-icon">💀</div>
                            <div class="btn-text">
                                <span class="btn-title">
                                    <span data-text-key="lost_characters">Fallen Heroes</span>
                                    <span class="btn-count">(${lostCharacters.length})</span>
                                </span>
                            </div>
                        </button>
                    </div>
                `
                    : ''
                }
                
                <div class="roster-footer">
                    <button id="close-roster-btn" class="action-btn secondary">
                        <span data-text-key="back_to_training_grounds">← Back to Training Grounds</span>
                    </button>
                </div>
            </div>
        `;
  }

  /**
   * Create a strike team section with header and character cards
   */
  async createStrikeTeamSection(party: any, characters: CharacterData[]) {
    // Determine the team name and status
    let teamName = 'Uninstalled';
    let teamIcon = '📋'; // Manifest icon for all teams
    let teamStatusClass = 'disconnected'; // Keep CSS class as disconnected but display as Uninstalled

    if (party) {
      teamName = party.name || 'Unnamed Strike Team';
      teamIcon = '📋'; // Manifest icon for all teams
      teamStatusClass = party.isLost ? 'lost' : party.campId ? 'camping' : 'active';
    }

    // Create character cards using the new summary card style
    let memberContent;

    if (characters.length > 0) {
      const characterCards = characters.map((character: any) =>
        this.createSummaryCharacterCard(character)
      );
      memberContent = characterCards.join('');
    } else {
      memberContent = `
                <div class="empty-team-message">
                    <div class="empty-team-icon">👻</div>
                    <div class="empty-team-text">No active members</div>
                </div>
            `;
    }

    return `
            <div class="strike-team-section ${teamStatusClass}">
                <div class="strike-team-header">
                    <div class="team-icon">${teamIcon}</div>
                    <div class="team-name">${teamName}</div>
                    <div class="team-member-count">(${characters.length})</div>
                </div>
                <div class="strike-team-members">
                    ${memberContent}
                </div>
            </div>
        `;
  }

  /**
   * Create a character card for the roster
   */
  async createCharacterCard(character: CharacterData) {
    // Determine character location
    const location = this.getCharacterLocation(character);

    // Determine character status with proper styling and terminology
    const rawStatus = character.status || 'Alive';
    let displayStatus: string = rawStatus;

    // Map status to contextual terminology
    if (typeof TextManager !== 'undefined') {
      switch (rawStatus.toLowerCase()) {
        case 'ok':
        case 'alive':
          displayStatus = TextManager.getText('character_status_ok');
          break;
        case 'unconscious':
          displayStatus = TextManager.getText('character_status_unconscious');
          break;
        case 'dead':
          displayStatus = TextManager.getText('character_status_dead');
          break;
        case 'ashes':
          displayStatus = TextManager.getText('character_status_ashes');
          break;
        case 'lost':
          displayStatus = TextManager.getText('character_status_lost');
          break;
        default:
          displayStatus = rawStatus;
      }
    }

    const statusClass = rawStatus.toLowerCase().replace(/\s+/g, '-');

    // Get class icon (implement later if icons are available)
    const classIcon = this.getClassIcon(character.class);

    // Get contextual race and class names
    const raceName =
      typeof TextManager !== 'undefined'
        ? TextManager.getText(`race_${character.race.toLowerCase()}`)
        : character.race;
    const className =
      typeof TextManager !== 'undefined'
        ? TextManager.getText(`class_${character.class.toLowerCase()}`)
        : character.class;

    // Calculate HP percentage for health indicator
    const hpPercentage =
      character.maxHP > 0 ? Math.round((character.currentHP / character.maxHP) * 100) : 100;
    const hpStatusClass =
      hpPercentage > 75
        ? 'excellent'
        : hpPercentage > 50
          ? 'good'
          : hpPercentage > 25
            ? 'wounded'
            : 'critical';

    return `
            <div class="character-roster-card" data-character-id="${character.id}">
                <div class="character-card-header">
                    <div class="class-icon">${classIcon}</div>
                    <div class="character-card-name">${character.name}</div>
                    <div class="character-card-level">Lvl ${character.level}</div>
                </div>
                
                <div class="character-card-info">
                    <div class="character-card-race-class">${raceName} ${className}</div>
                    <div class="character-card-location">
                        <span class="location-label">Location:</span>
                        <span class="location-value">${location}</span>
                    </div>
                    <div class="character-card-status">
                        <span class="status-label">Status:</span>
                        <span class="status-value status-${statusClass}">${displayStatus}</span>
                    </div>
                </div>
                
                <div class="character-card-health">
                    <div class="hp-indicator ${hpStatusClass}">
                        <div class="hp-bar" style="width: ${hpPercentage}%"></div>
                    </div>
                    <div class="hp-text">${character.currentHP}/${character.maxHP} HP</div>
                </div>
            </div>
        `;
  }

  /**
   * Get character location string
   */
  getCharacterLocation(character: any) {
    if (character.location) {
      if (character.location.dungeon) {
        const { floor, x, y } = character.location;
        const dungeonName =
          typeof TextManager !== 'undefined' ? TextManager.getText('dungeon') : 'Dungeon';
        const levelLabel =
          typeof TextManager !== 'undefined' ? TextManager.getText('level') : 'Lvl';
        return `${dungeonName} (${levelLabel}.${floor} ${x},${y})`;
      }
      return (
        character.location.area ||
        (typeof TextManager !== 'undefined'
          ? TextManager.getText('character_location_town')
          : 'Town')
      );
    }

    // Derive live location from active party and dungeon state
    const inActiveParty = this.engine?.party?.members?.some((m: any) => m.id === character.id);
    if (inActiveParty) {
      const state = this.engine?.gameState?.currentState;
      if (state === 'playing' || state === 'combat') {
        const floor = this.engine?.dungeon?.currentFloor || 1;
        const dungeonName =
          typeof TextManager !== 'undefined'
            ? TextManager.getText('dungeon', 'Dungeon')
            : 'Dungeon';
        return `${dungeonName} · Floor ${floor}`;
      }
      const townLabel =
        typeof TextManager !== 'undefined' ? TextManager.getText('town', 'Town') : 'Town';
      return `${townLabel} (Active Squad)`;
    }

    if (character.lastKnownLocation && String(character.status || '').toLowerCase() === 'lost') {
      return `Lost (${character.lastKnownLocation})`;
    }

    return typeof TextManager !== 'undefined'
      ? TextManager.getText('character_location_town', 'Town')
      : 'Town';
  }

  /**
   * Get class icon for character
   */
  getClassIcon(characterClass: string) {
    const classIcons = {
      Fighter: '⚔️',
      Mage: '🔮',
      Priest: '✨',
      Thief: '🗡️',
      Bishop: '🔯',
      Samurai: '🗾',
      Lord: '👑',
      Ninja: '🥷',
    };

    return (classIcons as Record<string, string>)[characterClass] || '⚔️';
  }

  /**
   * Show lost agents memorial modal
   */
  async showLostAgentsModal() {
    try {
      // Get all characters from storage and filter for lost ones
      const allCharacters = await Storage.loadAllCharacters();
      const lostCharacters = (allCharacters as any).filter((character: any) =>
        this.isCharacterPermanentlyLost(character)
      );

      console.log(`Loading lost agents memorial: ${lostCharacters.length} lost characters found`);

      // Create modal content
      const lostAgentsContent = await this.createLostAgentsContent(lostCharacters);
      console.log('Lost agents content created successfully');

      // Create and show modal with consistent sizing
      this.lostAgentsModal = new Modal({
        className: 'modal lost-agents-modal memorial-modal character-roster-modal',
        closeOnEscape: true,
        closeOnBackdrop: true,
      });

      // Set up close callback
      this.lostAgentsModal.setOnClose(() => {
        this.hideLostAgentsModal();
      });

      // Get dynamic title from TextManager
      const modalTitle =
        typeof TextManager !== 'undefined'
          ? TextManager.getText('lost_characters')
          : 'Fallen Heroes';

      this.lostAgentsModal.create(lostAgentsContent, modalTitle);
      this.lostAgentsModal.show();

      // Apply TextManager to modal content
      this.applyGlobalTextManager();

      // Register callback for dynamic updates when mode changes
      this.lostAgentsModeChangeCallback = () => {
        if (this.lostAgentsModal && this.lostAgentsModal.isVisible) {
          this.refreshLostAgentsContent(lostCharacters);
        }
      };

      if (typeof TextManager !== 'undefined') {
        TextManager.onModeChange(this.lostAgentsModeChangeCallback);
      }

      // Add event listeners after modal is created
      this.setupLostAgentsEventListeners();
    } catch (error: any) {
      console.error('Failed to show lost agents modal:', error);
      this.addMessage('Failed to load lost agents memorial', 'error');
    }
  }

  /**
   * Hide lost agents modal
   */
  hideLostAgentsModal() {
    if (this.lostAgentsModal) {
      this.lostAgentsModal.hide();
      this.lostAgentsModal = null;
    }

    // Clean up TextManager callback
    if (this.lostAgentsModeChangeCallback && typeof TextManager !== 'undefined') {
      TextManager.offModeChange(this.lostAgentsModeChangeCallback);
      this.lostAgentsModeChangeCallback = null;
    }
  }

  /**
   * Create lost agents modal content
   */
  async createLostAgentsContent(lostCharacters: CharacterData[]) {
    console.log('Creating lost character cards for', lostCharacters.length, 'characters');
    const lostCharacterCards = await Promise.all(
      lostCharacters.map((character: any) => this.createLostCharacterCard(character))
    );
    console.log('Lost character cards created successfully');

    const hasLostCharacters = lostCharacters.length > 0;

    return `
            <div class="roster-interface memorial-interface">
                <div class="roster-header memorial-header">
                    <p class="roster-subtitle memorial-subtitle">
                        <span data-text-key="lost_characters_subtitle">Agents Lost in the Corrupted Network</span>
                        <span class="character-count memorial-count">(${lostCharacters.length})</span>
                    </p>
                </div>
                
                <div class="roster-content memorial-content">
                    ${
                      hasLostCharacters
                        ? `
                        <div class="character-grid memorial-character-grid">
                            ${lostCharacterCards.join('')}
                        </div>
                    `
                        : `
                        <div class="no-characters no-lost-characters">
                            <div class="no-characters-icon">🕊️</div>
                            <h3 data-text-key="no_lost_characters">No Fallen Heroes</h3>
                            <p data-text-key="no_lost_characters_message">No heroes have been lost to the dungeon.</p>
                        </div>
                    `
                    }
                </div>
                
                <div class="roster-footer memorial-footer">
                    <button id="close-lost-agents-btn" class="action-btn secondary">
                        <span data-text-key="back_to_character_roster">← Back to Character Roster</span>
                    </button>
                </div>
            </div>
        `;
  }

  /**
   * Create a lost character card for the memorial
   */
  async createLostCharacterCard(character: CharacterData) {
    // Determine character location with memorial context
    const lastSeenLocation = this.getLostCharacterLocation(character);

    // Get contextual race and class names
    const raceName =
      typeof TextManager !== 'undefined'
        ? TextManager.getText(`race_${character.race.toLowerCase()}`)
        : character.race;
    const className =
      typeof TextManager !== 'undefined'
        ? TextManager.getText(`class_${character.class.toLowerCase()}`)
        : character.class;

    // Get class icon
    const classIcon = this.getClassIcon(character.class);

    return `
            <div class="character-roster-card memorial-character-card clickable-card" data-character-id="${character.id}">
                <div class="character-card-header">
                    <div class="class-icon">${classIcon}</div>
                    <div class="character-card-name">${character.name}</div>
                    <div class="character-card-level">Lvl ${character.level}</div>
                </div>
                
                <div class="character-card-info">
                    <div class="character-card-race-class">${raceName} ${className}</div>
                    <div class="character-card-location">
                        <span class="location-label" data-text-key="character_last_seen">Last Seen:</span>
                        <span class="location-value">${lastSeenLocation}</span>
                    </div>
                    <div class="character-card-status">
                        <span class="status-label">Status:</span>
                        <span class="status-value status-lost" data-text-key="character_status_lost">Lost</span>
                    </div>
                </div>
                
                <div class="character-card-health memorial-card-status">
                    <div class="memorial-status-indicator">
                        <div class="memorial-icon">💀</div>
                        <div class="memorial-text" data-text-key="lost_in_dungeon">Lost in Dungeon</div>
                    </div>
                </div>
                
                <button class="memorial-redact-btn action-btn danger small" data-character-id="${character.id}" title="Remove from Memorial">
                    <span data-text-key="remove_from_memorial">Redact</span>
                </button>
            </div>
        `;
  }

  /**
   * Get lost character location with memorial context
   */
  getLostCharacterLocation(character: any) {
    // For memorial display, show where they were lost
    if (character.location) {
      if (character.location.dungeon) {
        const { floor } = character.location;
        const dungeonName =
          typeof TextManager !== 'undefined'
            ? TextManager.getText('lost_in_dungeon')
            : 'Lost in Dungeon';
        const levelLabel =
          typeof TextManager !== 'undefined' ? TextManager.getText('level') : 'Level';
        return `${dungeonName} - ${levelLabel} ${floor}`;
      }
      return (
        character.location.area ||
        (typeof TextManager !== 'undefined'
          ? TextManager.getText('character_location_town')
          : 'Town')
      );
    }
    return typeof TextManager !== 'undefined'
      ? TextManager.getText('lost_in_dungeon')
      : 'Lost in Dungeon';
  }

  /**
   * Set up event listeners for lost agents modal
   */
  setupLostAgentsEventListeners() {
    const modalBody = this.lostAgentsModal.getBody();

    // Close button
    const closeBtn = modalBody.querySelector('#close-lost-agents-btn');
    if (closeBtn) {
      closeBtn.addEventListener('click', () => {
        if (this.engine?.audioManager) {
          this.engine.audioManager.playSoundEffect('buttonClick');
        }
        this.hideLostAgentsModal();
      });
    }

    // Card click handlers for viewing character details
    const characterCards = modalBody.querySelectorAll('.memorial-character-card.clickable-card');
    characterCards.forEach((card: Element) => {
      card.addEventListener('click', (e: Event) => {
        // Check if the click target is the redact button or its child elements
        if ((e.target as HTMLElement).closest('.memorial-redact-btn')) {
          return; // Don't open details if clicking redact button
        }

        const characterId = (card as HTMLElement).dataset.characterId;
        if (this.engine?.audioManager) {
          this.engine.audioManager.playSoundEffect('buttonClick');
        }
        if (characterId) this.showCharacterDetails(characterId);
      });
    });

    // Integrated Redact buttons
    const redactButtons = modalBody.querySelectorAll('.memorial-redact-btn');
    redactButtons.forEach((button: Element) => {
      button.addEventListener('click', async (e: Event) => {
        e.stopPropagation(); // Prevent card click event
        const characterId = (button as HTMLElement).dataset.characterId;
        if (this.engine?.audioManager) {
          this.engine.audioManager.playSoundEffect('buttonClick');
        }
        if (characterId) await this.forgetLostCharacter(characterId);
      });
    });
  }

  /**
   * Permanently delete a lost character from memory
   */
  async forgetLostCharacter(characterId: string) {
    try {
      // Load character to confirm they are lost
      const character = await Storage.loadCharacter(characterId);
      if (!character) {
        this.addMessage('Character not found', 'error');
        return;
      }

      if (!this.isCharacterPermanentlyLost(character)) {
        this.addMessage('Can only forget permanently lost characters', 'error');
        return;
      }

      // Show delete character confirmation modal
      this.showDeleteCharacterConfirmation(characterId);
    } catch (error: any) {
      console.error('Failed to forget lost character:', error);
      this.addMessage('Failed to remove character from memorial', 'error');
    }
  }

  /**
   * Refresh lost agents content for mode changes
   */
  async refreshLostAgentsContent(lostCharacters: CharacterData[]) {
    if (!this.lostAgentsModal) return;

    try {
      // Regenerate content with current mode
      const lostAgentsContent = await this.createLostAgentsContent(lostCharacters);

      // Update modal title
      const modalTitle =
        typeof TextManager !== 'undefined'
          ? TextManager.getText('lost_characters')
          : 'Fallen Heroes';

      // Update modal content
      const modalBody = this.lostAgentsModal.getBody();
      if (modalBody) {
        modalBody.innerHTML = lostAgentsContent;
      }

      // Update modal title if header exists
      const modalHeader = this.lostAgentsModal.element?.querySelector('.modal-header h2');
      if (modalHeader) {
        modalHeader.textContent = modalTitle;
      }

      // Reapply TextManager to new content
      this.applyGlobalTextManager();

      // Reattach event listeners
      this.setupLostAgentsEventListeners();
    } catch (error: any) {
      console.error('Failed to refresh lost agents content:', error);
    }
  }

  /**
   * Show delete character confirmation modal
   */
  async showDeleteCharacterConfirmation(characterId: string) {
    try {
      // Load character data
      const character = await Storage.loadCharacter(characterId);
      if (!character) {
        this.addMessage('Character not found', 'error');
        return;
      }

      // Get contextual race and class names
      const raceName =
        typeof TextManager !== 'undefined'
          ? TextManager.getText(`race_${(character as any).race.toLowerCase()}`)
          : (character as any).race;
      const className =
        typeof TextManager !== 'undefined'
          ? TextManager.getText(`class_${(character as any).class.toLowerCase()}`)
          : (character as any).class;

      // Get last known location
      const lastLocation = this.getLostCharacterLocation(character);

      // Create template strings for dynamic content
      const characterDetail =
        typeof TextManager !== 'undefined'
          ? TextManager.getText('forget_character_detail')
              .replace('{name}', (character as any).name)
              .replace('{race}', raceName)
              .replace('{class}', className)
          : `Forgetting ${(character as any).name} (${raceName} ${className}) will remove all records permanently.`;

      const locationDetail =
        typeof TextManager !== 'undefined'
          ? TextManager.getText('character_last_location').replace('{location}', lastLocation)
          : `Last seen in ${lastLocation}`;

      const deleteContent = `
                <div class="delete-confirmation-content">
                    <div class="warning-header">
                        <div class="warning-icon">💀</div>
                        <h3 data-text-key="delete_character_title">Forget Hero</h3>
                    </div>
                    
                    <div class="warning-content">
                        <p data-text-key="delete_character_confirm">Are you sure you want to forget this fallen hero?</p>
                        <p class="character-name"><strong>${(character as any).name}</strong></p>
                        <p class="character-details">${characterDetail}</p>
                        <p class="character-location">${locationDetail}</p>
                        <div class="danger-warning">
                            <div class="danger-icon">🚨</div>
                            <p data-text-key="delete_character_warning">This hero's memory will be lost forever. This action cannot be undone.</p>
                        </div>
                    </div>
                    
                    <div class="confirmation-actions">
                        <button id="cancel-delete-character-btn" class="action-btn secondary">Cancel</button>
                        <button id="confirm-delete-character-btn" class="action-btn danger">
                            <span data-text-key="delete_character_button">Forget Hero</span>
                        </button>
                    </div>
                </div>
            `;

      this.deleteCharacterModal = new Modal({
        className: 'modal delete-confirmation-modal character-delete-modal',
        closeOnEscape: true,
        closeOnBackdrop: false,
      });

      this.deleteCharacterModal.create(deleteContent);
      this.deleteCharacterModal.show();

      // Play warning sound effect
      if (this.engine?.audioManager) {
        this.engine.audioManager.playSoundEffect('deletePartyWarning');
      }

      // Apply TextManager to modal content
      if (typeof TextManager !== 'undefined') {
        const modalBody = this.deleteCharacterModal.getBody();
        const textElements = modalBody.querySelectorAll('[data-text-key]');
        textElements.forEach((element: Element) => {
          const textKey = element.getAttribute('data-text-key');
          if (textKey) {
            TextManager.applyToElement(element as HTMLElement, textKey);
          }
        });
      }

      // Event listeners
      const modalBody = this.deleteCharacterModal.getBody();
      const cancelBtn = modalBody.querySelector('#cancel-delete-character-btn');
      const confirmBtn = modalBody.querySelector('#confirm-delete-character-btn');

      if (cancelBtn) {
        cancelBtn.addEventListener('click', () => {
          if (this.engine?.audioManager) {
            this.engine.audioManager.playSoundEffect('buttonClick');
          }
          this.deleteCharacterModal.hide();
          this.deleteCharacterModal = null;
        });
      }

      if (confirmBtn) {
        confirmBtn.addEventListener('click', async () => {
          if (this.engine?.audioManager) {
            this.engine.audioManager.playSoundEffect('partyWipe');
          }
          await this.executeCharacterDeletion(characterId);
          this.deleteCharacterModal.hide();
          this.deleteCharacterModal = null;
        });
      }
    } catch (error: any) {
      console.error('Error showing delete character confirmation:', error);
      this.addMessage('Failed to show delete confirmation', 'error');
    }
  }

  /**
   * Execute character deletion with proper state management
   */
  async executeCharacterDeletion(characterId: string) {
    try {
      // Load character for final message
      const character = await Storage.loadCharacter(characterId);
      const characterName = character ? (character as any).name : 'Unknown Character';

      // Permanently delete the character
      await Storage.deleteCharacter(characterId);

      const memorialText =
        typeof TextManager !== 'undefined' && TextManager.isCyberMode()
          ? 'Agent data redacted from memory banks'
          : 'Hero forgotten from the memorial';

      this.addMessage(`${characterName}: ${memorialText}`, 'warning');

      // Refresh the lost agents modal
      const allCharacters = await Storage.loadAllCharacters();
      const lostCharacters = (allCharacters as any).filter((char: any) =>
        this.isCharacterPermanentlyLost(char)
      );

      await this.refreshLostAgentsContent(lostCharacters);

      // If no lost characters remain, close the modal
      if (lostCharacters.length === 0) {
        this.hideLostAgentsModal();
        // Also refresh the character roster if it's open
        if (this.rosterModal && this.rosterModal.isVisible) {
          await this.refreshCharacterRosterContent(allCharacters);
        }
      }
    } catch (error: any) {
      console.error('Failed to delete character:', error);
      this.addMessage('Failed to delete character', 'error');
    }
  }

  /**
   * Check if character is permanently lost (memorial eligible)
   */
  isCharacterPermanentlyLost(character: CharacterData) {
    return Helpers.isPermanentlyLost(character);
  }

  /**
   * Check if character is dead (any death state)
   */
  isCharacterDead(character: CharacterData) {
    return Helpers.isDead(character);
  }

  /**
   * Check if character is alive and functional
   */
  isCharacterAlive(character: CharacterData) {
    return Helpers.isAlive(character);
  }

  /**
   * Show combat interface
   */
  showCombatInterface() {
    this.addMessage('Combat started!', 'combat');

    // Disable movement controls during combat
    Object.values(this.controlButtons).forEach((button) => {
      if ((button && button.id.includes('move')) || button.id.includes('turn')) {
        button.disabled = true;
      }
    });

    // Create combat interface in viewport
    this.createCombatInterface();

    // Clear existing timeout
    if (this.playerCheckTimeout) clearTimeout(this.playerCheckTimeout);

    // Check if it's a player turn after interface is ready
    this.playerCheckTimeout = setTimeout(() => this.checkForPlayerTurn(), 100);
  }

  /**
   * Create combat interface in viewport
   */
  createCombatInterface() {
    const viewport = document.getElementById('viewport');
    if (!viewport) return;

    // Hide contextual exploration prompt during combat
    const promptEl = document.getElementById('contextual-prompt');
    if (promptEl) promptEl.style.display = 'none';

    const isCyber = TextManager.isCyberMode();

    // Transparent floating HUD layered directly over the live 3D combat corridor
    viewport.innerHTML = `
      <div id="combat-interface" class="combat-interface">
        <div class="combat-top-cluster">
          <div class="combat-enemy-plate">
            <div class="combat-plate-row">
              <div class="monster-name" id="monster-name">Hostile Target</div>
              <div class="wave-display" id="wave-display">${isCyber ? 'Wave 1' : 'Encounter'}</div>
            </div>
            <div class="enemy-hp-track">
              <div class="enemy-hp-fill" id="enemy-hp-fill" style="width: 100%;"></div>
            </div>
            <div class="monster-status" id="monster-status">Active</div>
          </div>
          <div class="encounter-message" id="encounter-message" style="display: none;"></div>
        </div>

        <!-- Retained for Wireframe fallback mode only -->
        <div class="combat-monster-visual" id="combat-monster-visual">
          <canvas id="monster-portrait-canvas" width="480" height="480" style="display: none;"></canvas>
          <div class="monster-ascii-art" id="monster-ascii-art"></div>
        </div>

        <!-- Floating Bottom Tactical Action Dock -->
        <div class="combat-actions-context" id="combat-actions-context">
          <div class="action-context-header" id="action-context-header">
            <h3>Select Action</h3>
            <span class="combat-turn-hint">Keys 1–5</span>
          </div>
          <div class="action-buttons" id="action-buttons">
            <button id="combat-attack" class="combat-action-btn" data-action="attack" type="button">
              <span class="action-number">1</span>
              <span class="action-text" data-text-key="combat_fight">${TextManager.getText('combat_fight', 'Attack')}</span>
            </button>
            <button id="combat-defend" class="combat-action-btn" data-action="defend" type="button">
              <span class="action-number">2</span>
              <span class="action-text" data-text-key="combat_defend">${TextManager.getText('combat_defend', 'Defend')}</span>
            </button>
            <button id="combat-cast-spell" class="combat-action-btn" data-action="cast-spell" type="button">
              <span class="action-number">3</span>
              <span class="action-text" data-text-key="combat_spell">${TextManager.getText('combat_spell', 'Spell')}</span>
            </button>
            <button id="combat-use-item" class="combat-action-btn" data-action="use-item" type="button">
              <span class="action-number">4</span>
              <span class="action-text" data-text-key="combat_item">${TextManager.getText('combat_item', 'Item')}</span>
            </button>
            <button id="combat-run" class="combat-action-btn" data-action="run" type="button">
              <span class="action-number">5</span>
              <span class="action-text" data-text-key="combat_run">${TextManager.getText('combat_run', 'Flee')}</span>
            </button>
          </div>
          <div class="action-enemy-turn" id="action-enemy-turn" style="display: none;">
            <div class="enemy-turn-info" id="enemy-turn-info">
              <div>
                <h3>${isCyber ? 'Hostile Process Acting' : 'Enemy Turn'}</h3>
                <div id="enemy-action-result">Preparing attack...</div>
              </div>
              <button id="combat-continue" class="combat-action-btn continue-btn" type="button">
                Continue <span class="kbd-hint">Enter</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    `;

    this.applyCombatTextManager();
    this.setupCombatEventListeners();
    this.updateCombatStatus();
  }

  /**
   * Apply TextManager to combat interface elements
   */
  applyCombatTextManager() {
    const combatRoot = document.getElementById('combat-interface');
    if (!combatRoot || typeof TextManager === 'undefined') return;
    const textElements = combatRoot.querySelectorAll('[data-text-key]');
    textElements.forEach((element) => {
      const textKey = element.getAttribute('data-text-key');
      if (textKey) {
        TextManager.applyToElement(element as HTMLElement, textKey);
      }
    });
  }

  /**
   * Setup combat event listeners (with clean single-listener lifecycle)
   */
  setupCombatEventListeners() {
    const actionButtons = document.querySelectorAll('.combat-action-btn[data-action]');

    actionButtons.forEach((button) => {
      button.addEventListener('click', async (e) => {
        const action = (e.currentTarget as HTMLElement).dataset.action;
        if (action) {
          await this.handleCombatAction(action);
        }
      });
    });

    const continueButton = document.getElementById('combat-continue');
    if (continueButton) {
      continueButton.addEventListener('click', () => {
        this.handleContinueButton();
      });
    }

    // Remove any previously registered combat keyboard listener to prevent duplicates
    if (this._combatKeydownHandler) {
      document.removeEventListener('keydown', this._combatKeydownHandler);
      this._combatKeydownHandler = null;
    }

    this._combatKeydownHandler = async (e: KeyboardEvent) => {
      if (!this.gameState || this.gameState.currentState !== 'combat') return;

      const target = e.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)
      ) {
        return;
      }

      const key = e.key;
      let action: string | null = null;

      switch (key) {
        case '1':
          action = 'attack';
          break;
        case '2':
          action = 'defend';
          break;
        case '3':
          action = 'cast-spell';
          break;
        case '4':
          action = 'use-item';
          break;
        case '5':
          action = 'run';
          break;
        case 'Enter':
        case ' ': {
          const enemyTurnDiv = document.getElementById('action-enemy-turn');
          if (enemyTurnDiv && enemyTurnDiv.style.display !== 'none') {
            e.preventDefault();
            this.handleContinueButton();
            return;
          }
          break;
        }
      }

      if (action) {
        e.preventDefault();
        await this.handleCombatAction(action);
      }
    };

    document.addEventListener('keydown', this._combatKeydownHandler);
  }

  /**
   * Handle continue button click during enemy turns
   */
  handleContinueButton() {
    console.log('Continue button clicked');

    // Play button click sound
    if (this.engine?.audioManager) {
      this.engine.audioManager.playSoundEffect('buttonClick');
    }

    // Simply update combat status and check for next turn
    // The combat system automatically advances after enemy actions
    this.updateCombatStatus();
    this.checkForPlayerTurn();
  }

  /**
   * Update combat status display
   */
  updateCombatStatus() {
    console.log('Updating combat status...');

    // Update wave indicator and monster visual
    this.updateWaveIndicator();
    this.updateMonsterVisual();

    // Update action context
    this.updateActionContext();
  }

  /**
   * Update party status is now handled in the left rail only
   */
  updatePartyStatus() {
    // Deprecated: No longer rendering party status in the central combat UI
  }

  /**
   * Update wave indicator panel
   */
  updateWaveIndicator() {
    const waveDisplayDiv = document.getElementById('wave-display');

    if (waveDisplayDiv && this.engine?.combatInterface) {
      const combat = this.engine.combatInterface.combat;

      if (combat && combat.isActive) {
        try {
          // Get wave information
          const waveInfo = combat.getCurrentEnemyPartyInfo();
          const allPartyMembers = this.engine.party.members || [];
          const enemies = combat.combatants.filter((c: any) => !allPartyMembers.includes(c));

          if (enemies.length > 0) {
            const enemyCount = enemies.length;
            const enemyType = enemyCount === 1 ? enemies[0].name : 'Enemies';
            const waveText = waveInfo
              ? ` - Wave ${waveInfo.currentWave} of ${waveInfo.totalWaves}`
              : '';

            waveDisplayDiv.textContent = `${enemyCount} ${enemyType}${waveText}`;
          } else {
            waveDisplayDiv.textContent =
              typeof TextManager !== 'undefined'
                ? TextManager.getText('no_enemies', 'No Enemies')
                : 'No Enemies';
          }
        } catch (error: any) {
          console.log('Error updating wave indicator:', error);
          waveDisplayDiv.textContent =
            typeof TextManager !== 'undefined'
              ? TextManager.getText('combat_active', 'Combat Active')
              : 'Combat Active';
        }
      } else {
        waveDisplayDiv.textContent =
          typeof TextManager !== 'undefined'
            ? TextManager.getText('loading_combat', 'Loading Combat...')
            : 'Loading Combat...';
        setTimeout(() => this.updateCombatStatus(), 500);
      }
    }
  }

  /**
   * Update monster visual panel
   */
  updateMonsterVisual() {
    const monsterCanvas = document.getElementById('monster-portrait-canvas');
    const monsterAsciiDiv = document.getElementById('monster-ascii-art');
    const monsterNameDiv = document.getElementById('monster-name');
    const monsterStatusDiv = document.getElementById('monster-status');
    const hpFill = document.getElementById('enemy-hp-fill');

    if (monsterNameDiv && monsterStatusDiv && this.engine?.combatInterface) {
      const combat = this.engine.combatInterface.combat;

      if (combat && combat.isActive) {
        try {
          const allPartyMembers = this.engine.party.members || [];
          const enemies = combat.combatants.filter(
            (c: any) => !allPartyMembers.includes(c) && (c.currentHP ?? 1) > 0
          );
          const fallbackEnemies = combat.combatants.filter(
            (c: any) => !allPartyMembers.includes(c)
          );
          const primaryEnemy = enemies[0] || fallbackEnemies[0];

          if (primaryEnemy) {
            const maxHP = Math.max(1, primaryEnemy.maxHP || 1);
            const curHP = Math.max(0, primaryEnemy.currentHP || 0);
            const ratio = Math.max(0, Math.min(1, curHP / maxHP));

            if (hpFill) {
              hpFill.style.width = `${Math.round(ratio * 100)}%`;
            }

            // Render wireframe fallback portrait ONLY if user switched to wireframe mode
            if (
              this.engine?.renderer?.renderMode === 'wireframe' &&
              monsterCanvas &&
              primaryEnemy.portraitModel
            ) {
              monsterCanvas.style.display = 'block';
              if (monsterAsciiDiv) monsterAsciiDiv.style.display = 'none';

              if (!this.portraitRenderer || this.portraitRenderer.canvas !== monsterCanvas) {
                const ctx = (monsterCanvas as HTMLCanvasElement).getContext('2d')!;
                this.portraitRenderer = new MonsterPortraitRenderer(
                  monsterCanvas as HTMLCanvasElement,
                  ctx
                );
              }

              this.portraitRenderer.renderMonsterPortrait(primaryEnemy, {
                healthRatio: ratio,
                status: primaryEnemy.status,
                recentDamage: primaryEnemy.recentDamage || false,
              });
            }

            // Display monster name cleanly in current mode
            const displayName =
              typeof TerminologyUtils !== 'undefined'
                ? TerminologyUtils.getContextualName(primaryEnemy)
                : primaryEnemy.name;

            monsterNameDiv.textContent = displayName;
            if (enemies.length > 1) {
              const badge = document.createElement('span');
              badge.style.marginLeft = '0.5rem';
              badge.style.fontSize = '0.75rem';
              badge.style.color = 'var(--ink-secondary)';
              badge.textContent = `+${enemies.length - 1} more`;
              monsterNameDiv.appendChild(badge);
            }

            const status = primaryEnemy.isUnconscious
              ? 'Staggered'
              : primaryEnemy.isDead || curHP <= 0
                ? 'Defeated'
                : 'Active';
            monsterStatusDiv.innerHTML = `<span>${status}</span><span>HP ${curHP} / ${maxHP}</span>`;
          } else {
            if (hpFill) hpFill.style.width = '0%';
            monsterNameDiv.textContent = TextManager.getText('no_enemies', 'Area Clear');
            monsterStatusDiv.textContent = TextManager.getText('wave_clear', 'Victory');
          }
        } catch (error: any) {
          console.log('Error updating monster visual:', error);
        }
      } else {
        monsterNameDiv.textContent = 'Preparing Encounter...';
        monsterStatusDiv.textContent = '';
      }
    }
  }

  /**
   * Update action context based on turn state
   */
  updateActionContext() {
    const actionButtons = document.getElementById('action-buttons');
    const enemyTurnDiv = document.getElementById('action-enemy-turn');
    const actionHeader = document.getElementById('action-context-header');

    if (!actionButtons || !enemyTurnDiv || !actionHeader) return;

    const combat = this.engine.combatInterface?.combat;
    if (!combat || !combat.isActive) {
      return;
    }

    try {
      const currentActor = combat.getCurrentActor();
      if (!currentActor) {
        return;
      }

      if (this.engine?.party) {
        this.updatePartyDisplay(this.engine.party);
      }

      const hintEl = actionHeader.querySelector('.combat-turn-hint');
      if (currentActor.isPlayer) {
        actionButtons.style.display = 'grid';
        enemyTurnDiv.style.display = 'none';
        actionHeader.querySelector('h3')!.textContent = `${currentActor.combatant.name}'s Turn`;
        if (hintEl) hintEl.textContent = 'Keys 1–5';
      } else {
        actionButtons.style.display = 'none';
        enemyTurnDiv.style.display = 'flex';
        actionHeader.querySelector('h3')!.textContent = `${currentActor.combatant.name} Acting`;
        if (hintEl) hintEl.textContent = 'Press Enter';
      }
    } catch (error: any) {
      console.log('Error updating action context:', error);
      actionButtons.style.display = 'grid';
      enemyTurnDiv.style.display = 'none';
    }
  }

  /**
   * Handle combat action selection
   */
  async handleCombatAction(action: string) {
    if (this.engine?.audioManager) {
      this.engine.audioManager.playSoundEffect('buttonClick');
    }

    this.disableCombatButtons();

    if (this.engine?.combatInterface) {
      await this.processCombatAction(action);
    }
  }

  /**
   * Process combat action and trigger 3D enemy hit/death feedback & damage popups
   */
  async processCombatAction(action: string) {
    const combat = this.engine.combatInterface.combat;
    if (!combat || !combat.isActive) {
      this.addMessage('Combat system not ready!', 'error');
      return;
    }

    const currentActor = combat.getCurrentActor();
    if (!currentActor) {
      this.addMessage('No current actor!', 'error');
      return;
    }

    if (!currentActor.isPlayer) {
      this.processMonsterTurn(currentActor.combatant);
      return;
    }

    const actionData: Record<string, any> = {
      type: action,
      attacker: currentActor.combatant,
    };

    let targetEnemy: any = null;

    switch (action) {
      case 'attack': {
        const enemies = combat.combatants.filter(
          (c: any) => !this.engine.party.aliveMembers.includes(c) && c.isAlive
        );
        if (enemies.length > 0) {
          targetEnemy = enemies[0];
          actionData.target = targetEnemy;
          actionData.type = 'attack';
        } else {
          this.addMessage('No enemies to attack!', 'error');
          this.enableCombatButtons();
          return;
        }
        break;
      }

      case 'defend':
        actionData.type = 'defend';
        actionData.defender = currentActor.combatant;
        break;

      case 'run':
      case 'flee':
        actionData.type = 'disconnect';
        actionData.character = currentActor.combatant;
        break;

      default:
        this.addMessage(`${action} is not available for this hero right now.`, 'warning');
        this.enableCombatButtons();
        return;
    }

    const hpBefore = targetEnemy ? targetEnemy.currentHP : 0;
    const result = await combat.processAction(actionData);

    // Trigger punchy 3D combat juice & floating damage popups!
    if (actionData.type === 'attack' && targetEnemy) {
      const dmg = Math.max(0, result.damage ?? hpBefore - (targetEnemy.currentHP ?? 0));
      if (dmg > 0) {
        if ((targetEnemy.currentHP ?? 0) <= 0) {
          this.engine?.renderer?.triggerCombatEnemyDeath(0);
        } else {
          this.engine?.renderer?.triggerCombatEnemyHit(0);
        }
        const isCrit = Boolean(result.critical || result.isCritical);
        this.spawnDamagePopup(isCrit ? `CRIT -${dmg}!` : `-${dmg}`, isCrit ? 'crit' : 'damage');
      } else {
        this.spawnDamagePopup('MISS', 'miss');
      }
    } else if (actionData.type === 'defend') {
      this.spawnDamagePopup('GUARD', 'heal');
    }

    if (result.message) {
      this.addMessage(result.message, 'combat');
    }

    this.updateMonsterVisual();

    if (result.combatEnded) {
      setTimeout(async () => {
        await this.handleCombatEnd(result.winner);
      }, 420);
      return;
    }

    setTimeout(() => {
      this.updateCombatStatus();
      this.checkForPlayerTurn();
    }, 180);
  }

  /**
   * Process monster AI turn with 3D attack lunge & camera shake feedback
   */
  processMonsterTurn(monster: any) {
    if (!this.engine.combatInterface) {
      this.addMessage('Combat system not ready!', 'error');
      return;
    }

    this.showEnemyTurnInterface(monster);

    setTimeout(async () => {
      try {
        // Trigger 3D enemy attack lunge!
        this.engine?.renderer?.triggerCombatEnemyAttack(0);

        const aiResult = await this.engine.combatInterface.processAITurn(monster);

        if (aiResult && typeof aiResult === 'object') {
          const dmg = aiResult.damage || aiResult.result?.damage || 0;
          if (dmg > 0) {
            this.engine?.renderer?.triggerCameraShake(0.22);
            this.spawnDamagePopup(`-${dmg}`, 'enemy-hit');
          }

          if (this.engine?.party) {
            this.updatePartyDisplay(this.engine.party);
          }

          if (aiResult.combatEnded) {
            await this.handleCombatEnd(aiResult.winner);
            return;
          }

          this.showEnemyActionResult(monster, aiResult);
        } else {
          this.showEnemyActionResult(monster, {
            action: 'failed',
            result: 'The enemy hesitates.',
          });
        }
      } catch (error: any) {
        console.error('Error processing monster turn:', error);
        this.showEnemyActionResult(monster, {
          action: 'failed',
          result: 'The enemy stumbles.',
        });
      }
    }, 520);
  }

  /**
   * Show enemy turn interface
   */
  showEnemyTurnInterface(monster: any) {
    const actionButtons = document.getElementById('action-buttons');
    const enemyTurnDiv = document.getElementById('action-enemy-turn');
    const actionHeader = document.getElementById('action-context-header');
    const enemyActionResult = document.getElementById('enemy-action-result');
    const continueButton = document.getElementById('combat-continue');

    if (actionButtons && enemyTurnDiv && actionHeader) {
      // Hide player actions, show enemy turn
      actionButtons.style.display = 'none';
      enemyTurnDiv.style.display = 'block';
      actionHeader.querySelector('h3')!.textContent = 'Enemy Turn';

      // Show "processing" message
      if (enemyActionResult) {
        enemyActionResult.innerHTML = `<div class="enemy-action-processing">${monster.name} is preparing to act...</div>`;
      }

      // Disable continue button until action is complete
      if (continueButton) {
        (continueButton as any).disabled = true;
        continueButton.style.opacity = '0.5';
      }
    }
  }

  /**
   * Show enemy action result and enable continue
   */
  showEnemyActionResult(monster: any, aiResult: any) {
    const enemyActionResult = document.getElementById('enemy-action-result');
    const continueButton = document.getElementById('combat-continue');

    if (enemyActionResult) {
      let resultMessage = '';

      if (aiResult.action) {
        switch (aiResult.action) {
          case 'attack':
            const target = aiResult.target ? aiResult.target.name : 'party member';
            const damage = aiResult.damage || 0;
            resultMessage = `${monster.name} attacks ${target} for ${damage} damage!`;
            break;
          case 'defend':
            resultMessage = `${monster.name} takes a defensive stance.`;
            break;
          case 'cast-spell':
            resultMessage = `${monster.name} casts a spell!`;
            break;
          default:
            resultMessage = `${monster.name} ${aiResult.action || 'acts'}.`;
        }
      } else {
        resultMessage = `${monster.name} takes an action.`;
      }

      enemyActionResult.innerHTML = `
                <div class="enemy-action-description">${resultMessage}</div>
                ${aiResult.result ? `<div class="enemy-action-details">${aiResult.result}</div>` : ''}
            `;
    }

    // Enable continue button
    if (continueButton) {
      (continueButton as any).disabled = false;
      continueButton.style.opacity = '1';
    }
  }

  /**
   * Disable combat action buttons
   */
  disableCombatButtons() {
    const actionButtons = document.querySelectorAll('.combat-action-btn');
    actionButtons.forEach((button) => {
      (button as any).disabled = true;
      (button as any).style.opacity = '0.5';
      (button as any).style.cursor = 'not-allowed';
    });
  }

  /**
   * Enable combat action buttons
   */
  enableCombatButtons() {
    const actionButtons = document.querySelectorAll('.combat-action-btn');
    actionButtons.forEach((button) => {
      (button as any).disabled = false;
      (button as any).style.opacity = '1';
      (button as any).style.cursor = 'pointer';
    });

    // Restore run button text to normal state first
    const runButton = document.getElementById('combat-run');
    if (runButton) {
      const actionText = runButton.querySelector('.action-text');
      if (actionText && (actionText as any).dataset.originalTextKey) {
        // Restore original text using TextManager
        if (TextManager) {
          (TextManager as any).updateElement(actionText);
        }
        delete (actionText as any).dataset.originalTextKey;
      }
    }

    // Check if current character is confused/scrambled and disable run button
    const combat = this.engine.combatInterface?.combat;
    if (combat && combat.isActive) {
      const currentActor = combat.getCurrentActor();
      if (currentActor && currentActor.isPlayer) {
        const character = currentActor.combatant;

        // Check if character has confused condition
        if (
          character.conditions &&
          character.conditions.some((condition: any) => condition.type === 'confused')
        ) {
          if (runButton) {
            (runButton as any).disabled = true;
            runButton.style.opacity = '0.4';
            runButton.style.cursor = 'not-allowed';

            // Update button text to show it's blocked
            const actionText = runButton.querySelector('.action-text');
            if (actionText) {
              const confusedTerm = TextManager.getText('character_status_confused', 'Confused');
              const originalText = (actionText as any).dataset.textKey;
              actionText.textContent = `❌ ${confusedTerm}`;
              (actionText as any).dataset.originalTextKey = originalText;
            }
          }
        }
      }
    }
  }

  /**
   * Handle combat end based on winner
   */
  async handleCombatEnd(winner: string) {
    console.log('Combat ended, winner:', winner);

    if (winner === 'party') {
      // Player victory - play victory sound and music
      if (this.engine?.audioManager) {
        this.engine.audioManager.playSoundEffect('victory');
        this.engine.audioManager.fadeToTrack('victory');

        // Return to dungeon music after victory fanfare
        setTimeout(() => {
          if (this.engine?.gameState?.getState() === 'playing') {
            this.engine.audioManager.fadeToTrack('dungeon');
          }
        }, 5000);
      }

      // Let combat system handle victory and rewards
      this.engine.combatInterface.combat.endCombat();
    } else {
      // Enemy victory - check if any party members survived or escaped
      const aliveMembers = this.engine.party.aliveMembers || [];
      const casualties = this.engine.party.members.filter((member: any) => !member.isAlive);
      const disconnectedCharacters =
        this.engine.combatInterface?.combat?.disconnectedCharacters || [];

      console.log('Combat defeat analysis:', {
        aliveMembers: aliveMembers.length,
        casualties: casualties.length,
        disconnectedCharacters: disconnectedCharacters.length,
      });

      // Check if there are any survivors (alive members OR successfully disconnected characters)
      const totalSurvivors = aliveMembers.length + disconnectedCharacters.length;

      if (totalSurvivors === 0) {
        // True total party kill - play death music and show death screen
        console.log('True total party kill - no survivors or escapees');
        if (this.engine?.audioManager) {
          this.engine.audioManager.fadeToTrack('death');
        }

        // Force end combat without rewards
        this.engine.combatInterface.combat.isActive = false;

        // Show total party kill screen
        await this.showPartyDeathScreen(casualties);
      } else {
        // Some survived or escaped - handle as defeat with disconnects
        console.log('Some characters survived/escaped - showing defeat with disconnect screen');

        // Force end combat without rewards
        this.engine.combatInterface.combat.isActive = false;

        // Show defeat screen with escaped characters
        await this.showDefeatWithDisconnectScreen(casualties, disconnectedCharacters);
      }
    }
  }

  /**
   * Refresh combat display (for real-time HP updates during combat)
   */
  refreshCombatDisplay() {
    // Only update combat status if we're actually in combat
    if (
      this.engine?.gameState?.current === 'combat' &&
      this.engine?.combatInterface?.combat?.isActive
    ) {
      this.updateCombatStatus();
    }

    // Don't emit events to avoid recursion
  }

  /**
   * Check if it's a player turn and enable/disable actions accordingly
   */
  checkForPlayerTurn() {
    const combat = this.engine.combatInterface?.combat;
    if (!combat || !combat.isActive) {
      return;
    }

    const currentActor = combat.getCurrentActor();
    if (!currentActor) {
      return;
    }

    if (currentActor.isPlayer) {
      // Enable action buttons for player
      this.enableCombatButtons();

      // Clear any pending monster turn
      if (this.monsterTurnTimeout) {
        clearTimeout(this.monsterTurnTimeout);
        this.monsterTurnTimeout = null;
      }
    } else {
      // Disable action buttons and process monster turn
      this.disableCombatButtons();

      // Clear existing monster turn timeout to prevent duplicates (debounce)
      if (this.monsterTurnTimeout) clearTimeout(this.monsterTurnTimeout);

      // Process monster turn after a short delay
      this.monsterTurnTimeout = setTimeout(() => {
        this.processMonsterTurn(currentActor.combatant);
      }, 500);
    }
  }

  /**
   * Hide combat interface
   */
  hideCombatInterface() {
    if (this.playerCheckTimeout) {
      clearTimeout(this.playerCheckTimeout);
      this.playerCheckTimeout = null;
    }
    if (this.monsterTurnTimeout) {
      clearTimeout(this.monsterTurnTimeout);
      this.monsterTurnTimeout = null;
    }
    if (this._combatKeydownHandler) {
      document.removeEventListener('keydown', this._combatKeydownHandler);
      this._combatKeydownHandler = null;
    }
    this.portraitRenderer = null;

    Object.values(this.controlButtons).forEach((button) => {
      if (button) {
        button.disabled = false;
      }
    });

    this.restoreDungeonViewport();
  }

  /**
   * Restore dungeon viewport cleanly without reparenting the full-bleed canvas
   */
  restoreDungeonViewport() {
    const viewport = document.getElementById('viewport');
    if (!viewport) return;

    this.clearAllModals();
    viewport.innerHTML = '';

    // Ensure canvas stays inside #stage-root (never stranded in #canvas-storage)
    const canvas = document.getElementById('game-canvas');
    const stageRoot = document.getElementById('stage-root');
    if (canvas && stageRoot && canvas.parentElement !== stageRoot) {
      stageRoot.insertBefore(canvas, stageRoot.firstChild);
    }

    if (this.engine?.dungeon) {
      this.updateContextualActions(this.engine.dungeon);
      this.updateLocationHud(this.engine.dungeon);
    }
  }

  /**
   * Show post-combat results screen
   */
  showPostCombatResults(rewards: Record<string, any>, disconnectedCharacters: any[] = []) {
    console.log('Showing post-combat results:', rewards);

    // Hide combat interface first
    this.hideCombatInterface();

    // Check for casualties in victory
    const aliveMembers = this.engine?.party?.aliveMembers || [];
    const allMembers = this.engine?.party?.members || [];
    const casualties = allMembers.filter((member: any) => !member.isAlive);

    console.log('Post-combat analysis:', {
      aliveMembers: aliveMembers.length,
      casualties: casualties.length,
      allMembers: allMembers.map((m: any) => ({
        name: m.name,
        isAlive: m.isAlive,
        status: m.status,
        currentHP: m.currentHP,
        maxHP: m.maxHP,
      })),
      casualtyDetails: casualties.map((c: any) => ({
        name: c.name,
        isAlive: c.isAlive,
        status: c.status,
        currentHP: c.currentHP,
        isDead: c.isDead,
        isUnconscious: c.isUnconscious,
      })),
    });

    // If there are casualties or disconnected characters, show victory with casualties screen instead
    if (casualties.length > 0 || disconnectedCharacters.length > 0) {
      this.showVictoryWithCasualtiesScreen(
        casualties,
        aliveMembers,
        rewards,
        disconnectedCharacters
      );
      return;
    }

    // No casualties - show normal victory screen
    // Create post-combat modal following town modal pattern
    this.postCombatModal = new Modal({
      className: 'modal post-combat-modal',
      closeOnEscape: false,
      closeOnBackdrop: false,
    });

    // Set up close callback
    this.postCombatModal.setOnClose(() => {
      this.postCombatModal = null;
    });

    // Create the modal content with buttons
    const content =
      this.createPostCombatContent(rewards) +
      '<div class="post-combat-actions">' +
      '<button id="continue-btn" class="btn btn-primary">Return to Grid</button>' +
      '</div>';

    // Create and show modal
    this.postCombatModal.create(content, '🎉 Victory!');
    this.postCombatModal.show();

    // Add event listeners using getBody() method
    this.setupPostCombatEventListeners(this.postCombatModal.getBody(), rewards);
  }

  /**
   * Create post-combat results content
   */
  createPostCombatContent(rewards: Record<string, any>) {
    let content = '<div class="post-combat-results">';

    // Experience section
    content += '<div class="reward-section">';
    content += '<h3>💫 Experience Gained</h3>';
    content += `<p class="experience-reward">${rewards.experience} XP</p>`;
    content += '</div>';

    // Gold section
    if (rewards.gold > 0) {
      content += '<div class="reward-section">';
      content += '<h3>💰 Gold Found</h3>';
      content += `<p class="gold-reward">${rewards.gold} gold pieces</p>`;
      content += '</div>';
    }

    // Loot section
    if (rewards.loot && rewards.loot.length > 0) {
      content += '<div class="reward-section">';
      content += '<h3>🎁 Treasure Found</h3>';
      content += '<div class="loot-list">';

      rewards.loot.forEach((item: any) => {
        const rarity = item.magical ? 'magical' : 'normal';
        content += `<div class="loot-item ${rarity}">`;
        content += `<span class="item-name">${item.name}</span>`;
        if (item.type) {
          content += `<span class="item-type">${item.type}</span>`;
        }
        if (item.value) {
          content += `<span class="item-value">${item.value} gp</span>`;
        }
        content += '</div>';
      });

      content += '</div>';
      content += '</div>';
    } else {
      content += '<div class="reward-section">';
      content += '<h3>🔍 Search Results</h3>';
      content += '<p class="no-loot">No treasure found...</p>';
      content += '</div>';
    }

    content += '</div>';
    return content;
  }

  /**
   * Set up event listeners for post-combat interface
   */
  setupPostCombatEventListeners(viewport: HTMLElement, rewards: Record<string, any>) {
    const continueBtn = viewport.querySelector('#continue-btn');

    if (continueBtn) {
      continueBtn.addEventListener('click', async () => {
        this.postCombatModal.hide();
        this.postCombatModal = null;

        // Apply rewards to party
        await this.applyRewardsToParty(rewards);

        // Stop victory music and play dungeon music
        if (this.engine?.audioManager) {
          this.engine.audioManager.fadeToTrack('dungeon');
        }

        // Return directly to dungeon - no confirmation modal needed
        await this.engine.enterDungeon(false, true); // fromAgentOps=false, postCombatReturn=true
      });
    }
  }

  /**
   * Apply rewards to party members
   */
  async applyRewardsToParty(rewards: Record<string, any>) {
    if (!this.engine?.party) return;

    const party = this.engine.party;
    const aliveMembers = party.aliveMembers;

    if (aliveMembers.length === 0) return;

    // Distribute experience among alive party members
    const expPerMember = Math.floor(rewards.experience / aliveMembers.length);

    // Process all members and collect save promises
    const savePromises = aliveMembers.map(async (member: any) => {
      member.experience = (member.experience || 0) + expPerMember;

      // Check for level up
      const newLevel = this.calculateLevel(member.experience);
      if (newLevel > member.level) {
        member.level = newLevel;
        this.addMessage(`${member.name} gained a level! Now level ${newLevel}`, 'level-up');

        // Increase HP for level up
        const hpIncrease = Random.die(member.class === 'Fighter' ? 10 : 6);
        member.maxHP += hpIncrease;
        member.currentHP += hpIncrease;
      }

      // Save character using Storage method (compatible with both Character instances and plain objects)
      await Storage.saveCharacter(member);
    });

    // Wait for all saves to complete
    await Promise.all(savePromises);

    // Add gold to party
    party.gold = (party.gold || 0) + rewards.gold;

    // Add loot to party inventory (if inventory system exists)
    if (rewards.loot && rewards.loot.length > 0) {
      if (!party.inventory) party.inventory = [];
      rewards.loot.forEach((item: any) => {
        this.addMessage(`Found: ${item.name}`, 'loot');
        party.inventory.push(item);
      });
      // Save the party to persist the new inventory items
      await Storage.saveParty(party);
    }
  }

  /**
   * Calculate character level based on experience
   */
  calculateLevel(experience: number) {
    // Simple level calculation - every 1000 XP = 1 level
    return Math.floor(experience / 1000) + 1;
  }

  /**
   * Process total party kill - convert unconscious to dead
   */
  async processTotalPartyKill() {
    console.log('Processing total party kill - converting unconscious to dead');

    if (!this.engine?.party?.members) return;

    for (const member of this.engine.party.members) {
      if (member.status === 'unconscious') {
        member.status = 'dead';
        member.currentHP = -10; // Ensure they're truly dead
        member.isAlive = false;

        // Save the updated character state
        try {
          await Storage.saveCharacter(member);
        } catch (error: any) {
          console.error(`Failed to save character ${member.name}:`, error);
        }

        this.addMessage(`${member.name} has died from their injuries...`, 'death');
      }
    }
  }

  /**
   * Show party death screen
   */
  async showPartyDeathScreen(casualties: CharacterData[], disconnectedCharacters: any[] = []) {
    console.log('Showing party death screen:', casualties);

    // Check if entire party is defeated (no alive members)
    const aliveMembers = this.engine?.party?.aliveMembers || [];
    const isTotalPartyKill = aliveMembers.length === 0;

    if (isTotalPartyKill) {
      // Play party wipe sound effect
      if (this.engine?.audioManager) {
        this.engine.audioManager.playSoundEffect('partyWipe');
      }

      // In a total party kill, all unconscious characters die
      await this.processTotalPartyKill();

      // Show actual defeat screen
      this.showTotalPartyKillScreen(casualties);
    } else {
      // Survivors exist - this should be a victory with casualties screen instead
      console.log('Party has survivors - showing victory with casualties instead of defeat');

      // Calculate rewards and show victory screen with casualties
      const rewards = this.engine.combatInterface.combat.getLastCombatRewards() || {
        experience: 0,
        loot: [],
        gold: 0,
      };

      this.showVictoryWithCasualtiesScreen(
        casualties,
        aliveMembers,
        rewards,
        disconnectedCharacters
      );
    }
  }

  /**
   * Show total party kill screen (actual defeat)
   */
  showTotalPartyKillScreen(casualties: CharacterData[]) {
    // Hide combat interface first
    this.hideCombatInterface();

    // Create death modal following town modal pattern
    this.deathModal = new Modal({
      className: 'modal party-death-modal',
      closeOnEscape: false,
      closeOnBackdrop: false,
    });

    // Set up close callback
    this.deathModal.setOnClose(() => {
      this.deathModal = null;
    });

    // Get proper terminology for return button
    const returnButtonText = TextManager.getText('town', 'Town');

    // Create the modal content with buttons
    const content =
      this.createTotalPartyKillContent(casualties) +
      '<div class="death-actions">' +
      `<button id="return-to-town-btn" class="btn btn-primary">Return to ${returnButtonText}</button>` +
      '</div>';

    // Create and show modal
    this.deathModal.create(content, '💀 Total Party Kill');
    this.deathModal.show();

    // Add event listeners using getBody() method
    this.setupDeathScreenEventListeners(this.deathModal.getBody());
  }

  /**
   * Show defeat screen when some characters disconnected but others fell
   */
  async showDefeatWithDisconnectScreen(casualties: CharacterData[], disconnectedCharacters: any[]) {
    console.log('Showing defeat with disconnect screen:', { casualties, disconnectedCharacters });

    // Hide combat interface first
    this.hideCombatInterface();

    // Create defeat modal following post-combat pattern (like town modals)
    this.deathModal = new Modal({
      className: 'modal party-defeat-modal',
      closeOnEscape: false,
      closeOnBackdrop: false,
    });

    // Set up close callback
    this.deathModal.setOnClose(() => {
      this.deathModal = null;
    });

    // Get proper terminology
    const returnButtonText = TextManager.getText('town', 'Town');
    const defeatTitle = TextManager.getText('defeat_some_escaped', 'Defeat - Some 🏃 Fled');

    // Create the modal content with buttons
    const content =
      this.createDefeatWithDisconnectContent(casualties, disconnectedCharacters) +
      '<div class="defeat-actions">' +
      `<button id="return-to-town-btn" class="btn btn-primary">Return to ${returnButtonText}</button>` +
      '</div>';

    // Create and show modal
    this.deathModal.create(content, `💔 ${defeatTitle}`);
    this.deathModal.show();

    // Add event listeners using getBody() method
    this.setupDeathScreenEventListeners(this.deathModal.getBody());
  }

  /**
   * Create a summary character card for post-combat modals
   */
  createSummaryCharacterCard(character: Record<string, any>, cardType = 'survivor') {
    const race = character.race || 'Unknown';
    const characterClass = character.class || 'Unknown';
    const currentHP = character.currentHP || 0;
    const maxHP = character.maxHP || 1;
    const isAlive = character.isAlive || false;

    // Get contextual race and class names using terminology system
    const raceName =
      typeof TextManager !== 'undefined'
        ? TextManager.getText(`race_${race.toLowerCase()}`, race)
        : race;
    const className =
      typeof TextManager !== 'undefined'
        ? TextManager.getText(`class_${characterClass.toLowerCase()}`, characterClass)
        : characterClass;

    // Calculate health percentage and determine health class
    const healthPercent = Math.max(0, Math.min(100, (currentHP / maxHP) * 100));
    let healthClass = 'dead';
    if (isAlive) {
      if (healthPercent > 75) healthClass = 'healthy';
      else if (healthPercent > 25) healthClass = 'wounded';
      else healthClass = 'critical';
    }

    // Get appropriate icon for class
    const classIcon = this.getClassIcon(characterClass);

    // Determine status badge text based on card type
    let statusBadgeText = '';
    if (cardType === 'escaped') {
      // Show condition status: "Scrambled" for cyber mode, "Confused" for fantasy mode
      statusBadgeText = TextManager.isCyberMode() ? 'Scrambled' : 'Confused';
    } else if (cardType === 'casualty') {
      statusBadgeText =
        character.status === 'dead'
          ? TextManager.getText('character_status_dead', 'Dead')
          : TextManager.getText('character_status_unconscious', 'Unconscious');
    } else if (cardType === 'survivor') {
      statusBadgeText = TextManager.getText('character_status_alive', 'Alive');
    }

    return `
            <div class="summary-character-card ${cardType}" data-character-id="${character.id}">
                <div class="summary-card-icon">${classIcon}</div>
                <div class="summary-card-content">
                    <div class="summary-card-header">
                        <div class="summary-card-name">${character.name}</div>
                    </div>
                    <div class="summary-card-details">
                        ${raceName} ${className}
                    </div>
                    <div class="summary-card-health">
                        <div class="summary-health-bar">
                            <div class="summary-health-fill ${healthClass}" style="width: ${healthPercent}%"></div>
                        </div>
                        <span class="summary-health-text">${currentHP}/${maxHP}</span>
                    </div>
                    <div class="summary-card-status">
                        <span class="summary-status-badge ${cardType}">${statusBadgeText}</span>
                    </div>
                </div>
            </div>
        `;
  }

  /**
   * Create content for defeat with disconnect screen
   */
  createDefeatWithDisconnectContent(casualties: CharacterData[], disconnectedCharacters: any[]) {
    let content = '<div class="defeat-with-disconnect">';

    // Defeat message
    content += '<h2>💔 Defeat</h2>';
    content += '<div class="defeat-message">The battle is lost, but not all is lost...</div>';

    // Two-column layout for casualties and escaped
    content += '<div class="defeat-grid">';

    // Escaped characters section (left side - positive news first)
    if (disconnectedCharacters && disconnectedCharacters.length > 0) {
      // Use "Fled" for classic mode, "Disconnected" for cyber mode
      const disconnectTerm = TextManager.isCyberMode() ? 'Disconnected' : 'Fled';

      content += '<div class="escaped-section">';
      content += `<h3>🏃 ${disconnectTerm}</h3>`;
      content += '<div class="escaped-list">';

      disconnectedCharacters.forEach((disconnected: any) => {
        const character = disconnected.character;
        content += this.createSummaryCharacterCard(character, 'escaped');
      });

      content += '</div>';
      content += '</div>';
    }

    // Casualties section (right side)
    if (casualties && casualties.length > 0) {
      content += '<div class="casualties-section">';
      content += '<h3>💀 Fallen in Battle</h3>';
      content += '<div class="casualty-list">';

      casualties.forEach((casualty: any) => {
        content += this.createSummaryCharacterCard(casualty, 'casualty');
      });

      content += '</div>';
      content += '</div>';
    }

    content += '</div>'; // End defeat-grid

    content += '</div>'; // End defeat-with-disconnect

    return content;
  }

  /**
   * Show victory with casualties screen
   */
  showVictoryWithCasualtiesScreen(
    casualties: CharacterData[],
    survivors: CharacterData[],
    rewards: Record<string, any>,
    disconnectedCharacters: any[] = []
  ) {
    console.log('Showing victory with casualties:', {
      casualties: casualties.map((c: any) => ({
        name: c.name,
        status: c.status,
        isAlive: c.isAlive,
        hp: c.currentHP,
      })),
      survivors: survivors.map((s: any) => ({
        name: s.name,
        status: s.status,
        isAlive: s.isAlive,
        hp: s.currentHP,
      })),
      disconnectedCharacters: disconnectedCharacters.map((d) => ({
        name: d.character.name,
        status: d.character.status,
      })),
      rewards,
    });

    // Hide combat interface first
    this.hideCombatInterface();

    // Cleanup any existing modal first
    if (this.postCombatModal) {
      console.log('Cleaning up existing post-combat modal');
      this.postCombatModal.destroy();
      this.postCombatModal = null;
    }

    // Create victory modal following post-combat pattern
    this.postCombatModal = new Modal({
      className: 'modal post-combat-modal victory-with-casualties',
      closeOnEscape: false,
      closeOnBackdrop: false,
    });

    // Set up close callback
    this.postCombatModal.setOnClose(() => {
      this.postCombatModal = null;
    });

    // Create the modal content with casualties, survivors, disconnected characters, and rewards
    let actionButtons = '<div class="post-combat-actions">';

    // Determine available actions based on survivors
    if (survivors && survivors.length > 0) {
      // Have survivors - can return to grid with casualties in tow
      actionButtons += '<button id="continue-btn" class="btn btn-primary">Return to Grid</button>';
    } else {
      // No survivors - only option is to return to town
      actionButtons +=
        '<button id="return-town-btn" class="btn btn-primary">Return to Town</button>';
    }

    actionButtons += '</div>';

    const content =
      this.createVictoryWithCasualtiesContent(
        casualties,
        survivors,
        rewards,
        disconnectedCharacters
      ) + actionButtons;

    // Create and show modal with additional error handling
    try {
      this.postCombatModal.create(content, '⚔️ Victory with Casualties');
      this.postCombatModal.show();
      console.log('Victory with casualties modal created and shown successfully');
    } catch (error: any) {
      console.error('Error creating/showing victory modal:', error);
      // Fallback: show a simple alert if modal creation fails
      alert('Victory! The battle is won, but some companions were lost. Click OK to continue.');
      this.handleDungeonExit();
      return;
    }

    // Add event listeners using getBody() method
    this.setupVictoryWithCasualtiesEventListeners(this.postCombatModal.getBody(), rewards);
  }

  /**
   * Create victory with casualties content
   */
  createVictoryWithCasualtiesContent(
    casualties: CharacterData[],
    survivors: CharacterData[],
    rewards: Record<string, any>,
    disconnectedCharacters: any[] = []
  ) {
    let content = '<div class="victory-with-casualties">';

    // Victory message
    content += '<h2>⚔️ Victory with Casualties</h2>';
    content += '<div class="victory-message">You have emerged victorious, but at a cost...</div>';

    // Casualties of War section (matching defeat screen layout)
    content += '<div class="casualties-of-war">';
    content += '<div class="casualties-grid">';

    // Survivors section (left side)
    if (survivors && survivors.length > 0) {
      content += '<div class="survivors-section">';
      content += '<h3>🛡️ Survivors</h3>';
      content += '<div class="survivor-list">';

      survivors.forEach((survivor: any) => {
        content += this.createSummaryCharacterCard(survivor, 'survivor');
      });

      content += '</div>';
      content += '</div>';
    }

    // Casualties section (right side)
    if (casualties && casualties.length > 0) {
      content += '<div class="casualties-section">';
      content += '<h3>💔 Fallen Companions</h3>';
      content += '<div class="casualty-list">';

      casualties.forEach((casualty: any) => {
        content += this.createSummaryCharacterCard(casualty, 'casualty');
      });

      content += '</div>';
      content += '</div>';
    }

    // Disconnected characters section (center)
    if (disconnectedCharacters && disconnectedCharacters.length > 0) {
      content += '<div class="disconnected-section">';
      content += `<h3>🏃 ${TextManager.getText('combat_disconnect', 'Fled')}</h3>`;
      content += '<div class="disconnected-list">';

      disconnectedCharacters.forEach((disconnected) => {
        const character = disconnected.character;
        content += this.createSummaryCharacterCard(character, 'escaped');
      });

      content += '</div>';
      content += '</div>';
    }

    content += '</div>'; // Close casualties-grid
    content += '</div>'; // Close casualties-of-war

    // Rewards section (below casualties)
    if (rewards) {
      content += this.createRewardsSection(rewards);
    }

    content += '</div>';
    return content;
  }

  /**
   * Create total party kill content
   */
  createTotalPartyKillContent(casualties: CharacterData[]) {
    let content = '<div class="total-party-kill">';

    // Death message
    content += '<h2>💀 Total Party Kill</h2>';
    content +=
      '<div class="death-message">Your entire party has been slain in the depths of the dungeon...</div>';

    // All casualties
    if (casualties && casualties.length > 0) {
      content += '<div class="death-details">';
      content += '<h3>💀 Fallen Heroes</h3>';
      content += '<div class="casualty-list">';

      casualties.forEach((casualty: any) => {
        content += '<div class="casualty-item">';
        content += `<span class="casualty-name">${casualty.name}</span>`;
        content += `<span class="casualty-status">Killed</span>`;
        content += '</div>';
      });

      content += '</div>';
      content += '</div>';
    }

    content +=
      '<div class="death-message">The surviving party members retreat to town for healing and rest.</div>';
    content += '</div>';
    return content;
  }

  /**
   * Create rewards section content
   */
  createRewardsSection(rewards: Record<string, any>) {
    let content = '<div class="rewards-section">';
    content += '<h3>🎁 Battle Rewards</h3>';

    // Experience
    if (rewards.experience > 0) {
      content += `<div class="reward-item"><span class="reward-type">Experience:</span> <span class="reward-value">${rewards.experience} XP</span></div>`;
    }

    // Gold
    if (rewards.gold > 0) {
      content += `<div class="reward-item"><span class="reward-type">Gold:</span> <span class="reward-value">${rewards.gold} coins</span></div>`;
    }

    // Loot
    if (rewards.loot && rewards.loot.length > 0) {
      content += '<div class="loot-section">';
      content += '<h4>🎒 Items Found:</h4>';
      content += '<div class="loot-list">';

      rewards.loot.forEach((item: any) => {
        content += '<div class="loot-item">';
        content += `<span class="loot-name">${item.name}</span>`;
        if (item.value) {
          content += `<span class="loot-value">(${item.value} value)</span>`;
        }
        content += '</div>';
      });

      content += '</div>';
      content += '</div>';
    }

    content += '</div>';
    return content;
  }

  /**
   * Setup event listeners for victory with casualties screen
   */
  setupVictoryWithCasualtiesEventListeners(viewport: HTMLElement, _rewards: Record<string, any>) {
    const continueBtn = viewport.querySelector('#continue-btn');
    const returnTownBtn = viewport.querySelector('#return-town-btn');

    if (continueBtn) {
      continueBtn.addEventListener('click', async () => {
        console.log('Continue to dungeon clicked');
        this.postCombatModal.hide();

        // Clear modal reference
        this.postCombatModal = null;

        // Stop victory music and play dungeon music
        if (this.engine?.audioManager) {
          this.engine.audioManager.fadeToTrack('dungeon');
        }

        // Return directly to dungeon - no confirmation modal needed
        await this.engine.enterDungeon(false, true); // fromAgentOps=false, postCombatReturn=true
      });
    }

    if (returnTownBtn) {
      returnTownBtn.addEventListener('click', async () => {
        console.log('Return to town clicked');
        this.postCombatModal.hide();

        // Clear modal reference
        this.postCombatModal = null;

        // Stop combat music and play town music
        if (this.engine?.audioManager) {
          this.engine.audioManager.fadeToTrack('town');
        }

        // Return to town
        await this.engine.returnToTown();
      });
    }
  }

  /**
   * Show dungeon entrance confirmation modal
   */
  showDungeonEntranceConfirmation(fromAgentOps = false, postCombatReturn = false) {
    console.log('Showing dungeon entrance confirmation', { fromAgentOps, postCombatReturn });

    // Store where we came from for the cancel button and modal context
    this.dungeonEntranceOrigin = fromAgentOps
      ? 'agentops'
      : postCombatReturn
        ? 'post-combat'
        : 'town';
    this.postCombatReturn = postCombatReturn;

    const validation = this.engine.validateDungeonEntry(fromAgentOps, postCombatReturn);

    if (!validation.valid && validation.casualties) {
      // Show casualty modal instead
      this.showDungeonEntranceCasualtyModal(validation);
      return;
    }

    // Create confirmation modal
    this.dungeonEntranceModal = new Modal({
      className: 'modal dungeon-entrance-modal',
      closeOnEscape: true,
      closeOnBackdrop: true,
    });

    // Set up close callback
    this.dungeonEntranceModal.setOnClose(() => {
      this.dungeonEntranceModal = null;
    });

    // Create content with appropriate button text based on context
    let enterText, returnText;
    if (postCombatReturn) {
      enterText = 'Return to Grid';
      returnText = 'Exit to Town';
    } else {
      enterText = TextManager.getText('enter_dungeon');
      returnText =
        this.dungeonEntranceOrigin === 'agentops' ? 'Return to AgentOps' : 'Return to Town';
    }

    const content =
      this.createDungeonEntranceContent(validation) +
      '<div class="dungeon-entrance-actions">' +
      `<button id="confirm-enter-btn" class="btn btn-primary">${enterText}</button>` +
      `<button id="cancel-enter-btn" class="btn btn-secondary">${returnText}</button>` +
      '</div>';

    // Create and show modal
    this.dungeonEntranceModal.create(content, `${TextManager.getText('dungeon_entrance')}`);
    this.dungeonEntranceModal.show();

    // Add event listeners
    this.setupDungeonEntranceEventListeners(this.dungeonEntranceModal.getBody(), validation);
  }

  /**
   * Show dungeon entrance casualty modal (when party has casualties)
   */
  showDungeonEntranceCasualtyModal(validation: any) {
    console.log('Showing dungeon entrance casualty modal');

    // Create casualty modal
    this.dungeonCasualtyModal = new Modal({
      className: 'modal dungeon-casualty-modal',
      closeOnEscape: true,
      closeOnBackdrop: true,
    });

    // Set up close callback
    this.dungeonCasualtyModal.setOnClose(() => {
      this.dungeonCasualtyModal = null;
    });

    // Create content
    const content =
      this.createDungeonCasualtyContent(validation) +
      '<div class="dungeon-casualty-actions">' +
      '<button id="clear-party-btn" class="btn btn-danger">Clear Party</button>' +
      '<button id="cancel-casualty-btn" class="btn btn-secondary">Cancel</button>' +
      '</div>';

    // Create and show modal
    this.dungeonCasualtyModal.create(content, '⚠️ Party Has Casualties');
    this.dungeonCasualtyModal.show();

    // Add event listeners
    this.setupDungeonCasualtyEventListeners(this.dungeonCasualtyModal.getBody(), validation);
  }

  /**
   * Create dungeon entrance confirmation content
   */
  createDungeonEntranceContent(validation: any) {
    let content = '<div class="dungeon-entrance-confirmation">';

    if (validation.valid) {
      content += `<div class="entrance-message" data-text-key="dungeon_entrance_flavor">${TextManager.getText('dungeon_entrance_flavor')}</div>`;

      // Show party composition
      content += '<div class="party-composition">';
      content += `<h3 data-text-key="party_composition">${TextManager.getText('party_composition')}</h3>`;
      content += '<div class="party-cards-grid">';

      validation.party.forEach((member: any) => {
        content += this.createDungeonPartyCard(member);
      });

      content += '</div>';
      content += '</div>';

      content += `<div class="entrance-warning" data-text-key="dungeon_warning">${TextManager.getText('dungeon_warning')}</div>`;
    } else {
      content += '<h2>❌ Cannot Enter Dungeon</h2>';
      content += `<div class="entrance-error">${validation.reason}</div>`;
    }

    content += '</div>';
    return content;
  }

  /**
   * Create a character card for dungeon entrance party display
   */
  createDungeonPartyCard(character: any) {
    // Get class icon
    const classIcon = this.getClassIcon(character.class);

    // Calculate HP percentage for health indicator
    const hpPercentage =
      character.maxHP > 0 ? Math.round((character.currentHP / character.maxHP) * 100) : 100;
    const hpStatusClass =
      hpPercentage > 75
        ? 'excellent'
        : hpPercentage > 50
          ? 'good'
          : hpPercentage > 25
            ? 'wounded'
            : 'critical';

    // Status is always "Ready" for dungeon entrance since we filter for alive members
    const status = character.isAlive ? 'Ready' : character.isUnconscious ? 'Unconscious' : 'Dead';
    const statusClass = status.toLowerCase().replace(/\s+/g, '-');

    return `
            <div class="character-roster-card dungeon-party-card" data-character-id="${character.id}">
                <div class="character-card-header">
                    <div class="class-icon">${classIcon}</div>
                    <div class="character-card-name">${character.name}</div>
                    <div class="character-card-level">Lvl ${character.level}</div>
                </div>
                
                <div class="character-card-info">
                    <div class="character-card-race-class">${TextManager.getText(`race_${character.race.toLowerCase()}`)} ${TextManager.getText(`class_${character.class.toLowerCase()}`)}</div>
                    <div class="character-card-location">
                        <span class="location-label">Location:</span>
                        <span class="location-value">Town</span>
                    </div>
                    <div class="character-card-status">
                        <span class="status-label">Status:</span>
                        <span class="status-value status-${statusClass}">${status}</span>
                    </div>
                </div>
                
                <div class="character-card-health">
                    <div class="hp-indicator ${hpStatusClass}">
                        <div class="hp-bar" style="width: ${hpPercentage}%"></div>
                    </div>
                    <div class="hp-text">${character.currentHP}/${character.maxHP} HP</div>
                </div>
            </div>
        `;
  }

  /**
   * Create dungeon casualty content
   */
  createDungeonCasualtyContent(validation: any) {
    let content = '<div class="dungeon-casualty-warning">';

    content += '<h2>⚠️ Party Has Casualties</h2>';
    content +=
      '<div class="casualty-message">Your party has casualties and cannot enter the dungeon in this state.</div>';

    // Show casualties
    if (validation.casualties && validation.casualties.length > 0) {
      content += '<div class="casualties-list">';
      content += '<h3>💔 Casualties</h3>';

      validation.casualties.forEach((casualty: any) => {
        const status = casualty.isDead ? 'Dead' : 'Unconscious';
        content += '<div class="casualty-member">';
        content += `<span class="casualty-name">${casualty.name}</span>`;
        content += `<span class="casualty-status">${status}</span>`;
        content += '</div>';
      });

      content += '</div>';
    }

    // Show survivors
    if (validation.survivors && validation.survivors.length > 0) {
      content += '<div class="survivors-list">';
      content += '<h3>🛡️ Survivors</h3>';

      validation.survivors.forEach((survivor: any) => {
        content += '<div class="survivor-member">';
        content += `<span class="survivor-name">${survivor.name}</span>`;
        content += `<span class="survivor-hp">${survivor.currentHP}/${survivor.maxHP} HP</span>`;
        content += '</div>';
      });

      content += '</div>';
    }

    content += '<div class="casualty-options">';
    content += '<p><strong>Options:</strong></p>';
    content += '<ul>';
    content += '<li>Clear the party to return to town center</li>';
    content += '<li>Visit the Temple to resurrect dead members</li>';
    content += '<li>Use rest areas to heal unconscious members</li>';
    content += '</ul>';
    content += '</div>';

    content += '</div>';
    return content;
  }

  /**
   * Setup event listeners for dungeon entrance confirmation
   */
  setupDungeonEntranceEventListeners(viewport: HTMLElement, validation: any) {
    console.log('Setting up dungeon entrance event listeners:', {
      viewport: !!viewport,
      validation: validation,
    });

    const confirmBtn = viewport.querySelector('#confirm-enter-btn');
    const cancelBtn = viewport.querySelector('#cancel-enter-btn');

    console.log('Found buttons:', {
      confirmBtn: !!confirmBtn,
      cancelBtn: !!cancelBtn,
      validationValid: validation.valid,
    });

    if (confirmBtn) {
      confirmBtn.addEventListener('click', async (e: Event) => {
        e.preventDefault();
        console.log('Confirmed dungeon entry');
        if (validation.valid) {
          this.dungeonEntranceModal.hide();
          const fromAgentOps = this.dungeonEntranceOrigin === 'agentops';
          const postCombatReturn = this.postCombatReturn || false;

          // Play dungeon music when entering/returning to dungeon
          if (this.engine?.audioManager) {
            this.engine.audioManager.fadeToTrack('dungeon');
          }

          await this.engine.enterDungeon(fromAgentOps, postCombatReturn);
        } else {
          console.log('Cannot enter dungeon - validation failed');
          this.addMessage('Cannot enter dungeon - party validation failed', 'error');
        }
      });

      // Disable button if validation failed
      if (!validation.valid) {
        (confirmBtn as HTMLButtonElement).disabled = true;
        confirmBtn.classList.add('disabled');
      }
    }

    if (cancelBtn) {
      cancelBtn.addEventListener('click', (e: Event) => {
        e.preventDefault();
        console.log('Cancelled dungeon entry');
        this.dungeonEntranceModal.hide();

        // Return to the appropriate location
        if (this.dungeonEntranceOrigin === 'agentops') {
          this.showTrainingGrounds();
        } else if (this.dungeonEntranceOrigin === 'post-combat') {
          // NEW: Phase out casualties instead of removing from party (Agents Always Part of Teams)
          if (this.engine.party) {
            const casualties = this.engine.party.members.filter((member: any) =>
              Helpers.isDead(member)
            );

            // Phase out casualties instead of removing them
            casualties.forEach((casualty: any) => {
              if (casualty.phaseOut) {
                casualty.phaseOut('combat_casualty');
              }
              const status = casualty.status || 'dead';
              this.addMessage(
                `${casualty.name} (${status}) is phased out but remains part of the Strike Team...`,
                'warning'
              );
            });
          }

          // Return to town after post-combat cancellation
          const success = this.engine.gameState.setState('town');
          console.log('Combat to town transition:', success);

          if (success) {
            // Play town music when exiting to town
            if (this.engine?.audioManager) {
              this.engine.audioManager.fadeToTrack('town');
            }

            this.showTown();

            // Check if party is wiped and handle accordingly
            if (this.engine.party.members.length === 0) {
              this.addMessage('No one survived to return to town.', 'error');

              // Handle party wipe - create new party
              setTimeout(async () => {
                await this.engine.handlePartyWipe();
                this.updatePartyDisplay(this.engine.party);
              }, 1000); // Brief delay for dramatic effect
            } else {
              this.addMessage('The survivors return to town...', 'success');
              this.updatePartyDisplay(this.engine.party);
            }
          }
        }
        // If origin is 'town', we don't need to do anything as the modal just closes
      });
    }
  }

  /**
   * Setup event listeners for dungeon casualty modal
   */
  setupDungeonCasualtyEventListeners(viewport: HTMLElement, _validation: any) {
    const clearPartyBtn = viewport.querySelector('#clear-party-btn');
    const cancelBtn = viewport.querySelector('#cancel-casualty-btn');

    if (clearPartyBtn) {
      clearPartyBtn.addEventListener('click', () => {
        console.log('Clearing party due to casualties');
        this.dungeonCasualtyModal.hide();

        // Clear the party
        this.engine.party.clear();

        // Return to town center
        this.addMessage('Party cleared due to casualties. Returning to town center.', 'info');
        this.showTown();
      });
    }

    if (cancelBtn) {
      cancelBtn.addEventListener('click', () => {
        console.log('Cancelled casualty action');
        this.dungeonCasualtyModal.hide();
      });
    }
  }

  /**
   * Set up event listeners for death screen interface
   */
  setupDeathScreenEventListeners(viewport: HTMLElement) {
    const returnBtn = viewport.querySelector('#return-to-town-btn');
    const statusBtn = viewport.querySelector('#view-status-btn');

    if (returnBtn) {
      returnBtn.addEventListener('click', async () => {
        this.deathModal.hide();
        this.deathModal = null;
        await this.returnToTownAfterDeath();
      });
    }

    if (statusBtn) {
      statusBtn.addEventListener('click', () => {
        this.showCharacterRoster();
      });
    }
  }

  /**
   * Create death screen content
   */
  createDeathScreenContent(casualties: CharacterData[]) {
    let content = '<div class="death-screen">';

    // Death message
    if (casualties.length === this.engine.party.members.length) {
      content += '<h2>💀 Total Party Kill</h2>';
      content +=
        '<div class="death-message">Your entire party has been slain in the depths of the dungeon...</div>';
    } else {
      content += '<h2>⚰️ Casualties of War</h2>';
      content +=
        '<div class="death-message">Some of your companions have fallen in battle...</div>';
    }

    // Casualties of War section (matching victory screen layout)
    content += '<div class="casualties-of-war">';
    content += '<div class="casualties-grid">';

    // Survivors section (left side) - show even in defeat to mirror victory
    const survivors = this.engine.party.aliveMembers;
    if (survivors.length > 0) {
      content += '<div class="survivors-section">';
      content += '<h3>🛡️ Survivors</h3>';
      content += '<div class="survivor-list">';

      survivors.forEach((survivor: any) => {
        content += '<div class="survivor-item">';
        content += `<span class="survivor-name">${survivor.name}</span>`;
        content += `<span class="survivor-status">Alive (${survivor.currentHP}/${survivor.maxHP} HP)</span>`;
        content += '</div>';
      });

      content += '</div>';
      content += '</div>';
    }

    // Casualties section (right side)
    if (casualties && casualties.length > 0) {
      content += '<div class="casualties-section">';
      content += '<h3>💀 Fallen Heroes</h3>';
      content += '<div class="casualty-list">';

      casualties.forEach((casualty: any) => {
        content += '<div class="casualty-item">';
        content += `<span class="casualty-name">${casualty.name}</span>`;
        content += `<span class="casualty-status">${casualty.status === 'dead' ? 'Killed' : 'Unconscious'}</span>`;
        content += '</div>';
      });

      content += '</div>';
      content += '</div>';
    }

    content += '</div>'; // Close casualties-grid
    content += '</div>'; // Close casualties-of-war

    // Instructions
    content += '<div class="death-message">';
    if (survivors.length > 0) {
      content += 'The surviving party members retreat to town for healing and rest.';
    } else {
      content += 'The adventure ends here. Create new characters to continue exploring.';
    }
    content += '</div>';

    content += '</div>';
    return content;
  }

  /**
   * Return to town after party death
   */
  async returnToTownAfterDeath() {
    console.log('Returning to town after death...');

    if (this.engine) {
      // Save dungeon state and characters before exiting
      if (this.engine.dungeon && this.engine.party && this.engine.party.id) {
        try {
          await this.engine.dungeon.saveToDatabase(this.engine.party.id);
          console.log('Dungeon saved before exiting to town');
        } catch (error: any) {
          console.error('Failed to save dungeon before town exit:', error);
        }

        // Save all party members
        if (this.engine.party.members) {
          for (const member of this.engine.party.members) {
            try {
              await Storage.saveCharacter(member);
            } catch (error: any) {
              console.error(`Failed to save character ${member.name}:`, error);
            }
          }
          console.log('Party members saved before exiting to town');
        }
      }

      // First exit combat (combat → playing)
      const success1 = this.engine.gameState.setState('playing');
      console.log('Combat to playing transition:', success1);

      // Add small delay to ensure state change is processed
      setTimeout(async () => {
        // Handle party status before returning to town
        if (this.engine.party) {
          // Check if entire party is wiped BEFORE removing casualties
          const aliveMembers = this.engine.party.aliveMembers || [];
          const totalMembers = this.engine.party.members.length;
          const isCompleteWipe = aliveMembers.length === 0 && totalMembers > 0;

          console.log('Party wipe check:', {
            aliveMembers: aliveMembers.length,
            totalMembers: totalMembers,
            isCompleteWipe: isCompleteWipe,
          });

          if (isCompleteWipe) {
            // Mark party as LOST IN DUNGEON, not returned to town
            const wipedPartyId = this.engine.party.id;
            this.engine.party.isLost = true;
            this.engine.party.lostDate = new Date().toISOString();
            this.engine.party.lostReason = 'Total Party Kill';
            this.engine.party.lastKnownLocation = {
              dungeon: this.engine.dungeon?.name || 'Corrupted Network',
              level: this.engine.dungeon?.currentLevel || 1,
              position: this.engine.party.position,
            };

            console.log('Party marked as lost in dungeon - complete wipe');

            // DO NOT remove casualties for wiped parties - they stay with the lost party
            // DO NOT call returnToTown() - no survivors exist

            // Show wipe message
            this.engine.party.members.forEach((member: any) => {
              // const status = member.status || 'dead';
              this.addMessage(`${member.name} was lost with the expedition...`, 'death');
            });

            // Save the lost party state
            await this.engine.party.save();

            // Remove as active party - this party is now lost
            Storage.setActiveParty(null);
            console.log(`Wiped party ${wipedPartyId} removed as active party`);

            // Clear the current party from engine to force new party creation
            this.engine.party = null;
          } else {
            // Party has survivors but was forced to return after death
            // DO NOT remove casualties - they can be revived/resurrected if party continues
            // Only mark party as returned to town

            // Count casualties for messaging
            const casualties = this.engine.party.members.filter(
              (m: any) => m.status === 'dead' || m.status === 'unconscious'
            );
            const survivors = this.engine.party.members.filter(
              (m: any) => m.status !== 'dead' && m.status !== 'unconscious'
            );

            console.log(
              `Party forced to return with ${survivors.length} survivors and ${casualties.length} casualties`
            );

            // Show status messages
            casualties.forEach((casualty: any) => {
              const status = casualty.status || 'dead';
              this.addMessage(`${casualty.name} (${status}) needs healing...`, 'warning');
            });

            if (survivors.length > 0) {
              this.addMessage(`The party retreats to town with their wounded...`, 'system');
            }

            this.engine.party.returnToTown();
            console.log('Party returned to town after defeat');
          }

          // Save party state only if party still exists (not wiped)
          if (this.engine.party) {
            try {
              await this.engine.party.save();
              console.log('Party status updated after death handling');
            } catch (error: any) {
              console.error('Failed to save party status after death:', error);
            }
          }
        }

        // Then exit dungeon and return to town (playing → town)
        const success2 = this.engine.gameState.setState('town');
        console.log('Playing to town transition:', success2);

        if (success2) {
          // Check if party was wiped (no active party)
          const activePartyId = Storage.getActivePartyId();

          if (!activePartyId || !this.engine.party) {
            // Party was wiped - show town with no party
            this.showTown(null);
            this.addMessage(
              'Word reaches the town of a failed expedition. No survivors returned...',
              'death'
            );

            // Handle party wipe - create new party
            setTimeout(async () => {
              await this.engine.handlePartyWipe();
              this.updatePartyDisplay(this.engine.party);
            }, 1000); // Brief delay for dramatic effect
          } else {
            // Show town interface with surviving party
            this.showTown(this.engine.party);

            if (this.engine.party.members.length === 0) {
              this.addMessage(
                'Word reaches the town of a failed expedition. No survivors returned...',
                'death'
              );

              // Handle party wipe - create new party
              setTimeout(async () => {
                await this.engine.handlePartyWipe();
                this.updatePartyDisplay(this.engine.party);
              }, 1000); // Brief delay for dramatic effect
            } else {
              this.addMessage(
                'The survivors return to town, bearing news of their fallen comrades...',
                'system'
              );
              this.updatePartyDisplay(this.engine.party);
            }
          }

          // Save all remaining character states (if party exists)
          if (this.engine.party && this.engine.party.members) {
            const savePromises = this.engine.party.members.map((member: any) => {
              if (member.saveToStorage) {
                return member.saveToStorage();
              }
              return Promise.resolve();
            });
            await Promise.all(savePromises);
          }
        } else {
          console.error('Failed to transition to town state');
        }
      }, 50);
    }
  }

  /**
   * Show game menu
   */
  showGameMenu() {
    this.hideGameMenu();

    const isCyber = TextManager.isCyberMode();
    const renderMode = this.engine?.renderer?.renderMode || '3d';

    const modal = document.createElement('div');
    modal.className = 'modal game-menu-modal';
    modal.style.opacity = '1';
    modal.innerHTML = `
      <div class="modal-content">
        <div class="modal-header">
          <h2>Expedition Menu</h2>
        </div>
        <div class="modal-body">
          <div class="game-menu-buttons">
            <button id="resume-game" class="btn-primary" type="button">Resume Expedition</button>
            <button id="save-game" class="btn-secondary" type="button">Save Progress</button>
            <button id="menu-toggle-theme" class="btn-secondary" type="button">
              Theme: ${isCyber ? 'Cyber Vault' : 'Classic Ruins'}
            </button>
            <button id="menu-toggle-render" class="btn-secondary" type="button">
              Viewport: ${renderMode === '3d' ? 'Stylized 3D' : 'Classic Wireframe'}
            </button>
            <button id="menu-return-town" class="btn-secondary" type="button">Return to Town Hub</button>
            <button id="menu-return-title" class="btn-ghost" type="button">Title Screen</button>
            <button id="new-game" class="btn-danger" type="button">New Expedition</button>
          </div>
        </div>
      </div>
    `;

    document.body.appendChild(modal);

    modal.addEventListener('click', (e) => {
      if (e.target === modal) {
        this.hideGameMenu();
      }
    });

    modal.querySelector('#resume-game')!.addEventListener('click', () => {
      this.hideGameMenu();
    });

    modal.querySelector('#save-game')!.addEventListener('click', () => {
      this.engine?.saveGame?.();
      this.showNotification('Progress saved', 'success');
    });

    modal.querySelector('#menu-toggle-theme')!.addEventListener('click', () => {
      this.toggleTerminologyMode();
      this.showGameMenu();
    });

    modal.querySelector('#menu-toggle-render')!.addEventListener('click', () => {
      if (this.engine?.renderer) {
        const next = this.engine.renderer.toggleRenderMode();
        const label = document.getElementById('hud-render-label');
        if (label) label.textContent = next === '3d' ? '3D' : 'Wire';
        this.engine.updateDungeonView();
        this.showGameMenu();
      }
    });

    modal.querySelector('#menu-return-town')!.addEventListener('click', () => {
      this.hideGameMenu();
      this.engine?.gameState?.setState('town');
    });

    modal.querySelector('#menu-return-title')!.addEventListener('click', () => {
      this.hideGameMenu();
      this.engine?.gameState?.setState('title');
    });

    modal.querySelector('#new-game')!.addEventListener('click', () => {
      this.showNewGameConfirmation();
    });

    this.modals.gameMenu = modal;
  }

  /**
   * Hide game menu
   */
  hideGameMenu() {
    if (this.modals.gameMenu) {
      this.modals.gameMenu.remove();
      delete this.modals.gameMenu;
    }
  }

  /**
   * Show new game confirmation modal
   */
  showNewGameConfirmation() {
    const modal = document.createElement('div');
    modal.className = 'modal confirmation-modal';
    modal.innerHTML = `
            <div class="modal-content">
                <h3>New Game</h3>
                <p>Start a new game? This will lose your current progress.</p>
                <div class="modal-buttons">
                    <button id="cancel-new-game" class="btn-secondary">Cancel</button>
                    <button id="confirm-new-game" class="btn-primary">New Game</button>
                </div>
            </div>
        `;

    document.body.appendChild(modal);
    requestAnimationFrame(() => {
      modal.style.opacity = '1';
    });

    // Add event listeners
    modal.querySelector('#cancel-new-game')!.addEventListener('click', () => {
      modal.remove();
    });

    modal.querySelector('#confirm-new-game')!.addEventListener('click', () => {
      modal.remove();
      this.hideGameMenu();
      this.eventSystem.emit('game-state-change', 'character-creation');
    });

    // Close on backdrop click
    modal.addEventListener('click', (e) => {
      if (e.target === modal) {
        modal.remove();
      }
    });
  }

  /**
   * Update UI (called each frame)
   */
  update(_deltaTime: number) {
    // Update any animated UI elements here
    // For now, this is a placeholder
  }

  /**
   * Enable or disable controls
   */
  setControlsEnabled(enabled: boolean) {
    Object.values(this.controlButtons).forEach((button) => {
      if (button) {
        button.disabled = !enabled;
      }
    });
  }

  /**
   * Show loading screen
   */
  showLoadingScreen(message = 'Loading...') {
    const loadingScreen = document.createElement('div');
    loadingScreen.className = 'loading-screen';
    loadingScreen.innerHTML = `
            <div class="loading-title">DESCENT: CYBER WIZARDRY</div>
            <div class="loading-subtitle">${message}</div>
            <div class="loading-progress">
                <div class="loading-bar"></div>
            </div>
        `;

    document.body.appendChild(loadingScreen);
    return loadingScreen;
  }

  /**
   * Hide loading screen
   */
  hideLoadingScreen() {
    const loadingScreen = document.querySelector('.loading-screen');
    if (loadingScreen) {
      loadingScreen.remove();
    }
  }

  /**
   * Show notification
   */
  showNotification(message: string, type = 'info', duration = 3000) {
    const notification = document.createElement('div');
    notification.className = `notification notification-${type}`;
    notification.textContent = message;
    notification.style.cssText = `
            position: fixed;
            top: 20px;
            right: 20px;
            background: rgba(0, 255, 0, 0.1);
            border: 1px solid #00ff00;
            color: #00ff00;
            padding: 10px 20px;
            font-family: 'Courier New', monospace;
            z-index: 1000;
        `;

    document.body.appendChild(notification);

    setTimeout(() => {
      if (notification.parentNode) {
        notification.parentNode.removeChild(notification);
      }
    }, duration);
  }

  /**
   * Show dungeon exploration interface
   */
  showDungeonInterface() {
    const gameContainer = document.getElementById('game-container');
    const uiOverlay = document.getElementById('ui-overlay');
    const viewport = document.getElementById('viewport');
    const canvas = document.getElementById('game-canvas');
    const stageRoot = document.getElementById('stage-root');

    if (gameContainer) gameContainer.style.display = 'block';
    if (uiOverlay) uiOverlay.style.display = '';
    if (viewport) viewport.style.display = 'block';

    // Keep #game-canvas cleanly inside #stage-root so both 3D and wireframe fill 100vw x 100vh
    if (canvas && stageRoot && canvas.parentElement !== stageRoot) {
      stageRoot.insertBefore(canvas, stageRoot.firstChild);
    }

    const movementControls = document.getElementById('movement-controls');
    if (movementControls) movementControls.style.display = '';

    const actionControls = document.getElementById('action-controls');
    if (actionControls) actionControls.style.display = '';

    if (this.engine?.dungeon) {
      this.updateLocationHud(this.engine.dungeon);
      this.updateContextualActions(this.engine.dungeon);
    }
  }

  /**
   * Enable movement controls
   */
  enableMovementControls() {
    const movementButtons = document.querySelectorAll('#movement-controls button');
    movementButtons.forEach((button) => {
      (button as HTMLButtonElement).disabled = false;
    });

    const actionButtons = document.querySelectorAll('#action-controls button');
    actionButtons.forEach((button) => {
      (button as HTMLButtonElement).disabled = false;
    });
  }

  /**
   * Toggle audio on/off
   */
  toggleAudio() {
    if (this.engine?.audioManager) {
      const isEnabled = this.engine.audioManager.toggle();
      const button = document.getElementById('toggle-audio');

      if (button) {
        button.textContent = isEnabled ? '♪' : '✕';
        button.title = isEnabled ? 'Turn Music Off' : 'Turn Music On';
      }

      const status = isEnabled ? 'enabled' : 'disabled';
      this.addMessage(`Audio ${status}.`, 'system');

      if (isEnabled) {
        this.engine.audioManager.refreshTracks();
      }
    }
  }

  /**
   * Force cleanup of all modals to prevent stale references or z-index blocking
   */
  clearAllModals() {
    const modalProperties = [
      'postCombatModal',
      'dungeonEntranceModal',
      'dungeonCasualtyModal',
      'townModal',
      'trainingModal',
      'tradingPostModal',
      'treasureModal',
      'strikeTeamModal',
      'deleteConfirmModal',
      'rosterModal',
      'characterDetailModal',
      'lostAgentsModal',
      'deleteCharacterModal',
      'deathModal',
    ];

    modalProperties.forEach((modalName) => {
      if ((this as any)[modalName]) {
        (this as any)[modalName].destroy?.();
        (this as any)[modalName] = null;
      }
    });

    this.hideGameMenu();

    const orphanedModals = document.querySelectorAll('.modal');
    orphanedModals.forEach((modal) => {
      if (modal.parentNode) {
        modal.parentNode.removeChild(modal);
      }
    });
  }

  /**
   * Show exit button when player is on exit tile
   */
  showExitButton(_data: any) {
    // Check if button already exists
    const existingButton = document.getElementById('exit-dungeon-btn');
    if (existingButton) {
      return; // Button already shown
    }

    // Play sound effect when exit becomes available
    if (this.engine?.audioManager) {
      this.engine.audioManager.playSoundEffect('exitAvailable');
    }

    // Find the control panel to add the exit button
    // const controlPanel = document.getElementById('control-panel');
    const actionControls = document.getElementById('action-controls');

    if (actionControls) {
      // Create exit button
      const exitButton = document.createElement('button');
      exitButton.id = 'exit-dungeon-btn';
      exitButton.className = 'btn btn-warning exit-btn';
      exitButton.innerHTML = '<span data-text-key="exit_dungeon">⚡ Exit to Town</span>';
      exitButton.title = 'Save progress and return to town';

      // Apply TextManager if available
      if (typeof TextManager !== 'undefined') {
        const textEl = exitButton.querySelector('[data-text-key]');
        if (textEl) {
          TextManager.applyToElement(textEl as HTMLElement, 'exit_dungeon');
        }
      }

      // Add click handler
      exitButton.addEventListener('click', async () => {
        await this.handleDungeonExit();
      });

      // Insert the button at the end of action controls
      actionControls.appendChild(exitButton);

      // Add message about the exit
      this.addMessage(
        'You found the dungeon exit! Use the Exit button to return to town.',
        'system'
      );
    }
  }

  /**
   * Hide exit button when player leaves exit tile
   */
  hideExitButton() {
    const exitButton = document.getElementById('exit-dungeon-btn');
    if (exitButton) {
      exitButton.remove();
    }
  }

  /**
   * Show jack deep button when player is on jack deep tile (go deeper)
   */
  showJackDeepButton(_data: any) {
    // Check if button already exists
    const existingButton = document.getElementById('jack-deep-btn');
    if (existingButton) {
      return; // Button already shown
    }

    // Play sound effect when jack becomes available
    if (this.engine?.audioManager) {
      this.engine.audioManager.playSoundEffect('exitAvailable');
    }

    // Find the control panel to add the jack button
    const actionControls = document.getElementById('action-controls');

    if (actionControls) {
      // Create jack deep button
      const jackButton = document.createElement('button');
      jackButton.id = 'jack-deep-btn';
      jackButton.className = 'btn btn-info jack-deep-btn';
      jackButton.innerHTML = '<span>⚡ Jack In Deeper</span>';
      jackButton.title = 'Descend to the next network layer';
      jackButton.style.cssText =
        'background: linear-gradient(135deg, #06b6d4, #0891b2); border-color: #06b6d4;';

      // Add click handler
      jackButton.addEventListener('click', async () => {
        await this.handleJackDeep();
      });

      // Insert the button at the end of action controls
      actionControls.appendChild(jackButton);

      // Add message about the jack
      this.addMessage('Network jack detected! Jack in to dive deeper into the system.', 'system');
    }
  }

  /**
   * Hide jack deep button when player leaves jack deep tile
   */
  hideJackDeepButton() {
    const jackButton = document.getElementById('jack-deep-btn');
    if (jackButton) {
      jackButton.remove();
    }
  }

  /**
   * Show jack entry button when player is on jack entry tile (go up / exit)
   */
  showJackEntryButton(data: any) {
    // Check if button already exists
    const existingButton = document.getElementById('jack-entry-btn');
    if (existingButton) {
      return; // Button already shown
    }

    // Play sound effect when jack becomes available
    if (this.engine?.audioManager) {
      this.engine.audioManager.playSoundEffect('exitAvailable');
    }

    // Find the control panel to add the jack button
    const actionControls = document.getElementById('action-controls');

    if (actionControls) {
      // Create jack entry button - text depends on floor level
      const jackButton = document.createElement('button');
      jackButton.id = 'jack-entry-btn';
      jackButton.className = 'btn btn-warning jack-entry-btn';

      const currentFloor = this.engine?.dungeon?.currentFloor || 1;

      if (currentFloor === 1) {
        // Floor 1 - exit to town
        jackButton.innerHTML = '<span>⚡ Jack Out</span>';
        jackButton.title = 'Return to town';
      } else {
        // Floor 2+ - go back to previous floor
        jackButton.innerHTML = '<span>⚡ Jack Up</span>';
        jackButton.title = `Return to Node ${currentFloor - 1}`;
      }

      jackButton.style.cssText =
        'background: linear-gradient(135deg, #f97316, #ea580c); border-color: #f97316;';

      // Store floor info for handler
      jackButton.dataset.goesToTown = data.goesToTown ? 'true' : 'false';

      // Add click handler
      jackButton.addEventListener('click', async () => {
        await this.handleJackEntry(data);
      });

      // Insert the button at the end of action controls
      actionControls.appendChild(jackButton);

      // Add message about the jack
      if (currentFloor === 1) {
        this.addMessage('Network egress detected! Jack out to return to town.', 'system');
      } else {
        this.addMessage(
          `Network jack detected! Jack up to return to Node ${currentFloor - 1}.`,
          'system'
        );
      }
    }
  }

  /**
   * Hide jack entry button when player leaves jack entry tile
   */
  hideJackEntryButton() {
    const jackButton = document.getElementById('jack-entry-btn');
    if (jackButton) {
      jackButton.remove();
    }
  }

  /**
   * Handle jacking out/up - either return to town (floor 1) or previous floor
   */
  async handleJackEntry(data: any) {
    console.log('Handling jack entry...', data);

    if (this.engine?.dungeon) {
      const currentFloor = this.engine.dungeon.currentFloor;

      if (currentFloor === 1) {
        // Floor 1 - exit to town
        this.hideJackEntryButton();
        await this.handleDungeonExit();
      } else {
        // Floor 2+ - go up one floor
        const result = this.engine.dungeon.changeFloor('up');

        if (result === true) {
          // Successfully moved to previous floor
          this.hideJackEntryButton();

          // Update the view
          this.engine.updateDungeonView();

          // Show message
          const newFloor = this.engine.dungeon.currentFloor;
          this.addMessage(`Jacking up... Now on Node ${newFloor}`, 'success');

          // Play sound
          if (this.engine.audioManager) {
            this.engine.audioManager.playSoundEffect('floorChange');
          }
        } else if (result === 'town') {
          // Signal to return to town (shouldn't happen on floor 2+ but handle it)
          this.hideJackEntryButton();
          await this.handleDungeonExit();
        } else {
          this.addMessage('Cannot jack up from this location.', 'error');
        }
      }
    }
  }

  /**
   * Handle jacking in deeper - descend to next floor
   */
  async handleJackDeep() {
    console.log('Handling jack deep...');

    if (this.engine?.dungeon) {
      // Attempt to change floor
      const result = this.engine.dungeon.changeFloor('down');

      if (result === true) {
        // Successfully moved to next floor
        this.hideJackDeepButton();

        // Update the view
        this.engine.updateDungeonView();

        // Show message
        const floor = this.engine.dungeon.currentFloor;
        this.addMessage(`Jacking deeper into the system... Now on Node ${floor}`, 'success');

        // Play sound
        if (this.engine.audioManager) {
          this.engine.audioManager.playSoundEffect('floorChange');
        }
      } else {
        this.addMessage('Cannot jack in deeper from this location.', 'error');
      }
    }
  }

  /**
   * Show treasure button when player is on treasure tile
   */
  showTreasureButton(data: any) {
    // Check if button already exists
    const existingButton = document.getElementById('treasure-btn');
    if (existingButton) {
      return; // Button already shown
    }

    // Play sound effect when treasure becomes available
    if (this.engine?.audioManager) {
      this.engine.audioManager.playSoundEffect('treasureAvailable');
    }

    // Find the control panel to add the treasure button
    // const controlPanel = document.getElementById('control-panel');
    const actionControls = document.getElementById('action-controls');

    if (actionControls) {
      // Create treasure button
      const treasureButton = document.createElement('button');
      treasureButton.id = 'treasure-btn';
      treasureButton.className = 'btn btn-success treasure-btn treasure-glow';
      treasureButton.innerHTML = '<span data-text-key="open_treasure">💎 Open Chest</span>';
      treasureButton.title = 'Open the treasure chest';

      // Apply TextManager if available
      if (typeof TextManager !== 'undefined') {
        const span = treasureButton.querySelector('[data-text-key]');
        if (span) {
          TextManager.applyToElement(span as HTMLElement, 'open_treasure');
        }
      }

      // Add click handler
      treasureButton.addEventListener('click', () => {
        this.handleTreasureOpen(data);
      });

      // Add to action controls
      actionControls.appendChild(treasureButton);
    }
  }

  /**
   * Hide treasure button when player leaves treasure tile
   */
  hideTreasureButton() {
    const treasureButton = document.getElementById('treasure-btn');
    if (treasureButton) {
      treasureButton.remove();
    }
  }

  /**
   * Handle treasure chest opening - generate loot and show rewards
   */
  async handleTreasureOpen(data: any) {
    console.log('Opening treasure chest at', data);

    // Play treasure opening sound effect
    if (this.engine?.audioManager) {
      this.engine.audioManager.playSoundEffect('treasureOpen');
    }

    // Hide the treasure button immediately
    this.hideTreasureButton();

    // Mark treasure as looted in dungeon
    if (this.engine?.dungeon) {
      this.engine.dungeon.usedSpecials.add(data.treasureKey);
    }

    // Generate loot from migration files
    const loot = this.generateTreasureLoot();

    // Show loot modal
    this.showTreasureLootModal(loot);

    // Add to party inventory if inventory system exists
    if (loot.length > 0 && this.engine?.party) {
      // Add message about finding treasure
      this.addMessage(`You open the treasure chest and find valuable items!`, 'success');

      // TODO: Add items to party inventory when inventory system is integrated
      loot.forEach((item) => {
        this.addMessage(`Found: ${item.name}`, 'treasure');
      });
    } else {
      this.addMessage('The treasure chest is empty...', 'info');
    }
  }

  /**
   * Generate random loot from migration files
   */
  generateTreasureLoot() {
    const loot: any[] = [];
    const lootCount = Math.floor(Math.random() * 3) + 1; // 1-3 items

    // Define loot pools from migration files
    const weaponIds = [
      'weapon_dagger_001',
      'weapon_short_sword_001',
      'weapon_long_sword_001',
      'weapon_staff_001',
      'weapon_mace_001',
      'weapon_bow_001',
      'weapon_crossbow_001',
      'weapon_war_hammer_001',
      'weapon_katana_001',
      'weapon_ninja_blade_001',
    ];

    const armorIds = [
      'armor_leather_001',
      'armor_studded_leather_001',
      'armor_chain_mail_001',
      'armor_plate_mail_001',
      'armor_chain_mail_plus_1_001',
      'armor_cloth_001',
      'armor_banded_mail_001',
    ];

    const shieldIds = [
      'shield_small_001',
      'shield_large_001',
      'shield_plus_1_001',
      'shield_attraction_001',
    ];

    const accessoryIds = [
      'accessory_ring_protection_001',
      'accessory_amulet_health_001',
      'accessory_cloak_elvenkind_001',
      'accessory_ring_weakness_001',
      'accessory_cloak_misfortune_001',
      'accessory_amulet_mysterious_001',
    ];

    // All item pools combined
    const allItemIds = [...weaponIds, ...armorIds, ...shieldIds, ...accessoryIds];

    // Generate random loot
    for (let i = 0; i < lootCount; i++) {
      const randomIndex = Math.floor(Math.random() * allItemIds.length);
      const itemId = allItemIds[randomIndex];

      // Create basic item info (would normally come from migration data)
      const item = {
        id: itemId,
        name: this.getItemDisplayName(itemId),
        type: this.getItemType(itemId),
      };

      loot.push(item);
    }

    return loot;
  }

  /**
   * Get display name for item ID
   */
  getItemDisplayName(itemId: string) {
    // Simple name extraction from ID
    const parts = itemId.split('_');
    let name = parts.slice(1, -1).join(' ');

    // Capitalize words
    name = name
      .split(' ')
      .map((word: any) => word.charAt(0).toUpperCase() + word.slice(1))
      .join(' ');

    return name;
  }

  /**
   * Get item type from ID
   */
  getItemType(itemId: string) {
    if (itemId.startsWith('weapon_')) return 'weapon';
    if (itemId.startsWith('armor_')) return 'armor';
    if (itemId.startsWith('shield_')) return 'shield';
    if (itemId.startsWith('accessory_')) return 'accessory';
    return 'unknown';
  }

  /**
   * Show treasure loot modal with found items
   */
  showTreasureLootModal(loot: any) {
    // Create modal content
    let content = '<div class="treasure-modal-content">';
    content += '<h3>🏆 Treasure Found!</h3>';

    if (loot.length > 0) {
      content += '<div class="loot-list">';
      loot.forEach((item: any) => {
        const typeIcon = this.getItemTypeIcon(item.type);
        content += `<div class="loot-item">`;
        content += `<span class="loot-icon">${typeIcon}</span>`;
        content += `<span class="loot-name">${item.name}</span>`;
        content += `<span class="loot-type">(${item.type})</span>`;
        content += `</div>`;
      });
      content += '</div>';
    } else {
      content += '<p class="no-loot">The chest is empty...</p>';
    }

    content += '<div class="modal-actions">';
    content += '<button id="treasure-continue-btn" class="btn btn-primary">Continue</button>';
    content += '</div>';
    content += '</div>';

    // Create treasure modal if it doesn't exist
    if (!this.treasureModal) {
      this.treasureModal = new Modal({
        id: 'treasure-modal',
        classes: ['treasure-modal'],
        onClose: () => {
          // Modal closed
        },
      });
    }

    // Create and show modal
    this.treasureModal.create(content, '💎 Treasure Chest');
    this.treasureModal.show();

    // Add continue button handler
    const modalBody = this.treasureModal.getBody();
    const continueBtn = modalBody.querySelector('#treasure-continue-btn');
    if (continueBtn) {
      continueBtn.addEventListener('click', () => {
        this.treasureModal.hide();
      });
    }
  }

  /**
   * Get icon for item type
   */
  getItemTypeIcon(type: string) {
    switch (type) {
      case 'weapon':
        return '⚔️';
      case 'armor':
        return '🛡️';
      case 'shield':
        return '🔰';
      case 'accessory':
        return '💍';
      default:
        return '❓';
    }
  }

  /**
   * Handle dungeon exit - save state and return to town
   */
  async handleDungeonExit() {
    console.log('Handling dungeon exit...');
    console.log('Engine exists:', !!this.engine);
    console.log('Dungeon exists:', !!this.engine?.dungeon);
    console.log('Party exists:', !!this.engine?.party);
    console.log('Party ID:', this.engine?.party?.id);

    // Play exit sound effect
    if (this.engine?.audioManager) {
      this.engine.audioManager.playSoundEffect('exitDungeon');
    }

    if (this.engine) {
      // Save dungeon state and characters before exiting
      if (this.engine.dungeon && this.engine.party && this.engine.party.id) {
        try {
          await this.engine.dungeon.saveToDatabase(this.engine.party.id);
          console.log('Dungeon saved before exiting to town');
          this.addMessage('Dungeon progress saved.', 'system');
        } catch (error: any) {
          console.error('Failed to save dungeon before town exit:', error);
          this.addMessage('Warning: Failed to save dungeon progress.', 'error');
        }

        // Save all party members
        if (this.engine.party.members) {
          for (const member of this.engine.party.members) {
            try {
              await Storage.saveCharacter(member);
            } catch (error: any) {
              console.error(`Failed to save character ${member.name}:`, error);
            }
          }
          console.log('Party members saved before exiting to town');
          this.addMessage('Party members saved.', 'system');
        }
      }

      // Hide the exit button
      this.hideExitButton();

      // NEW: Phase out casualties instead of removing from party (Agents Always Part of Teams)
      if (this.engine.party) {
        const casualties = this.engine.party.members.filter((member: any) =>
          Helpers.isDead(member)
        );

        // Phase out casualties instead of removing them
        casualties.forEach((casualty: any) => {
          if (casualty.phaseOut) {
            casualty.phaseOut('combat_casualty');
          }
          const status = casualty.status || 'dead';
          this.addMessage(
            `${casualty.name} (${status}) is phased out but remains part of the Strike Team...`,
            'warning'
          );
        });

        // Mark party as returning to town
        this.engine.party.returnToTown();

        // Save party state
        try {
          await this.engine.party.save();
          console.log('Party status updated to in town');
        } catch (error: any) {
          console.error('Failed to save party town status:', error);
        }
      }

      // Transition to town
      const success = this.engine.gameState.setState('town');

      if (success) {
        // Play town music when exiting to town
        if (this.engine?.audioManager) {
          this.engine.audioManager.fadeToTrack('town');
        }

        // Show town interface
        this.showTown(this.engine.party);

        // Check if party is wiped and handle accordingly
        if (this.engine.party.members.length === 0) {
          this.addMessage('No one survived to return to town.', 'error');

          // Handle party wipe - create new party
          setTimeout(async () => {
            await this.engine.handlePartyWipe();
            this.updatePartyDisplay(this.engine.party);
          }, 1000); // Brief delay for dramatic effect
        } else {
          this.addMessage('The survivors return to town...', 'success');
          this.updatePartyDisplay(this.engine.party);
        }
      } else {
        console.error('Failed to transition to town state');
        this.addMessage('Failed to return to town.', 'error');
      }
    }
  }

  hideTradingPost() {
    if (this.tradingPostModal) {
      this.tradingPostModal.hide();
      this.tradingPostModal = null;
    }
  }

  async showTradingPost(party: any, shopSystem: any, equipmentSystem: any) {
    this.hideTradingPost();

    const stock = await shopSystem.getStandardInventory(equipmentSystem);
    const gold = party.gold || 0;
    const isCyber = TextManager.isCyberMode();

    const stockHTML = stock
      .map(
        (item: any) => `
      <div class="shop-item-row">
        <div>
          <div class="shop-item-name">${item.name}</div>
          <div class="shop-item-meta">${item.type || 'Gear'} · ${item.value}G</div>
        </div>
        <div class="shop-item-actions">
          <button class="buy-btn btn-primary" type="button" data-item="${item.name}" data-cost="${item.value}">Buy</button>
        </div>
      </div>
    `
      )
      .join('');

    let inventoryHTML = (party.inventory || [])
      .map((item: any, index: number) => {
        const baseValue = item.value || 0;
        const sellValue = Math.floor(baseValue / 2);
        const isUnidentified =
          item.unidentified && item.state !== 'IDENTIFIED' && item.identified !== true;
        const trueValue = baseValue || 100;
        const identifyFee = Math.max(50, Math.floor(trueValue * 0.1));

        return `
      <div class="shop-item-row">
        <div>
          <div class="shop-item-name">${item.apparentName || item.name}</div>
          <div class="shop-item-meta">Sell Value: ${sellValue}G</div>
        </div>
        <div class="shop-item-actions">
          ${isUnidentified ? `<button class="identify-btn btn-secondary" type="button" data-index="${index}" data-fee="${identifyFee}">Identify (${identifyFee}G)</button>` : ''}
          <button class="sell-btn btn-secondary" type="button" data-index="${index}">Sell</button>
        </div>
      </div>
    `;
      })
      .join('');

    if ((party.inventory || []).length === 0) {
      inventoryHTML = '<p class="shop-item-meta">Your party pack is currently empty.</p>';
    }

    const content = `
      <div class="trading-post-shell">
        <div class="trading-post-banner">
          <div>
            <div class="town-kicker">${isCyber ? 'MARKET EXCHANGE' : 'OUTFITTER & APPRAISER'}</div>
            <h2 data-text-key="data_exchange">${TextManager.getText('data_exchange', 'Trading Post')}</h2>
          </div>
          <div class="trading-post-gold">
            <span data-text-key="gold">${TextManager.getText('gold', 'Gold')}</span>: <span id="party-gold">${gold}</span>
          </div>
        </div>

        <div class="trading-post-columns">
          <div class="shop-column">
            <h3>${isCyber ? 'Requisition Stock' : 'Merchant Stock'}</h3>
            <div class="shop-list">${stockHTML}</div>
          </div>
          <div class="shop-column">
            <h3>${isCyber ? 'Squad Inventory' : 'Party Pack'}</h3>
            <div class="shop-list">${inventoryHTML}</div>
          </div>
        </div>

        <div class="modal-footer" style="padding: 0; border-top: none; background: transparent;">
          <button id="close-shop-btn" class="btn-secondary" type="button">Return to Hub</button>
        </div>
      </div>
    `;

    this.tradingPostModal = new Modal({
      className: 'modal trading-post-modal',
      closeOnEscape: true,
      closeOnBackdrop: true,
    });

    this.tradingPostModal.setOnClose(() => {
      this.hideTradingPost();
    });

    this.tradingPostModal.create(content);
    this.tradingPostModal.show();
    this.applyGlobalTextManager();
    this.setupTradingPostListeners(
      this.tradingPostModal.getBody(),
      party,
      shopSystem,
      equipmentSystem
    );
  }

  setupTradingPostListeners(
    modalEl: HTMLElement,
    party: any,
    shopSystem: any,
    equipmentSystem: any
  ) {
    const buyBtns = modalEl.querySelectorAll('.buy-btn');
    const sellBtns = modalEl.querySelectorAll('.sell-btn');
    const identifyBtns = modalEl.querySelectorAll('.identify-btn');
    const closeBtn = modalEl.querySelector('#close-shop-btn');

    closeBtn?.addEventListener('click', () => {
      this.hideTradingPost();
    });

    buyBtns.forEach((btn) => {
      btn.addEventListener('click', async (e: any) => {
        const target = e.currentTarget as HTMLElement;
        const itemName = target.getAttribute('data-item')!;
        const cost = parseInt(target.getAttribute('data-cost') || '0', 10);
        if (party.gold < cost) {
          this.addMessage('Not enough gold!', 'error');
          return;
        }
        const result = await shopSystem.buyItem(party, itemName, equipmentSystem);
        if (result.success) {
          this.addMessage(`Purchased ${itemName}.`, 'success');
          this.showTradingPost(party, shopSystem, equipmentSystem);
        } else {
          this.addMessage(result.message, 'error');
        }
      });
    });

    sellBtns.forEach((btn) => {
      btn.addEventListener('click', async (e: any) => {
        const target = e.currentTarget as HTMLElement;
        const idx = parseInt(target.getAttribute('data-index') || '0', 10);
        const result = await shopSystem.sellItem(party, idx);
        if (result.success) {
          this.addMessage(`Sold item for ${result.price}G.`, 'success');
          this.showTradingPost(party, shopSystem, equipmentSystem);
        } else {
          this.addMessage(result.message, 'error');
        }
      });
    });

    identifyBtns.forEach((btn) => {
      btn.addEventListener('click', async (e: any) => {
        const target = e.currentTarget as HTMLElement;
        const idx = parseInt(target.getAttribute('data-index') || '0', 10);
        const result = await shopSystem.identifyItem(party, idx);
        if (result.success) {
          this.addMessage(`Identified item: ${result.item.name}.`, 'success');
          this.showTradingPost(party, shopSystem, equipmentSystem);
        } else {
          this.addMessage(result.message, 'error');
        }
      });
    });
  }
}
