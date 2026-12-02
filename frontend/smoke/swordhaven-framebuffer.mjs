// Keep the same 9 x 7 framebuffer sample points, but group synchronous
// GPU readbacks by row rather than issuing one command per pixel.
export function sampleSwordhavenFramebuffer(gl) {
  const width = gl.drawingBufferWidth;
  const height = gl.drawingBufferHeight;
  const rowPixels = new Uint8Array(width * 4);
  const distinct = new Set();
  for (let row = 1; row <= 7; row += 1) {
    const y = Math.floor(height * row / 8);
    gl.readPixels(0, y, width, 1, gl.RGBA, gl.UNSIGNED_BYTE, rowPixels);
    for (let col = 1; col <= 9; col += 1) {
      const i = Math.floor(width * col / 10) * 4;
      distinct.add([rowPixels[i], rowPixels[i + 1], rowPixels[i + 2]].join(','));
    }
  }
  return distinct;
}
