import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { coverFit, extendCoverEdges } from "../apps/web/src/cover-extension";

test("book covers fit without cropping and preserve aligned frames", () => {
  const css = readFileSync(new URL("../apps/web/src/styles.css", import.meta.url), "utf8");
  const image = css.match(/\.book-cover > img\s*\{([^}]+)\}/)?.[1] || "";
  assert.match(image, /object-fit:\s*contain\s*;/);
  assert.match(image, /object-position:\s*center\s*;/);
  assert.doesNotMatch(image, /object-fit:\s*cover/);
  const frame = css.match(/\.book-cover\s*\{([^}]+)\}/)?.[1] || "";
  assert.match(frame, /aspect-ratio:\s*2\s*\/\s*3\s*;/);
  const component = readFileSync(new URL("../apps/web/src/components/BookCover.tsx", import.meta.url), "utf8");
  assert.match(component, /hasImage \? undefined : \{ backgroundColor: tone \}/);
  assert.match(component, /book-language-strip/);
});

test("edge extension preserves all source pixels in either orientation", () => {
  assert.deepEqual(coverFit(600, 900, 240, 360), {x:0,y:0,width:240,height:360});
  assert.deepEqual(coverFit(600, 800, 240, 360), {x:0,y:20,width:240,height:320});
  assert.deepEqual(coverFit(400, 800, 240, 360), {x:30,y:0,width:180,height:360});
  assert.equal(coverFit(0, 900, 240, 360), null);
  for (const [w,h] of [[600,800],[400,800],[600,900]]) {
    const calls: number[][] = [];
    const image = {naturalWidth:w,naturalHeight:h} as HTMLImageElement;
    const canvas = {width:240,height:360,getContext:()=>({
      clearRect:()=>{}, drawImage:(_image:unknown,...args:number[])=>calls.push(args),
    })} as unknown as HTMLCanvasElement;
    extendCoverEdges(canvas,image);
    assert.equal(calls.length,w/h === 2/3 ? 1 : 3);
    if (w/h > 2/3) {
      assert.deepEqual(calls[1].slice(0,4),[0,0,w,1]);
      assert.deepEqual(calls[2].slice(0,4),[0,h-1,w,1]);
    } else if (w/h < 2/3) {
      assert.deepEqual(calls[1].slice(0,4),[0,0,1,h]);
      assert.deepEqual(calls[2].slice(0,4),[w-1,0,1,h]);
    }
  }
});
