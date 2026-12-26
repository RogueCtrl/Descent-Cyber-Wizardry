/**
 * Death and Resurrection System for Descent: Cyber Wizardry
 * Handles character death states, resurrection mechanics, and aging effects
 */

import { Random } from '../utils/Random.ts';
import { EventSystem } from '../core/EventSystem.ts';

export class DeathSystem {
  eventSystem: EventSystem;
  DEATH_STATES: Record<string, any>;
  templeServices: Record<string, any>;

  constructor() {
    this.eventSystem = EventSystem.getInstance();

    // Death state definitions
    this.DEATH_STATES = {
      UNCONSCIOUS: 'unconscious',
      DEAD: 'dead',
      ASHES: 'ashes',
      LOST: 'lost',
    };

    // Temple service configurations
    this.templeServices = {
      healing: {
        name: 'Healing & Purification',
        baseCost: 50,
        description: 'Restore full HP and cure status ailments',
        requirements: [
          'ok',
          'alive',
          'unconscious',
          'poisoned',
          'paralyzed',
          'petrified',
          'confused',
          'scrambled',
        ],
      },
      resurrection: {
        name: 'Resurrection',
        baseCost: 500,
        description: 'Bring back the recently dead',
        requirements: ['dead'],
        baseSuccessChance: 85,
        agingRange: [1, 6],
      },
      restoration: {
        name: 'Restoration',
        baseCost: 1000,
        description: 'Restore from ashes',
        requirements: ['ashes'],
        baseSuccessChance: 60,
        agingRange: [3, 12],
      },
      miracle: {
        name: 'Divine Miracle',
        baseCost: 2500,
        description: 'Last hope for the lost',
        requirements: ['lost'],
        baseSuccessChance: 30,
        agingRange: [6, 24],
      },
    };
  }

  /**
   * Normalize character status to lowercase for consistent comparisons
   */
  normalizeStatus(character: any): string {
    return String(character?.status || 'ok').toLowerCase();
  }

  /**
   * Heal a living or unconscious character to full HP and clear curable ailments
   */
  healCharacter(character: any) {
    const status = this.normalizeStatus(character);
    if (
      status === this.DEATH_STATES.DEAD ||
      status === this.DEATH_STATES.ASHES ||
      status === this.DEATH_STATES.LOST
    ) {
      return {
        success: false,
        cost: 0,
        message: `${character.name} requires resurrection rather than standard healing.`,
      };
    }

    const cost = this.calculateRevivalCost(character, 'healing');
    character.currentHP = character.maxHP;
    character.status = 'ok';
    character.isAlive = true;
    if (Array.isArray(character.conditions)) {
      character.conditions = [];
    }
    delete character.deathTimestamp;
    delete character.deathContext;

    this.eventSystem.emit('character-healed', { character, cost });

    return {
      success: true,
      cost,
      message: `${character.name} has been fully healed (${character.currentHP}/${character.maxHP} HP) and cured of ailments.`,
    };
  }

  /**
   * Handle character death when HP reaches 0 or below
   * @param {Object} character - The dying character
   * @param {Object} deathContext - Context about the death
   * @returns {Object} Death result with new status
   */
  handleCharacterDeath(character: any, deathContext: any = {}) {
    const previousStatus = character.status;
    let newStatus;
    let deathMessage;

    // Determine death state based on damage and current HP
    if (character.currentHP <= -10) {
      // Massive damage - straight to dead
      newStatus = this.DEATH_STATES.DEAD;
      deathMessage = `${character.name} has died from massive trauma!`;
    } else if (character.currentHP <= 0) {
      // Normal death - unconscious first
      newStatus = this.DEATH_STATES.UNCONSCIOUS;
      deathMessage = `${character.name} has fallen unconscious!`;
    }

    // Update character status
    character.status = newStatus;
    character.isAlive = newStatus === this.DEATH_STATES.UNCONSCIOUS;
    character.deathTimestamp = Date.now();
    character.deathContext = deathContext;

    const deathResult = {
      character: character.name,
      previousStatus,
      newStatus,
      message: deathMessage,
      requiresResurrection: newStatus !== this.DEATH_STATES.UNCONSCIOUS,
      canBeRevived: this.canAttemptRevival(character),
      revivalCost: this.calculateRevivalCost(character),
    };

    // Emit death event
    this.eventSystem.emit('character-death', {
      character,
      deathResult,
      deathContext,
    });

    return deathResult;
  }

