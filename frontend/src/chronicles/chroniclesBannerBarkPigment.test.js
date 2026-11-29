import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { chroniclesPixelTexture } from './chroniclesPixelTextures.js';

describe('Banner Road continuous bark pigments', () => {
  it('preserves the tiny opaque atlas and directional ridges without Bayer quantization', () => {
    const bark = chroniclesPixelTexture('woodlandbark');
    const original = chroniclesPixelTexture('bark');
    expect(bark).toBe(chroniclesPixelTexture('woodlandbark'));
    expect(bark.image.width).toBe(64);
    expect(bark.image.height).toBe(64);
    expect(bark.magFilter).toBe(original.magFilter);
    expect(bark.minFilter).toBe(original.minFilter);
    expect(bark.wrapS).toBe(THREE.RepeatWrapping);
    expect(bark.wrapT).toBe(THREE.RepeatWrapping);
    const p = bark.image.data;
    const colors = new Set();
    let dx = 0, dy = 0;
    for (let y = 0; y < 64; y++) {
      for (let x = 0; x < 64; x++) {
        const i = 4 * (y * 64 + x);
        colors.add(p.slice(i, i + 3).join(','));
        expect(p[i]).toBeGreaterThanOrEqual(0x51);
        expect(p[i]).toBeLessThanOrEqual(0xc3);
        expect(p[i + 3]).toBe(255);
        dx += Math.abs(p[i] - p[4 * (y * 64 + (x + 1) % 64)]);
        dy += Math.abs(p[i] - p[4 * (((y + 1) % 64) * 64 + x)]);
      }
    }
    expect(colors.size).toBeGreaterThan(40);
    expect(dx).toBeGreaterThan(dy * 1.3);
    const legacy = new Set();
    const oldPixels = original.image.data;
    for (let i = 0; i < oldPixels.length; i += 4) {
      legacy.add(oldPixels.slice(i, i + 3).join(','));
    }
    expect(legacy.size).toBeLessThanOrEqual(4);
  });
});
