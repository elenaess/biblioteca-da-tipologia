import {ActionRowBuilder,ButtonBuilder,ButtonStyle,ChannelType,MessageFlags,PermissionFlagsBits as P,StringSelectMenuBuilder} from 'discord.js';
import {join} from 'node:path';
import {readFile,writeFile,rename,mkdir} from 'node:fs/promises';
import {passions} from './types.mjs';

const ids=passions.slice(1).map((_,i)=>String(i+1));
const path=(p,g)=>join(p.dir,'filtro-'+g.id+'.json');
async function state(p,g){
  try{return JSON.parse(await readFile(path(p,g),'utf8'));}
  catch(e){if(e.code==='ENOENT')return null;throw e;}
}
async function save(p,g,data){
  await mkdir(p.dir,{recursive:true});
  const f=path(p,g);
  await writeFile(f+'.tmp',JSON.stringify(data),{mode:0o600});
  await rename(f+'.tmp',f);
}
export function target(parent,name){
  if(/^dramatis personae$/i.test(parent))return /^(?:sp|sx|so|e)[- ]?([1-9])$/i.exec(name)?.[1];
  return /^(?:sp|sx|so|e)([1-9])$/i.exec(parent)?.[1];
}
export function checkRole(role,n){
  if(!role||role.name!=='Biblioteca · E'+n||role.managed||!role.editable||role.permissions.bitfield!==0n)
    throw new Error('Cargo de leitura E'+n+' indisponível ou alterado. Confira a hierarquia e as permissões.');
}
export function panel(){
  return {
    content:'## Biblioteca · Eneagrama\nEscolha os tipos que quer ler. Cada seleção mostra o livro, os subtipos e os canais correspondentes de Dramatis Personae.\n\nVocê pode escolher vários tipos e voltar aqui para mudar sua seleção.',
    components:[new ActionRowBuilder().addComponents(new ButtonBuilder().setCustomId('leituras:abrir').setLabel('Escolher meus tipos').setStyle(ButtonStyle.Primary))],
    allowedMentions:{parse:[]}
  };
}
export function menu(selected){
  const select=new StringSelectMenuBuilder().setCustomId('leituras:salvar').setPlaceholder('Selecione seus tipos').setMinValues(0).setMaxValues(9)
    .addOptions(ids.map(n=>({label:'E'+n+' · '+passions[n],value:n,default:selected.includes(n)})));
  return [new ActionRowBuilder().addComponents(select),new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId('leituras:todos').setLabel('Mostrar todos').setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId('leituras:limpar').setLabel('Limpar seleção').setStyle(ButtonStyle.Secondary))];
}
const busy=new Set();
export async function choose(i,publisher){
  const open=i.customId==='leituras:abrir';
  if(open)await i.deferReply({flags:MessageFlags.Ephemeral});
  else await i.deferUpdate();
  const key=i.guildId+':'+i.user.id;
  if(busy.has(key))return i.followUp({content:'Aguarde a seleção anterior.',flags:MessageFlags.Ephemeral});
  busy.add(key);
  try{
    const g=i.guild,data=await state(publisher,g);
    if(!data?.active||i.message.author.id!==i.client.user.id)throw new Error('Filtro indisponível. Peça à administração que execute /filtro.');
    const roles=await g.roles.fetch();
    const member=await g.members.fetch({user:i.user.id,force:true});
    for(const n of ids)checkRole(roles.get(data.roles[n]),n);
    const current=ids.filter(n=>member.roles.cache.has(data.roles[n]));
    if(open)return await i.editReply({content:'Marque todos os tipos que deseja manter. Só você vê este menu.',components:menu(current)});
    const next=i.customId==='leituras:todos'?ids:i.customId==='leituras:limpar'?[]:i.values;
    if(!Array.isArray(next)||next.some(n=>!ids.includes(n)))throw new Error('Seleção inválida.');
    // Single-role endpoints preserve all unrelated roles, including concurrent changes.
    for(const n of current)if(!next.includes(n))await member.roles.remove(data.roles[n],'Filtro de leituras');
    for(const n of next)if(!current.includes(n))await member.roles.add(data.roles[n],'Filtro de leituras');
    await i.editReply({content:next.length?'Leituras selecionadas: '+next.map(n=>'E'+n).join(', '):'Seleção removida.',components:[]});
  }finally{busy.delete(key);}
}
export async function syncFilter(g,p,post=null){
  let data=await state(p,g);
  if(!post&&!data?.active)return;
  const all=await g.channels.fetch(),me=await g.members.fetchMe();
  if(!me.permissions.has([P.ManageRoles,P.ManageChannels]))throw new Error('O filtro requer Gerenciar cargos e Gerenciar canais.');
  const tagged=c=>c.type===ChannelType.GuildText&&/^biblioteca:[0-9a-f-]{36}:chapter-\d+:section-\d+$/i.test(c.topic||'');
  const channels=[...all.values()].filter(c=>tagged(c)&&target(all.get(c.parentId)?.name,c.name));
  if(post&&channels.some(c=>c.id===post.id))throw new Error('Use um canal comum para o painel, acessível antes de escolher os cargos.');
  if(!channels.length)throw new Error('Nenhum canal de leitura identificado. Execute /organizar primeiro.');
  const roles=await g.roles.fetch();
  data??={roles:{}};
  for(const n of ids){
    let r=roles.get(data.roles[n]);
    if(!r){
      if(!post)throw new Error('Cargo E'+n+' ausente. Execute /filtro novamente.');
      r=await g.roles.create({name:'Biblioteca · E'+n,permissions:[],reason:'Filtro de leitura E'+n});
      data.roles[n]=r.id;
      await save(p,g,data);
    }
    checkRole(r,n);
  }
  const warnings=[];
  for(const c of channels){
    const n=target(all.get(c.parentId)?.name,c.name);
    const cache=c.permissionOverwrites.cache;
    const allowed=id=>cache.get(id)?.allow.has(P.ViewChannel);
    const denied=id=>cache.get(id)?.deny.has(P.ViewChannel);
    if(!c.permissionsFor(me)?.has([P.ManageRoles,P.ViewChannel]))throw new Error('Sem permissão para aplicar filtro em #'+c.name);
    // Do not grant a self-selected role access to a previously restricted channel.
    if(!c.permissionsFor(g.roles.everyone)?.has(P.ViewChannel)&&!ids.some(x=>allowed(data.roles[x]))){
      warnings.push('#'+c.name+' privado, preservado');continue;
    }
    if(cache.some(o=>o.id!==g.id&&o.id!==me.id&&!Object.values(data.roles).includes(o.id)&&o.allow.has(P.ViewChannel)))
      warnings.push('#'+c.name+' tem outra permissão explícita de visualização');
    if(!allowed(me.id))await c.permissionOverwrites.edit(me,{ViewChannel:true});
    for(const x of ids)if(x!==n&&allowed(data.roles[x]))await c.permissionOverwrites.edit(data.roles[x],{ViewChannel:null});
    if(!allowed(data.roles[n]))await c.permissionOverwrites.edit(data.roles[n],{ViewChannel:true});
    if(!denied(g.id))await c.permissionOverwrites.edit(g.roles.everyone,{ViewChannel:false});
  }
  if(post){
    const previous=data.panels?.[post.id];
    let message;
    if(previous)try{message=await post.messages.fetch(previous);}catch(e){if(e.code!==10008)throw e;}
    if(message&&message.author.id===me.id)await message.edit(panel());
    else message=await post.send(panel());
    data.panels={...data.panels,[post.id]:message.id};
    data.active=true;
    await save(p,g,data);
  }
  return {count:channels.length,warnings};
}