  /**
   * Attempt to resurrect a character
   * @param {Object} character - Character to resurrect
   * @param {string} serviceType - Type of resurrection service
   * @param {Object} temple - Temple providing the service
   * @returns {Object} Resurrection result
   */
  attemptResurrection(
    character: any,
    serviceType: string = 'resurrection',
    temple: Record<string, any> = {}
  ) {
    const service = this.templeServices[serviceType];
    if (!service) {
      throw new Error(`Unknown resurrection service: ${serviceType}`);
    }

    if (serviceType === 'healing') {
      return this.healCharacter(character);
    }

    const normalizedStatus = this.normalizeStatus(character);

    // Validate character can receive this service
    if (!service.requirements.includes(normalizedStatus)) {
      return {
        success: false,
        message: `${character.name} cannot receive ${service.name} (status: ${character.status})`,
        cost: 0,
      };
    }

    const cost = this.calculateRevivalCost(character, serviceType);
    const successChance = this.calculateResurrectionChance(character, serviceType, temple);
    const success = Random.percent(successChance);

    const result: any = {
      character: character.name,
      service: service.name,
      cost: success ? cost : Math.floor(cost / 2), // Half cost on failure
      successChance,
      success,
      agingEffect: 0,
    };

    if (success) {
      // Successful resurrection
      character.status = 'ok';
      character.isAlive = true;
      character.currentHP = Math.max(1, Math.floor((character.maxHP || 10) * 0.25));

      // Apply aging effect dynamically per attempt
      const [minAge, maxAge] = service.agingRange || [1, 6];
      const agingMonths = Random.integer(minAge, maxAge);
      if (typeof character.ageCharacter === 'function') {
        character.ageCharacter(agingMonths);
      } else {
        character.age = (character.age || 18) + agingMonths / 12;
      }
      result.agingEffect = agingMonths;
      result.message = `${character.name} has been successfully restored! Aged ${agingMonths} months.`;

      // Clear death-related properties
      delete character.deathTimestamp;
      delete character.deathContext;
    } else {
      // Failed resurrection - character moves to worse state
      const degradationResult = this.degradeDeathState(character);
      result.newStatus = degradationResult.newStatus;
      result.message = `Resurrection failed! ${degradationResult.message}`;
    }

    // Emit resurrection event
    this.eventSystem.emit('character-resurrection', {
      character,
      result,
      serviceType,
    });

    return result;
  }

  /**
   * Degrade character to worse death state on failed resurrection
   * @param {Object} character - Character to degrade
   * @returns {Object} Degradation result
   */
  degradeDeathState(character: any) {
    const currentStatus = this.normalizeStatus(character);
    let newStatus;
    let message;

    switch (currentStatus) {
      case this.DEATH_STATES.UNCONSCIOUS:
        newStatus = this.DEATH_STATES.DEAD;
        message = `${character.name} has died from the failed healing attempt.`;
        break;
      case this.DEATH_STATES.DEAD:
        newStatus = this.DEATH_STATES.ASHES;
        message = `${character.name} has been reduced to ashes by the failed resurrection.`;
        break;
      case this.DEATH_STATES.ASHES:
        newStatus = this.DEATH_STATES.LOST;
        message = `${character.name} is now lost forever.`;
        break;
      case this.DEATH_STATES.LOST:
        message = `${character.name} is already lost forever.`;
        return { newStatus: currentStatus, message };
      default:
        message = `${character.name} cannot be degraded further.`;
        return { newStatus: currentStatus, message };
    }

    character.status = newStatus;
    character.isAlive = false;

    return { newStatus, message };
  }

  /**
   * Calculate resurrection success chance
   * @param {Object} character - Character to resurrect
   * @param {string} serviceType - Type of service
   * @param {Object} temple - Temple providing service
   * @returns {number} Success percentage (0-100)
   */
  calculateResurrectionChance(
    character: any,
    serviceType: string,
    temple: Record<string, any> = {}
  ) {
    const service = this.templeServices[serviceType];
    if (serviceType === 'healing') return 100;
    let baseChance = service.baseSuccessChance || 50;

    // Character attribute modifiers (support both nested attributes and flat properties)
    const piety = character.attributes?.piety ?? character.piety ?? 10;
    const luck = character.attributes?.luck ?? character.luck ?? 10;

    // Higher piety helps with divine magic
    const pietyBonus = Math.floor((piety - 10) / 2);
    const luckBonus = Math.floor((luck - 10) / 4);

    // Age penalty - older characters are harder to resurrect
    const agePenalty = Math.max(0, Math.floor(((character.age || 18) - 30) / 5));

    // Level bonus - higher level characters are more resilient
    const levelBonus = Math.floor((character.level || 1) / 2);

    // Temple quality modifier
    const templeBonus = (temple as any).quality || 0;

    // Time since death penalty (for dead characters)
    let timePenalty = 0;
    if (character.deathTimestamp) {
      const daysSinceDeath = (Date.now() - character.deathTimestamp) / (1000 * 60 * 60 * 24);
      timePenalty = Math.floor(daysSinceDeath / 7) * 5; // -5% per week
    }

    const finalChance = Math.max(
      5,
      Math.min(
        95,
        baseChance + pietyBonus + luckBonus + levelBonus + templeBonus - agePenalty - timePenalty
      )
    );

    return finalChance;
  }

