import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { filterBooks, prioritizeBooksByLocale } from "../packages/domain/src";
import type { Book } from "../packages/domain/src";

const mobile=(path:string)=>fs.readFileSync("apps/mobile/"+path,"utf8");

test("filters remain immediate for small catalogues and use the same normalized matching",()=>{
  const books=[
    {id:"a",title:"Psicologia Junguiana",authors:["C. G. Jung"],translators:[],topics:["mbti"],schools:[],language:"Português"},
    {id:"b",title:"Natureza dual do homem",authors:["Aušra Augusta"],translators:[],topics:["socionics"],schools:["Modelo A"],language:"English"},
  ] as unknown as Book[];
  assert.deepEqual(filterBooks(books,"ausra","socionics","Modelo A").map(b=>b.id),["b"]);
  assert.deepEqual(filterBooks(books,"","mbti","").map(b=>b.id),["a"]);
  assert.equal(prioritizeBooksByLocale(books,"pt")[0].id,"a");
  const search=mobile("src/native-core.ts");
  assert.match(search,/books.length>=1200/);
  assert.doesNotMatch(search,/setTimeout/);
  assert.match(search,/books:immediate/);
  const library=mobile("src/LibraryPane.tsx");
  assert.match(library,/keyboardShouldPersistTaps="always"/);
  assert.match(library,/scrollToOffset\(\{offset:0,animated:false\}\)/);
  assert.doesNotMatch(library,/warmCover|entryDelay|ScreenTransition/);
});

test("tabs remain mounted, native ripple is immediate, and covers maintain fixed geometry",()=>{
  const app=mobile("App.tsx");
  assert.match(app,/mounted\("library"\)&&<TabSlot/);
  assert.match(app,/mounted\("community"\)&&<TabSlot/);
  assert.match(app,/pointerEvents=\{visible\?"auto":"none"\}/);
  assert.match(app,/no-hide-descendants/);
  assert.doesNotMatch(mobile("src/BottomNav.tsx"),/setTimeout|onLayout/);
  assert.match(mobile("src/BottomNav.tsx"),/onPressIn=.*spring/);
  const cover=mobile("src/BookCover.tsx");
  assert.match(cover,/aspectRatio:portraitRatio/);
  assert.doesNotMatch(cover,/onLayout|useState|onDimensions/);
  assert.match(mobile("src/CachedCover.tsx"),/resizeMode="contain"/);
  assert.doesNotMatch(app,/warmCover\(/);
});

test("Psiu uses native system text and its floating bar with Biblioteca colors",()=>{
  const app=JSON.parse(mobile("app.json"));
  assert.ok(!app.expo.plugins.some((it:any)=>Array.isArray(it)&&it[0]==="expo-font"));
  assert.doesNotMatch(mobile("src/Typography.tsx"),/fontFamily/);
  assert.match(mobile("src/BottomNav.tsx"),/minHeight: 68/);
  assert.match(mobile("src/theme.ts"),/#F4EFE6/);
  for(const path of ["App.tsx","src/AccountPane.tsx","src/community/CommunityPane.tsx","src/LibraryPane.tsx"]) {
    assert.doesNotMatch(mobile(path),/fontFamily\s*:\s*"serif"/);
    assert.match(mobile(path),/Typography/);
  }
});
