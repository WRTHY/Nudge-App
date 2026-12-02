// The tray icon's warmth dot: a small filled circle in the bottom-right corner whose colour warms
// (amber, orange, red) as personal projects go quiet. Pure pixel work on a raw bitmap, so it's testable.

/** Colours by warmth level (1 to 3), as [r, g, b]. */
const DOT_COLORS = { 1: [245, 179, 1], 2: [249, 115, 22], 3: [239, 68, 68] };

/**
 * Returns a copy of a BGRA bitmap (Electron's nativeImage.toBitmap()) with a dot painted on.
 * The dot has a thin light ring so it reads on both dark and light taskbars.
 */
function paintDot(bitmap, width, height, [r, g, b]) {
  const out = Buffer.from(bitmap);
  const radius = Math.max(2, Math.round(Math.min(width, height) * 0.24));
  const cx = width - radius - 0.5;
  const cy = height - radius - 0.5;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const d = Math.hypot(x - cx, y - cy);
      if (d > radius + 0.5) continue;
      const i = (y * width + x) * 4;
      const ring = d > radius - 0.8;
      out[i] = ring ? 255 : b;
      out[i + 1] = ring ? 255 : g;
      out[i + 2] = ring ? 255 : r;
      out[i + 3] = 255;
    }
  }
  return out;
}

module.exports = { paintDot, DOT_COLORS };
