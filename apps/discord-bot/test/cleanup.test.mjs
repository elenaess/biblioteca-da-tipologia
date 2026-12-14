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