  /**
   * Calculate cost for resurrection service
   * @param {Object} character - Character to resurrect
   * @param {string} serviceType - Type of service
   * @returns {number} Cost in gold
   */
  calculateRevivalCost(character: any, serviceType: string = 'resurrection') {
    const service = this.templeServices[serviceType];
    if (!service) return 0;

    const baseCost = service.baseCost;
    const normalizedStatus = this.normalizeStatus(character);

    // Level modifier - higher level characters cost more
    const levelMultiplier = 1 + ((character.level || 1) - 1) * 0.1;

    if (serviceType === 'healing') {
      return Math.floor(baseCost * levelMultiplier);
    }

    // Status modifier - worse states cost more
    const statusMultipliers: Record<string, number> = {
      [this.DEATH_STATES.UNCONSCIOUS]: 0.2,
      [this.DEATH_STATES.DEAD]: 1.0,
      [this.DEATH_STATES.ASHES]: 1.5,
      [this.DEATH_STATES.LOST]: 2.0,
    };

    const statusMultiplier = statusMultipliers[normalizedStatus] || 1.0;

    return Math.floor(baseCost * levelMultiplier * statusMultiplier);
  }

  /**
   * Check if character can attempt revival
   * @param {Object} character - Character to check
   * @returns {boolean} Whether revival is possible
   */
  canAttemptRevival(character: any) {
    const status = this.normalizeStatus(character);
    return status !== this.DEATH_STATES.LOST && status !== 'ok';
  }

  /**
   * Get available services for a character's current state
   * @param {Object} character - Character to check
   * @returns {Array} Available temple services
   */
  getAvailableServices(character: any) {
    const available: any[] = [];
    const status = this.normalizeStatus(character);

    for (const [serviceKey, service] of Object.entries(this.templeServices)) {
      if (
        service.requirements.includes(status) ||
        (status === 'ok' && service.requirements.includes('alive'))
      ) {
        available.push({
          key: serviceKey,
          ...service,
          cost: this.calculateRevivalCost(character, serviceKey),
          successChance: this.calculateResurrectionChance(character, serviceKey),
        });
      }
    }

    return available;
  }

  /**
   * Handle natural recovery for unconscious characters
   * @param {Object} character - Unconscious character
   * @param {number} hours - Hours of rest
   * @returns {Object} Recovery result
   */
  handleNaturalRecovery(character: any, hours = 8) {
    if (this.normalizeStatus(character) !== this.DEATH_STATES.UNCONSCIOUS) {
      return { success: false, message: 'Character is not unconscious' };
    }

    // Base recovery chance based on vitality
    const vitality = character.vitality || 10;
    const baseChance = 30 + (vitality - 10) * 5;
    const timeBonus = Math.floor(hours / 4) * 10; // +10% per 4 hours

    const recoveryChance = Math.min(90, baseChance + timeBonus);
    const success = Random.percent(recoveryChance);

    if (success) {
      character.status = 'ok';
      character.isAlive = true;
      character.currentHP = 1;
      delete character.deathTimestamp;
      delete character.deathContext;

      return {
        success: true,
        message: `${character.name} has regained consciousness naturally!`,
        recoveryChance,
      };
    }

    return {
      success: false,
      message: `${character.name} remains unconscious.`,
      recoveryChance,
    };
  }

  /**
   * Get death state information for UI
   * @param {string} status - Death status
   * @returns {Object} Status information
   */
  getStatusInfo(status: string) {
    const statusInfo = {
      [this.DEATH_STATES.UNCONSCIOUS]: {
        name: 'Unconscious',
        description: 'Knocked out but may recover naturally',
        color: 'yellow',
        severity: 1,
      },
      [this.DEATH_STATES.DEAD]: {
        name: 'Dead',
        description: 'Recently deceased, resurrection possible',
        color: 'red',
        severity: 2,
      },
      [this.DEATH_STATES.ASHES]: {
        name: 'Ashes',
        description: 'Reduced to ashes, restoration very difficult',
        color: 'darkred',
        severity: 3,
      },
      [this.DEATH_STATES.LOST]: {
        name: 'Lost Forever',
        description: 'Soul is lost, only divine miracle might help',
        color: 'black',
        severity: 4,
      },
    };

    return (
      (statusInfo as Record<string, any>)[status] || {
        name: 'Unknown',
        description: 'Status unknown',
        color: 'gray',
        severity: 0,
      }
    );
  }

  /**
   * Process time effects on dead characters
   * @param {Object} character - Character to process
   * @param {number} hoursElapsed - Hours that have passed
   * @returns {Object} Time effect result
   */
  processTimeEffects(character: any, hoursElapsed: number) {
    if (character.status === 'OK' || character.status === this.DEATH_STATES.LOST) {
      return { noChange: true };
    }

    // Dead characters may degrade over time
    if (character.status === this.DEATH_STATES.DEAD && hoursElapsed > 168) {
      // 1 week
      const degradeChance = Math.floor(hoursElapsed / 168) * 10; // 10% per week
      if (Random.percent(degradeChance)) {
        return this.degradeDeathState(character);
      }
    }

    return { noChange: true };
  }
}

// Export singleton instance
export const deathSystem = new DeathSystem();
