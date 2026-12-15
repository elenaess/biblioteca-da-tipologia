import test from 'node:test';
import assert from 'node:assert/strict';
import {ChannelType} from 'discord.js';
import {planCleanup,digestPlan} from '../src/cleanup.mjs';
const guildId='guild',bookId='2426e3b6-a5cc-4e90-b062-94f70468ef32';
const cat=(id,name)=>({id,name,type:ChannelType.GuildCategory,guildId});
const text=(id,name,parentId,topic='')=>({id,name,type:ChannelType.GuildText,guildId,parentId,topic});
const marker='biblioteca:'+bookId+':chapter-0001:section-1';
const books=[{id:bookId,title:'Eneatipo 1 - Ira'}];
function plan(items,entries={},jobs={}){
 return planCleanup({all:new Map(items.map(x=>[x.id,x])),entries,jobs,guildId,books});
}
test('old marked channel and inferred category, unrelated channel preserved',()=>{
 const p=plan([cat('cat','E1'),text('a','ira','cat',marker),text('general','geral',null)]);
 assert.deepEqual(p.channels.map(c=>c.id),['a']);assert.deepEqual(p.categories.map(c=>c.id),['cat']);
});
test('preserve categories with unrelated channels and manually published channels',()=>{
 const p=plan([cat('cat','E1'),text('a','ira','cat',marker),text('b','conversa','cat'),text('c','geral',null)],{}, {c:{book:bookId,chapter:'chapter-0001:section-1'}});
 assert.deepEqual(p.channels.map(c=>c.id),['a']);assert.equal(p.categories.length,0);assert.equal(p.protectedCategories.length,1);
});
test('registry tracks renamed and empty categories, only this guild',()=>{
 const entries={cat:{guildId,type:ChannelType.GuildCategory},a:{guildId,type:ChannelType.GuildText,bookId},foreign:{guildId:'other',type:ChannelType.GuildText,bookId}};
 const p=plan([cat('cat','renamed'),text('a','renamed','cat'),text('foreign','foreign',null)],entries);
 assert.equal(p.channels.length,1);assert.equal(p.categories.length,1);
 assert.notEqual(digestPlan(p),digestPlan({...p,categories:[]}));
});

test('selected E7 leaves E1, shared categories and unmarked manual channels intact',()=>{
 const e7='84ef9633-8aec-40b5-8c7f-bf23d7765bf6';
 const tag7='biblioteca:'+e7+':chapter-0001:section-1';
 const items=[cat('e1','E1'),cat('e7','E7'),cat('shared','SP7'),cat('empty1','SX1'),cat('empty7','SX7'),text('a','ira','e1',marker),text('b','gula','e7',tag7),text('c','paixão','shared',tag7),text('d','geral','shared'),text('manual','manual',null),text('wrong','outro',null,marker)];
 const entries={empty1:{guildId,type:ChannelType.GuildCategory,bookId},empty7:{guildId,type:ChannelType.GuildCategory,bookId:e7},wrong:{guildId,type:ChannelType.GuildText,bookId:e7}};
 const p=planCleanup({all:new Map(items.map(x=>[x.id,x])),entries,jobs:{manual:{book:e7}},guildId,books:[...books,{id:e7,title:'Eneatipo 7 - Gula'}],bookId:e7});
 assert.deepEqual(p.channels.map(c=>c.id),['b','c']);
 assert.deepEqual(p.categories.map(c=>c.id),['e7','empty7']);
 assert.deepEqual(p.protectedCategories.map(c=>c.id),['shared']);
 assert.ok(p.categories.every(c=>c.bookId===e7));
});
test('unknown empty category ownership is not guessed during scoped cleanup',()=>{
 const items=[cat('unknown','E1')];
 const p=planCleanup({all:new Map(items.map(x=>[x.id,x])),entries:{unknown:{guildId,type:ChannelType.GuildCategory}},jobs:{},guildId,books,bookId});
 assert.equal(p.categories.length,0);
});
