import { describe, expect, it } from 'vitest';
import { chroniclesIsTouchPortraitClick, chroniclesSecondTouchOpensSheet } from './ChroniclesPartyAvatarButton.jsx';

describe('Chronicles portrait touch selection', () => {
  it('does not classify keyboard or assistive clicks as touch after stale pointer metadata', () => {
    expect(chroniclesIsTouchPortraitClick('touch', 0)).toBe(false);
    expect(chroniclesIsTouchPortraitClick('touch', 1)).toBe(true);
    expect(chroniclesIsTouchPortraitClick('', 1)).toBe(false);
    expect(chroniclesIsTouchPortraitClick('mouse', 1)).toBe(false);
    expect(chroniclesIsTouchPortraitClick('pen', 1)).toBe(false);
    expect(chroniclesSecondTouchOpensSheet({
      touch: chroniclesIsTouchPortraitClick('touch', 0),
      previouslyTouched: true, selected: true,
    })).toBe(false);
  });

  it('opens on the second touch of an already selected portrait, without a time limit', () => {
    expect(chroniclesSecondTouchOpensSheet({
      touch: true, previouslyTouched: true, selected: true,
    })).toBe(true);
  });

  it('keeps first touch and switching portraits as selection, never opening a stale folio', () => {
    expect(chroniclesSecondTouchOpensSheet({
      touch: true, previouslyTouched: false, selected: true,
    })).toBe(false);
    expect(chroniclesSecondTouchOpensSheet({
      touch: true, previouslyTouched: true, selected: false,
    })).toBe(false);
  });

  it('does not treat a subsequent mouse or keyboard click as a touch second tap', () => {
    expect(chroniclesSecondTouchOpensSheet({
      touch: false, previouslyTouched: true, selected: true,
    })).toBe(false);
  });
});
