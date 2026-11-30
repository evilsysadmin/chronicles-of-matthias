import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { bindProfileStorageIdentity, clearProfileCache } from '../profileKeys.js';
import { clearStorageMemoryFallback } from '../safeStorage.js';
import { getChroniclesAudioVolumes, setChroniclesAudioVolume } from './chroniclesVolumePreferences.js';

const USERNAME = 'chess-study-auth-username';
const account = (name) => 'chronicles-audio-levels-v1:' + encodeURIComponent(name);

beforeEach(() => {
  clearStorageMemoryFallback();
  localStorage.clear();
  sessionStorage.clear();
  bindProfileStorageIdentity(null);
});
afterEach(() => {
  bindProfileStorageIdentity(null);
  clearStorageMemoryFallback();
  localStorage.clear();
});

describe('Chronicles account-scoped audio levels', () => {
  it('imports pre-existing standalone music and FX once and survives profile cleanup', () => {
    localStorage.setItem(USERNAME, 'alice');
    bindProfileStorageIdentity('alice');
    localStorage.setItem('chess-study-music-volume', '0.35');
    localStorage.setItem('chronicles-fx-volume', '0.55');

    expect(getChroniclesAudioVolumes()).toEqual({ music: 0.35, fx: 0.55 });
    expect(JSON.parse(localStorage.getItem(account('alice')))).toEqual({
      music: 0.35, fx: 0.55,
    });
    clearProfileCache();
    expect(localStorage.getItem('chess-study-music-volume')).toBeNull();
    expect(getChroniclesAudioVolumes()).toEqual({ music: 0.35, fx: 0.55 });
  });

  it('does not leak audio settings between accounts on the same browser', () => {
    localStorage.setItem(USERNAME, 'Alice');
    bindProfileStorageIdentity('alice');
    setChroniclesAudioVolume('music', 0.2);
    setChroniclesAudioVolume('fx', 0.65);
    expect(getChroniclesAudioVolumes()).toEqual({ music: 0.2, fx: 0.65 });

    localStorage.setItem(USERNAME, 'Bob');
    bindProfileStorageIdentity('bob');
    expect(getChroniclesAudioVolumes()).toEqual({ music: 1, fx: 1 });
    setChroniclesAudioVolume('music', 0);
    setChroniclesAudioVolume('fx', 0);
    expect(getChroniclesAudioVolumes()).toEqual({ music: 0, fx: 0 });

    localStorage.setItem(USERNAME, 'ALICE');
    bindProfileStorageIdentity('alice');
    expect(getChroniclesAudioVolumes()).toEqual({ music: 0.2, fx: 0.65 });
  });

  it('restores a missing migration marker without leaking legacy sliders to another account', () => {
    localStorage.setItem(USERNAME, 'alice');
    bindProfileStorageIdentity('alice');
    localStorage.setItem(account('alice'), JSON.stringify({ music: 0.3, fx: 0 }));
    localStorage.setItem('chronicles-fx-volume', '0.2');
    localStorage.setItem('chess-study-music-volume', '0.4');
    expect(getChroniclesAudioVolumes()).toEqual({ music: 0.3, fx: 0 });
    expect(localStorage.getItem('chronicles-audio-levels-legacy-imported-v1')).toBe('alice');

    localStorage.setItem(USERNAME, 'bob');
    bindProfileStorageIdentity('bob');
    expect(getChroniclesAudioVolumes()).toEqual({ music: 1, fx: 1 });
    expect(JSON.parse(localStorage.getItem(account('alice')))).toEqual({ music: 0.3, fx: 0 });
  });

  it('rejects stale-tab writes when another account has logged in', () => {
    localStorage.setItem(USERNAME, 'alice');
    bindProfileStorageIdentity('alice');
    setChroniclesAudioVolume('music', 0.3);
    setChroniclesAudioVolume('fx', 0.4);
    const previous = localStorage.getItem(account('alice'));
    const oldFx = localStorage.getItem('chronicles-fx-volume');

    localStorage.setItem(USERNAME, 'bob');
    setChroniclesAudioVolume('music', 1);
    setChroniclesAudioVolume('fx', 1);
    expect(localStorage.getItem(account('alice'))).toBe(previous);
    expect(localStorage.getItem(account('bob'))).toBeNull();
    expect(localStorage.getItem('chronicles-fx-volume')).toBe(oldFx);
    expect(getChroniclesAudioVolumes()).toEqual({ music: 1, fx: 1 });
  });

  it.each([
    [{ music: 0, fx: 'broken' }, { music: 0, fx: 1 }, 'fx'],
    [{ music: -1, fx: 0 }, { music: 1, fx: 0 }, 'music'],
    [{ music: 0.35 }, { music: 0.35, fx: 1 }, 'fx'],
  ])('preserves the valid channel of a partially corrupt account record (%j)', (stored, expected, channel) => {
    localStorage.setItem(USERNAME, 'alice');
    bindProfileStorageIdentity('alice');
    localStorage.setItem(account('alice'), JSON.stringify(stored));
    localStorage.setItem('chronicles-audio-levels-legacy-imported-v1', 'alice');
    localStorage.setItem('chronicles-fx-volume', '0.9');
    expect(getChroniclesAudioVolumes()).toEqual(expected);
    setChroniclesAudioVolume(channel, 0.25);
    expect(getChroniclesAudioVolumes()).toEqual({ ...expected, [channel]: 0.25 });
    expect(JSON.parse(localStorage.getItem(account('alice'))))
      .toEqual({ ...expected, [channel]: 0.25 });
  });

  it('rejects late audio writes after another tab logs out, but allows anonymous preferences', () => {
    localStorage.setItem(USERNAME, 'alice');
    bindProfileStorageIdentity('alice');
    setChroniclesAudioVolume('music', 0.3);
    setChroniclesAudioVolume('fx', 0.4);
    const previous = localStorage.getItem(account('alice'));
    localStorage.removeItem(USERNAME);
    // Alice's document is still bound to Alice during this race.
    setChroniclesAudioVolume('fx', 0.9);
    setChroniclesAudioVolume('music', 0.8);
    expect(localStorage.getItem('chronicles-fx-volume')).toBe('0.4');
    expect(localStorage.getItem('chess-study-music-volume')).toBe('0.3');
    expect(localStorage.getItem(account('alice'))).toBe(previous);

    bindProfileStorageIdentity(null);
    setChroniclesAudioVolume('fx', 0.2);
    expect(localStorage.getItem('chronicles-fx-volume')).toBe('0.2');
    expect(localStorage.getItem(account('alice'))).toBe(previous);
  });

  it('repairs a corrupt account record without throwing and keeps zero volume exact', () => {
    localStorage.setItem(USERNAME, 'alice');
    bindProfileStorageIdentity('alice');
    localStorage.setItem(account('alice'), '{broken');
    expect(getChroniclesAudioVolumes()).toEqual({ music: 1, fx: 1 });
    expect(setChroniclesAudioVolume('music', -10)).toBe(0);
    expect(setChroniclesAudioVolume('fx', Number.POSITIVE_INFINITY)).toBe(1);
    expect(getChroniclesAudioVolumes()).toEqual({ music: 0, fx: 1 });
    expect(() => setChroniclesAudioVolume('invalid', 0.5)).toThrow(/Unsupported/);
  });
});
