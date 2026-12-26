import { describe, it, expect } from 'vitest';
import { DeathSystem } from '../game/DeathSystem.ts';
import { Equipment } from '../game/Equipment.ts';

describe('DeathSystem Temple services', () => {
  it('normalizes mixed-case character statuses consistently', () => {
    const ds = new DeathSystem();
    expect(ds.normalizeStatus({ status: 'OK' })).toBe('ok');
    expect(ds.normalizeStatus({ status: 'DEAD' })).toBe('dead');
    expect(ds.normalizeStatus({ status: 'Unconscious' })).toBe('unconscious');
    expect(ds.canAttemptRevival({ status: 'OK' })).toBe(false);
    expect(ds.canAttemptRevival({ status: 'ok' })).toBe(false);
    expect(ds.canAttemptRevival({ status: 'DEAD' })).toBe(true);
  });

  it('heals wounded or unconscious heroes and clears conditions', () => {
    const ds = new DeathSystem();
    const hero: any = {
      name: 'Lyra',
      level: 2,
      currentHP: 4,
      maxHP: 22,
      status: 'POISONED',
      isAlive: true,
      conditions: [{ type: 'poison' }],
    };

    const result = ds.healCharacter(hero);
    expect(result.success).toBe(true);
    expect(result.cost).toBeGreaterThan(0);
    expect(hero.currentHP).toBe(22);
    expect(hero.status).toBe('ok');
    expect(hero.isAlive).toBe(true);
    expect(hero.conditions).toEqual([]);
  });

  it('reads nested character.attributes for resurrection success odds', () => {
    const ds = new DeathSystem();
    const lowPietyHero: any = {
      name: 'Vex',
      level: 1,
      age: 20,
      status: 'dead',
      attributes: { piety: 8, luck: 8 },
    };
    const highPietyHero: any = {
      name: 'Sera',
      level: 1,
      age: 20,
      status: 'dead',
      attributes: { piety: 18, luck: 16 },
    };

    const lowChance = ds.calculateResurrectionChance(lowPietyHero, 'resurrection');
    const highChance = ds.calculateResurrectionChance(highPietyHero, 'resurrection');
    expect(highChance).toBeGreaterThan(lowChance);
  });
});

describe('Equipment equipping', () => {
  it('preserves full item object on character.equipment slot instead of ephemeral ID string', async () => {
    const eq = new Equipment();
    const hero: any = {
      name: 'Kael',
      class: 'Fighter',
      attributes: { strength: 15, agility: 12 },
      equipment: {},
      inventory: [],
    };
    const blade: any = {
      id: 'item_123456_abc',
      templateId: 'weapon_longsword',
      name: 'Long Sword',
      cyberName: 'Plasma Edge',
      type: 'weapon',
      damage: { dice: 1, sides: 8 },
      allowedClasses: ['Fighter'],
    };

    const res = await eq.equipItem(hero, blade);
    expect(res.success).toBe(true);
    expect(hero.equipment.weapon).toEqual(blade);
    expect((hero.equipment.weapon as any).name).toBe('Long Sword');
  });
});
