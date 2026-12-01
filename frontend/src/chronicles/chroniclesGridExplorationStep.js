import { chroniclesReduce, chroniclesActiveEnemies } from '../chroniclesOfMatthias.js';
import {
  chroniclesChooseEnemyStep,
  chroniclesEnemyCanAttackParty,
  chroniclesEnemyAttackReach,
  chroniclesResolveEnemyActor,
  chroniclesRememberEnemySight,
  chroniclesRuntimeEnemyPosition,
} from '../chroniclesOfMatthiasTurns.js';

// A spent exploration turn advances creature awareness and movement even
// without player displacement (turning, shooting into an empty corridor,
// casting). Refused actions and authored map transitions do not advance time.
export function chroniclesAdvanceExplorationEnemies(before, after) {
  if (!before || !after || before.phase !== 'explore' || after.phase !== 'explore'
    || before.initiative || after.initiative || before.mapId !== after.mapId
    || !(Number(after.turns) > Number(before.turns))) return after;

  const progressed = {
    ...after,
    explorationEnemySteps: Math.max(0, Math.floor(Number(after.explorationEnemySteps) || 0)) + 1,
    // These are events from this exploration tick only, including the
    // early return when melee contact hands control to initiative.
    enemyTurnEvents: [],
  };
  const enemies = chroniclesActiveEnemies(progressed);
  // MM3 melee contact belongs to initiative: no free swing or retreat.
  // Other modes retain the previous pre-engagement behavior.
  if (enemies.some((enemy) => chroniclesEnemyCanAttackParty(progressed, enemy)
    && (progressed.combatRules !== 'mm3' || chroniclesEnemyAttackReach(enemy) === 1))) return progressed;

  let current = progressed;
  const shots = [];
  for (const enemy of enemies) {
    if (current.phase !== 'explore') break;
    // Use the real enemy actor's to-hit, armor and damage mechanics once per
    // spent exploration turn, without opening initiative or granting a free
    // move after a shot. Blocked rays never produce shots.
    if (current.combatRules === 'mm3' && chroniclesEnemyAttackReach(enemy) > 1
      && chroniclesEnemyCanAttackParty(current, enemy)) {
      // The resolver may return its input unchanged (e.g. a stale actor
      // is no longer active). Do not count the previous actor's events
      // again as if they were produced by this one.
      const acted = chroniclesResolveEnemyActor(current, enemy.id);
      if (acted === current) continue;
      const events = acted.enemyTurnEvents || [];
      if (events.some((event) => event.type === 'attack')) {
        shots.push(...events);
        current = { ...acted, turnPhase: 'party', enemyTurnEvents: [...shots] };
        continue;
      }
      // Paralysis or a legitimate retreat still costs that enemy its turn.
      if (events.length) {
        current = { ...acted, turnPhase: 'party', enemyTurnEvents: [...shots, ...events] };
        shots.push(...events);
        continue;
      }
    }
    current = chroniclesRememberEnemySight(current, enemy);
    const from = chroniclesRuntimeEnemyPosition(current, enemy);
    const to = chroniclesChooseEnemyStep(current, enemy);
    if (!to || (to.x === from.x && to.y === from.y)) continue;
    current = {
      ...current,
      enemyPositions: {
        ...(current.enemyPositions || {}),
        [enemy.id]: { x: to.x, y: to.y },
      },
    };
  }
  return current;
}

export function chroniclesGridExplorationStep(state, action) {
  return chroniclesAdvanceExplorationEnemies(state, chroniclesReduce(state, action));
}
