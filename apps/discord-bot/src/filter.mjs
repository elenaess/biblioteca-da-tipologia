import {ActionRowBuilder,AuditLogEvent,ButtonBuilder,ButtonStyle,ChannelType,MessageFlags,PermissionFlagsBits as P,StringSelectMenuBuilder} from 'discord.js';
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
  if(!role||!['Biblioteca · E'+n,'E'+n].includes(role.name)||role.managed||!role.editable||role.permissions.bitfield!==0n)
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
    if(data?.external)return await i.editReply({content:'Use o novo painel de cargos do servidor.',components:[]});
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
  if(data?.external&&post)throw new Error('Os cargos são gerenciados por um bot externo. Use /recriar-cargos para configurar novamente.');
  if(data?.migration)throw new Error('Conclua /recriar-cargos antes de sincronizar.');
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

// Replace only verified reading roles; never remove channels or unrelated roles.
const migrationLocks=new Set();
export async function recreateRoles(g,p,confirm=false){
  if(migrationLocks.has(g.id))throw new Error('Migração de cargos em andamento.');
  migrationLocks.add(g.id);
  try{
    let data=await state(p,g);
    const me=await g.members.fetchMe(),roles=await g.roles.fetch(),all=await g.channels.fetch();
    if(!me.permissions.has([P.ManageRoles,P.ManageChannels]))throw new Error('O bot precisa de Gerenciar cargos e canais.');
    let migration=data?.migration;
    if(data?.external&&!migration)return {done:true,count:0,roles:ids.map(n=>'E'+n),warnings:['Os cargos externos já foram configurados.']};
    if(!migration){
      const old=[...roles.values()].filter(r=>ids.some(n=>r.name==='Biblioteca · E'+n));
      const saved=new Set(Object.values(data?.roles||{}));
      const unknown=old.filter(r=>!saved.has(r.id));
      if(unknown.length){
        if(!me.permissions.has(P.ViewAuditLog))throw new Error('Permita Ver registro de auditoria para identificar os cargos criados pelo bot.');
        const audit=await g.fetchAuditLogs({type:AuditLogEvent.RoleCreate,limit:100});
        const owned=new Set([...audit.entries.values()].filter(e=>e.executorId===me.id).map(e=>e.targetId));
        if(unknown.some(r=>!owned.has(r.id)))throw new Error('Há cargos antigos sem autoria comprovada: '+unknown.filter(r=>!owned.has(r.id)).map(r=>r.name+' ('+r.id+')').join(', '));
      }
      if(old.some(r=>!r.editable||r.managed||r.permissions.bitfield!==0n))throw new Error('Há cargos antigos alterados ou acima do bot. Revise a hierarquia e permissões.');
      if([...roles.values()].some(r=>ids.some(n=>r.name==='E'+n)))throw new Error('Já existem cargos E1–E9. Renomeie os cargos preexistentes antes de migrar; eles não serão apagados.');
      migration={old:Object.fromEntries(old.map(r=>[r.id,r.name.slice(-1)])),fresh:{}};
    }
    const oldIds=Object.keys(migration.old);
    const tagged=c=>c.type===ChannelType.GuildText&&/^biblioteca:[0-9a-f-]{36}:chapter-\d+:section-\d+$/i.test(c.topic||'');
    const channels=[...all.values()].filter(c=>tagged(c)&&target(all.get(c.parentId)?.name,c.name));
    if(!channels.length)throw new Error('Nenhum canal de leitura identificado.');
    const channelIds=new Set(channels.map(c=>c.id));
    for(const c of all.values()){
      if(!c?.permissionOverwrites)continue;
      for(const id of oldIds){
        const o=c.permissionOverwrites.cache.get(id);
        if(!o)continue;
        if(!channelIds.has(c.id)||((o.allow.bitfield|o.deny.bitfield)&~P.ViewChannel)!==0n||o.deny.has(P.ViewChannel))
          throw new Error('Permissão antiga fora do padrão em '+c.name+'. Revise antes de apagar os cargos.');
      }
    }
    const warnings=[],eligible=[];
    for(const c of channels){
      const n=target(all.get(c.parentId)?.name,c.name);
      const cache=c.permissionOverwrites.cache;
      const has=id=>cache.get(id)?.allow.has(P.ViewChannel);
      const legacy=oldIds.some(id=>migration.old[id]===n&&has(id));
      const fresh=migration.fresh[n]&&has(migration.fresh[n]);
      if(!legacy&&!fresh&&!c.permissionsFor(g.roles.everyone)?.has(P.ViewChannel)){
        warnings.push('#'+c.name+' privado sem vínculo de leitura: preservado');continue;
      }
      if(!c.permissionsFor(me)?.has([P.ManageRoles,P.ViewChannel]))throw new Error('Sem permissão em #'+c.name);
      eligible.push({c,n});
    }
    if(!eligible.length)throw new Error('Nenhum canal pode ser migrado com segurança.');
    if(!confirm)return {done:false,count:eligible.length,roles:ids.map(n=>'E'+n),old:oldIds.map(id=>roles.get(id)?.name||id),warnings};
    data={...data,active:false,migration};
    await save(p,g,data);
    for(const n of ids){
      let role=roles.get(migration.fresh[n]);
      if(!role){
        if([...roles.values()].some(r=>r.name==='E'+n))throw new Error('Cargo E'+n+' já existe e não está registrado na migração.');
        role=await g.roles.create({name:'E'+n,permissions:[],reason:'Migração de cargos de leitura para bot externo'});
        migration.fresh[n]=role.id;await save(p,g,data);
      }
      checkRole(role,n);
    }
    for(const {c,n} of eligible){
      if(!c.permissionOverwrites.cache.get(me.id)?.allow.has(P.ViewChannel))await c.permissionOverwrites.edit(me,{ViewChannel:true});
      if(!c.permissionOverwrites.cache.get(migration.fresh[n])?.allow.has(P.ViewChannel))await c.permissionOverwrites.edit(migration.fresh[n],{ViewChannel:true});
      if(!c.permissionOverwrites.cache.get(g.id)?.deny.has(P.ViewChannel))await c.permissionOverwrites.edit(g.roles.everyone,{ViewChannel:false});
    }
    // New access is in place before any old role is deleted.
    for(const id of oldIds){
      const role=roles.get(id);
      if(role){
        if(role.name!=='Biblioteca · E'+migration.old[id]||role.managed||!role.editable||role.permissions.bitfield!==0n)throw new Error('Cargo antigo alterado durante a migração.');
        await role.delete('Substituição por cargos de leitura externos');
      }
    }
    await save(p,g,{roles:migration.fresh,active:true,external:true});
    return {done:true,count:eligible.length,roles:ids.map(n=>'E'+n),warnings};
  }finally{migrationLocks.delete(g.id);}
}
