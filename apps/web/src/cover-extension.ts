/** Geometry shared by the original cover and its adaptive extension. */
export function coverFit(width: number, height: number, frameWidth: number, frameHeight: number) {
  if (![width, height, frameWidth, frameHeight].every(n => Number.isFinite(n) && n > 0)) return null;
  const scale = Math.min(frameWidth / width, frameHeight / height);
  const w = width * scale, h = height * scale;
  return { x: (frameWidth - w) / 2, y: (frameHeight - h) / 2, width: w, height: h };
}

type Side = "top" | "bottom" | "left" | "right";
type Insets = Record<Side, number>;
type RGB = [number, number, number];
const emptyInsets = (): Insets => ({top: 0, bottom: 0, left: 0, right: 0});
const distance = (a: RGB, b: RGB) => Math.max(...a.map((v, i) => Math.abs(v - b[i])));

function linePixels(data: ImageData, side: Side, depth: number): RGB[] {
  const horizontal = side === "top" || side === "bottom";
  const length = horizontal ? data.width : data.height;
  const samples: RGB[] = [];
  for (let i = 0; i < 32; i++) {
    const position = Math.min(length - 1, Math.floor(length * (.05 + .90 * i / 31)));
    const x = horizontal ? position : side === "left" ? depth : data.width - 1 - depth;
    const y = horizontal ? side === "top" ? depth : data.height - 1 - depth : position;
    const offset = 4 * (y * data.width + x);
    if (data.data[offset + 3] < 245) continue;
    samples.push([data.data[offset], data.data[offset + 1], data.data[offset + 2]]);
  }
  return samples;
}

function medianColor(line: RGB[]): RGB {
  return [0,1,2].map(c => line.map(p => p[c]).sort((a,b) => a-b)[Math.floor(line.length / 2)] || 0) as RGB;
}
function fraction(line: RGB[], predicate: (p: RGB) => boolean) {
  return line.length ? line.filter(predicate).length / line.length : 0;
}

/** Only identify very thin, uniform, nearly neutral dark/gray matte bars.
 * Require an abrupt, sustained transition across almost the entire edge.
 * Colored borders, text, gradients and uncertain edges are left intact.
 * Insets are in sampled pixels, not the original file's coordinates.
 */
export function detectCoverMatte(data: ImageData): Insets {
  const result = emptyInsets();
  for (const side of ["top", "bottom", "left", "right"] as const) {
    const dimension = side === "top" || side === "bottom" ? data.height : data.width;
    const limit = Math.floor(dimension * .035);
    if (limit < 1) continue;
    const outer = linePixels(data, side, 0);
    const color = medianColor(outer);
    const neutral = Math.max(...color) - Math.min(...color) <= 22;
    if (!neutral || Math.max(...color) > 185 || outer.length < 30 ||
        fraction(outer, p => distance(p,color) <= 13) < .97) continue;
    for (let depth = 1; depth <= limit; depth++) {
      const current = linePixels(data, side, depth);
      if (current.length < 30) break;
      if (fraction(current, p => distance(p,color) <= 18) >= .94) continue;
      // A small antialiased transition may be present. Never skip a line
      // containing substantial mixed content to search for another boundary.
      const next = linePixels(data, side, depth + 1);
      const after = linePixels(data, side, depth + 2);
      if ([current,next,after].every(line => line.length >= 30 &&
          fraction(line,p => distance(p,color) >= 40) >= .94)) {
        result[side] = depth;
      }
      break;
    }
  }
  return result;
}

type SourceRect = {x:number; y:number; width:number; height:number};
export type CoverPlacement = {left:string; top:string; width:string; height:string; clipPath:string};

