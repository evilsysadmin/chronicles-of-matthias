import { describe, expect, it } from 'vitest';
import { createChroniclesState, chroniclesReduce } from '../chroniclesOfMatthias.js';
import { chroniclesApplyContentEffects, chroniclesArrivalDirection } from './chroniclesContentRuntime.js';
import { chroniclesMapById, chroniclesMapContentPosition } from './chroniclesMapCatalog.js';

describe('Reciprocal area arrivals face away from the return door', () => {
  it.each([
    ['swordhaven-first-book', 'banner-road-first-book', 'to-first-book-swordhaven', 10, 1, 2],
    ['banner-road-first-book', 'swordhaven-first-book', 'to-first-book-banner-road', 9, 1, 2],
    ['terra-c4', 'banner-road-first-book', 'c3-to-c4', 10, 13, 0],
    ['banner-road-first-book', 'terra-c4', 'c4-to-c3', 10, 1, 2],
    ['terra-b3', 'banner-road-first-book', 'c3-to-b3', 1, 7, 1],
    ['banner-road-first-book', 'terra-b3', 'b3-to-c3', 19, 7, 3],
    ['banner-road-first-book', 'rookwood-first-book', 'to-rookwood-banner-road', 1, 7, 1],
    ['rookwood-first-book', 'banner-road-first-book', 'to-banner-road-rookwood', 19, 10, 3],
    ['swordhaven-first-book', 'swordhaven-sewers', 'sewers-to-swordhaven', 1, 1, 2],
  ])('%s -> %s faces inward from the reciprocal threshold', (source, target, entryExitId, x, y, direction) => {
    for (let oldDirection = 0; oldDirection < 4; oldDirection++) {
      const state = { ...createChroniclesState(source), direction: oldDirection };
      const next = chroniclesApplyContentEffects(state, [{ type: 'transition-map', mapId: target, entryExitId }]);
      expect(next).toMatchObject({ mapId: target, x, y, direction });
      expect(next.party).toEqual(state.party);
      const map = chroniclesMapById(target);
      const entry = map.exits.find(exit => exit.id === entryExitId);
      expect(chroniclesMapContentPosition(map, entry)).toEqual({ x, y });
      const [dx, dy] = [[0, -1], [1, 0], [0, 1], [-1, 0]][direction];
      expect(map.grid[y - dy][x - dx]).toBe('#');
      expect(map.grid[y + dy][x + dx]).not.toBe('#');
    }
  });

  it('applies the arrival heading to the actual confirmed town crossing and allows immediate forward travel', () => {
    const start = { ...createChroniclesState('swordhaven-first-book'), x: 9, y: 2, direction: 0 };
    const standing = chroniclesReduce(start, { type: 'forward', deferAreaTransition: true });
    const arrived = chroniclesReduce(standing, { type: 'cross-area-threshold', exitId: 'to-first-book-banner-road' });
    expect(arrived).toMatchObject({ mapId: 'banner-road-first-book', x: 10, y: 1, direction: 2 });
    const inward = chroniclesReduce(arrived, 'forward');
    expect(inward).toMatchObject({ mapId: arrived.mapId, x: 10, y: 2, direction: 2 });
  });

  it('respects a specified dungeon wall and retains authored direction for non-wall hatches and legacy arrivals', () => {
    const room = { grid: ['#####', '#...#', '#...#', '#####'], regionKind: 'dungeon', partyStart: { direction: 0 } };
    expect(chroniclesArrivalDirection(room, { wallSide: 'west' }, { x: 1, y: 1 })).toBe(1);
    const town = chroniclesMapById('swordhaven-first-book');
    const hatch = town.exits.find(exit => exit.id === 'swordhaven-to-sewers');
    expect(chroniclesArrivalDirection(town, hatch, chroniclesMapContentPosition(town, hatch))).toBe(town.partyStart.direction);
    const next = chroniclesApplyContentEffects(createChroniclesState('crypt-eight-squares'), [
      { type: 'transition-map', mapId: 'gallery-of-forks' },
    ]);
    expect(next.direction).toBe(chroniclesMapById('gallery-of-forks').partyStart.direction);
  });
});
