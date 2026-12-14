/** Geometry shared by the original (object-fit: contain) and its edge fill. */
export function coverFit(width: number, height: number, frameWidth: number, frameHeight: number) {
  if (![width, height, frameWidth, frameHeight].every(n => Number.isFinite(n) && n > 0)) return null;
  const scale = Math.min(frameWidth / width, frameHeight / height);
  const w = width * scale, h = height * scale;
  return { x: (frameWidth - w) / 2, y: (frameHeight - h) / 2, width: w, height: h };
}

/**
 * Extend the outermost image pixels to the sides of the frame as needed.
 * This canvas is a backdrop only. The original full-resolution image is
 * rendered on top, unchanged. No pixel readback, network or CORS changes
 * are required, even for signed cross-origin image URLs.
 */
export function extendCoverEdges(canvas: HTMLCanvasElement, image: HTMLImageElement) {
  const ctx = canvas.getContext("2d");
  const sw = image.naturalWidth, sh = image.naturalHeight;
  const cw = canvas.width, ch = canvas.height;
  const fit = coverFit(sw, sh, cw, ch);
  if (!ctx || !fit) return;
  ctx.clearRect(0, 0, cw, ch);
  const { x, y, width, height } = fit;
  try {
    // The original image overlays this canvas. Paint it as a low-resolution
    // base too so subpixel boundaries cannot expose the neutral background.
    ctx.drawImage(image, x, y, width, height);
    if (y > 0.01) {
      // Wider cover: continue its top and bottom edges vertically.
      ctx.drawImage(image, 0, 0, sw, 1, 0, 0, cw, Math.ceil(y + 1));
      ctx.drawImage(image, 0, sh - 1, sw, 1, 0, Math.floor(y + height - 1), cw, Math.ceil(y + 2));
    } else if (x > 0.01) {
      // Taller cover: continue its left and right edges horizontally.
      ctx.drawImage(image, 0, 0, 1, sh, 0, 0, Math.ceil(x + 1), ch);
      ctx.drawImage(image, sw - 1, 0, 1, sh, Math.floor(x + width - 1), 0, Math.ceil(x + 2), ch);
    }
  } catch {
    // A decoding failure must never prevent displaying the original.
    ctx.clearRect(0, 0, cw, ch);
  }
}