/** Downsample just for analysis; no changes are saved to the source file. */
function sampleMatte(image: HTMLImageElement): SourceRect {
  const sw = image.naturalWidth, sh = image.naturalHeight;
  const full = {x:0,y:0,width:sw,height:sh};
  try {
    const sample = document.createElement("canvas");
    const scale = Math.min(1, 360 / Math.max(sw,sh));
    sample.width = Math.max(1,Math.round(sw * scale));
    sample.height = Math.max(1,Math.round(sh * scale));
    const ctx = sample.getContext("2d", {willReadFrequently:true});
    if (!ctx) return full;
    ctx.drawImage(image,0,0,sample.width,sample.height);
    const trim = detectCoverMatte(ctx.getImageData(0,0,sample.width,sample.height));
    const x = Math.floor(trim.left * sw / sample.width);
    const y = Math.floor(trim.top * sh / sample.height);
    return {x,y,width:sw-x-Math.floor(trim.right*sw/sample.width),
      height:sh-y-Math.floor(trim.bottom*sh/sample.height)};
  } catch {
    // Cross-origin image without pixel access: keep all original pixels.
    return full;
  }
}

export function coverPlacement(sw:number, sh:number, source:SourceRect, cw:number,ch:number): CoverPlacement | null {
  if (source.x === 0 && source.y === 0 && source.width === sw && source.height === sh) return null;
  const fit = coverFit(source.width,source.height,cw,ch);
  if (!fit) return null;
  const scale = fit.width/source.width;
  return {
    left: ((fit.x-source.x*scale)/cw*100)+"%",
    top: ((fit.y-source.y*scale)/ch*100)+"%",
    width: (sw*scale/cw*100)+"%",
    height: (sh*scale/ch*100)+"%",
    clipPath: "inset("+(source.y/sh*100)+"% "+((sw-source.x-source.width)/sw*100)+"% "+((sh-source.y-source.height)/sh*100)+"% "+(source.x/sw*100)+"%)",
  };
}

/** A narrow interior strip (rather than one extreme pixel) supplies the
 * extension. It is painted underneath the intact, high-resolution artwork.
 * On images that cannot be sampled, the interior strip still prevents
 * accidentally extending a one-pixel scan border.
 */
export function extendCoverEdges(canvas: HTMLCanvasElement, image: HTMLImageElement): CoverPlacement | null {
  const ctx = canvas.getContext("2d");
  const sw = image.naturalWidth, sh = image.naturalHeight;
  const cw = canvas.width, ch = canvas.height;
  if (!ctx || !coverFit(sw,sh,cw,ch)) return null;
  const source = sampleMatte(image);
  const fit = coverFit(source.width,source.height,cw,ch)!;
  const {x,y,width,height} = fit;
  ctx.clearRect(0,0,cw,ch);
  try {
    const sx=source.x, sy=source.y, iw=source.width, ih=source.height;
    // Offset slightly inside the edge and use a multi-pixel strip.
    // Cap the offset so thin decorative borders are not skipped.
    const dx=Math.min(Math.floor(iw*.012),12), dy=Math.min(Math.floor(ih*.012),12);
    const bw=Math.max(1,Math.min(4,Math.floor(iw*.01)));
    const bh=Math.max(1,Math.min(4,Math.floor(ih*.01)));
    if (y > .01) {
      ctx.drawImage(image,sx,sy+dy,iw,bh,0,0,cw,Math.ceil(y+1));
      ctx.drawImage(image,sx,Math.max(sy,sy+ih-dy-bh),iw,bh,0,Math.floor(y+height-1),cw,Math.ceil(y+2));
    } else if (x > .01) {
      ctx.drawImage(image,sx+dx,sy,bw,ih,0,0,Math.ceil(x+1),ch);
      ctx.drawImage(image,Math.max(sx,sx+iw-dx-bw),sy,bw,ih,Math.floor(x+width-1),0,Math.ceil(x+2),ch);
    }
    ctx.drawImage(image,sx,sy,iw,ih,x,y,width,height);
    return coverPlacement(sw,sh,source,cw,ch);
  } catch {
    ctx.clearRect(0,0,cw,ch);
    return null;
  }
}
