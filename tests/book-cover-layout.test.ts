import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { coverFit, extendCoverEdges, detectCoverMatte, coverPlacement } from "../apps/web/src/cover-extension";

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

test("cover geometry preserves proportions and complete artwork", () => {
  assert.deepEqual(coverFit(600,900,240,360), {x:0,y:0,width:240,height:360});
  assert.deepEqual(coverFit(600,800,240,360), {x:0,y:20,width:240,height:320});
  assert.deepEqual(coverFit(400,800,240,360), {x:30,y:0,width:180,height:360});
  assert.equal(coverFit(0,900,240,360), null);
});

function pixels(width:number,height:number, color:(x:number,y:number)=>number[]) {
  const data = new Uint8ClampedArray(width*height*4);
  for (let y=0;y<height;y++) for (let x=0;x<width;x++) data.set([...color(x,y),255],(y*width+x)*4);
  return {width,height,data} as ImageData;
}
test("only thin neutral uniform matte bars are removed", () => {
  const white = [255,255,255], black=[10,10,10], pink=[210,70,145];
  assert.deepEqual(detectCoverMatte(pixels(240,360,(_x,y)=>y<4||y>=357?black:white)),{top:4,bottom:3,left:0,right:0});
  assert.deepEqual(detectCoverMatte(pixels(240,360,(x,_y)=>x<3?[100,101,102]:pink)),{top:0,bottom:0,left:3,right:0});
  assert.deepEqual(detectCoverMatte(pixels(240,360,(_x,y)=>y<4?pink:white)),{top:0,bottom:0,left:0,right:0});
  assert.deepEqual(detectCoverMatte(pixels(240,360,(_x,y)=>y<35?black:white)),{top:0,bottom:0,left:0,right:0});
  assert.deepEqual(detectCoverMatte(pixels(240,360,(x,y)=>y<4&&x%2===0?black:white)),{top:0,bottom:0,left:0,right:0});
  assert.deepEqual(detectCoverMatte(pixels(240,360,()=>black)),{top:0,bottom:0,left:0,right:0});
});
test("display adjustment clips only the identified source matte",()=>{
  const p=coverPlacement(600,800,{x:0,y:8,width:600,height:792},240,360);
  assert.ok(p);
  assert.equal(p.clipPath,"inset(1% 0% 0% 0%)");
  assert.equal(coverPlacement(600,800,{x:0,y:0,width:600,height:800},240,360),null);
});
test("cross-origin or unavailable sampling still extends interior strips without cropping",()=>{
  const calls:number[][]=[];
  const image={naturalWidth:600,naturalHeight:800} as HTMLImageElement;
  const canvas={width:240,height:360,getContext:()=>({clearRect:()=>{},drawImage:(_image:unknown,...args:number[])=>calls.push(args)})} as unknown as HTMLCanvasElement;
  assert.equal(extendCoverEdges(canvas,image),null);
  assert.equal(calls.length,3);
  assert.ok(calls[0][1]>0);
  assert.ok(calls[1][1]<799);
  assert.deepEqual(calls[2].slice(0,4),[0,0,600,800]);
});
