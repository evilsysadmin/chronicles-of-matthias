import { describe, it, expect, vi } from 'vitest';
import { chroniclesGridExplorationStep } from './chroniclesGridExplorationStep.js';
import { chroniclesActiveEnemies } from '../chroniclesOfMatthias.js';
import { chroniclesEnemyCanAttackParty, chroniclesEnemyAttackReach, chroniclesResolveEnemyActor } from '../chroniclesOfMatthiasTurns.js';

vi.mock('../chroniclesOfMatthias.js', () => ({
  chroniclesReduce: vi.fn((state, action) => action === 'forward'
    ? { ...state, x: state.x + 1, turns: state.turns + 1 }
    : action === 'transition'
      ? { ...state, mapId: 'crypt-eight-squares', x: 1, y: 5, turns: state.turns + 1 }
    : action === 'blocked'
      ? { ...state, message: 'pared', turns: state.turns + 1 }
      : action === 'rejected' ? { ...state, message: 'acción denegada' }
        : action === 'cast' || action === 'volley' || action === 'turn-right'
          ? { ...state, turns: state.turns + 1,
              ...(action === 'turn-right' ? { direction: (state.direction + 1) % 4 } : {}) }
          : state),
  chroniclesActiveEnemies: vi.fn(() => [{ id: 'sentinel' }]),
}));
vi.mock('../chroniclesOfMatthiasTurns.js', () => ({
  chroniclesEnemyCanAttackParty: vi.fn(() => false),
  chroniclesEnemyAttackReach: vi.fn(() => 1),
  chroniclesResolveEnemyActor: vi.fn(state => state),
  chroniclesRememberEnemySight: vi.fn((state, enemy) => ({
    ...state,
    enemyAwareness: {
      ...(state.enemyAwareness || {}),
      [enemy.id]: { x: state.x, y: state.y, tick: state.explorationEnemySteps },
    },
  })),
  chroniclesRuntimeEnemyPosition: vi.fn((state) => state.enemyPositions?.sentinel || { x: 4, y: 2 }),
  chroniclesChooseEnemyStep: vi.fn((state) => {
    const p = state.enemyPositions?.sentinel || { x: 4, y: 2 };
    return { x: p.x - 1, y: p.y };
  }),
}));
describe('one party tile, one enemy move', () => {
  const state = { x: 1, y: 1, direction: 0, turns: 0, phase: 'explore', enemyPositions: { sentinel: { x: 4, y: 2 } } };
  it('moves enemies exactly once after a successful tile step', () => {
    const first = chroniclesGridExplorationStep(state, 'forward');
    expect(first.x).toBe(2);
    expect(first.enemyPositions.sentinel).toEqual({ x: 3, y: 2 });
    expect(first.explorationEnemySteps).toBe(1);
    expect(first.enemyAwareness.sentinel).toEqual({ x: 2, y: 1, tick: 1 });
    const second = chroniclesGridExplorationStep(first, 'forward');
    expect(second.enemyPositions.sentinel).toEqual({ x: 2, y: 2 });
    expect(second.explorationEnemySteps).toBe(2);
    expect(second.enemyAwareness.sentinel).toEqual({ x: 3, y: 1, tick: 2 });
  });
  it('enters initiative without giving an in-reach enemy a free escape move', () => {
    chroniclesEnemyCanAttackParty.mockReturnValueOnce(true);
    const next = chroniclesGridExplorationStep(state, 'forward');
    expect(next.x).toBe(2);
    expect(next.enemyPositions).toEqual(state.enemyPositions);
    expect(next.explorationEnemySteps).toBe(1);
  });
  it('does not replay the preceding enemy shot when MM3 melee contact preempts movement', () => {
    const previousEvents = [{ type: 'attack', enemyId: 'archer' }];
    const before = { ...state, combatRules: 'mm3', enemyTurnEvents: previousEvents };
    chroniclesEnemyCanAttackParty.mockReturnValueOnce(true);
    const next = chroniclesGridExplorationStep(before, 'forward');
    expect(next.enemyTurnEvents).toEqual([]);
    expect(next.enemyPositions).toEqual(before.enemyPositions);
    expect(next.explorationEnemySteps).toBe(1);
    expect(before.enemyTurnEvents).toBe(previousEvents);
    expect(chroniclesGridExplorationStep(before, 'rejected').enemyTurnEvents).toBe(previousEvents);
  });
  it('does not duplicate a ranged event when a later actor resolver returns its input', () => {
    const shot = { type: 'attack', enemyId: 'archer-a' };
    chroniclesActiveEnemies.mockReturnValueOnce([{ id: 'archer-a' }, { id: 'archer-b' }]);
    // Two checks for the contact scan, then one per ranged actor.
    chroniclesEnemyCanAttackParty.mockReturnValueOnce(true).mockReturnValueOnce(true)
      .mockReturnValueOnce(true).mockReturnValueOnce(true);
    chroniclesEnemyAttackReach.mockReturnValueOnce(3).mockReturnValueOnce(3)
      .mockReturnValueOnce(3).mockReturnValueOnce(3);
    chroniclesResolveEnemyActor.mockImplementationOnce(input => ({
      ...input, enemyTurnEvents: [shot], turnPhase: 'enemy',
    })).mockImplementationOnce(input => input);
    const next = chroniclesGridExplorationStep({ ...state, combatRules: 'mm3' }, 'forward');
    expect(next.enemyTurnEvents).toEqual([shot]);
    expect(next.enemyPositions).toEqual(state.enemyPositions);
    expect(next.turnPhase).toBe('party');
    expect(next.explorationEnemySteps).toBe(1);
  });
  it('does not move destination enemies during an authored area transition', () => {
    const before = { ...state, mapId: 'swordhaven-square' };
    const arrived = chroniclesGridExplorationStep(before, 'transition');
    expect(arrived.mapId).toBe('crypt-eight-squares');
    expect(arrived.enemyPositions).toEqual(before.enemyPositions);
    expect(arrived.explorationEnemySteps).toBeUndefined();
  });
  it('moves aware enemies once for turns, spells, or arrows without player displacement', () => {
    for (const action of ['turn-right', 'cast', 'volley']) {
      const progressed = chroniclesGridExplorationStep(state, action);
      expect(progressed.enemyPositions.sentinel).toEqual({ x: 3, y: 2 });
      expect(progressed.explorationEnemySteps).toBe(1);
      expect(progressed.turns).toBe(1);
    }
  });
  it('advances when a blocked step costs a turn, but not when an action is refused', () => {
    const blocked = chroniclesGridExplorationStep(state, 'blocked');
    expect(blocked.enemyPositions.sentinel).toEqual({ x: 3, y: 2 });
    expect(blocked.message).toBe('pared');
    expect(blocked.explorationEnemySteps).toBe(1);
    const refused = chroniclesGridExplorationStep(state, 'rejected');
    expect(refused.enemyPositions).toEqual(state.enemyPositions);
    expect(refused.explorationEnemySteps).toBeUndefined();
  });
  it('does not grant exploration movement during initiative combat', () => {
    const combat = { ...state, phase: 'combat' };
    const resolved = chroniclesGridExplorationStep(combat, 'forward');
    expect(resolved.enemyPositions).toEqual(combat.enemyPositions);
    expect(resolved.explorationEnemySteps).toBeUndefined();
  });
  it('advances from a restored exploration clock without double-ticking other actions', () => {
    const saved = { ...state, explorationEnemySteps: 17, enemyAwareness: { ancient: { tick: 14 } } };
    const moved = chroniclesGridExplorationStep(saved, 'forward');
    expect(moved.explorationEnemySteps).toBe(18);
    expect(moved.enemyAwareness.ancient).toEqual({ tick: 14 });
    expect(chroniclesGridExplorationStep(moved, 'turn-right').explorationEnemySteps).toBe(19);
    expect(chroniclesGridExplorationStep(moved, 'rejected').explorationEnemySteps).toBe(18);
  });
});
