import {standardize,bookType,slot} from './types.mjs';
import {load} from 'cheerio';
import {ChannelType,PermissionFlagsBits} from 'discord.js';
import {formatReading} from './formatter.mjs';
import {cleanTitle} from './editorial.mjs';
import {recordCreated} from './cleanup.mjs';
import {isSyntax,syntaxLayout,genericCategory,dramatisLayout} from './layout.mjs';
const norm=s=>s.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase();
const slug=s=>norm(s).replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,'').slice(0,80)||'leitura';
function shortName(title){
  const t=norm(title);
  if(/^mensagem do editor\b/.test(t))return 'mensagem-do-editor';
  if(/^prologo\b/.test(t))return 'prólogo';
  const main=/^eneatipo\s+[1-9]\s*[-—–:]\s*(?:a\s+)?(.+)$/iu.exec(title);
  if(main)return main[1].trim().toLocaleLowerCase('pt-BR').replace(/^preguiça psicoespiritual$/u,'preguiça');
  if(/paixao na esfera/.test(t))return 'paixão';
  if(/necessidade neurotica/.test(t))return /:\s*([^:.]+)\.?$/.exec(title)?.[1]?.trim()||'necessidade-neurótica';
  if(/estrategia interpessoal/.test(t))return 'estratégia-interpessoal';
  if(/outros tracos/.test(t))return 'outros-traços';
  if(/emocional|esfera emocional/.test(t)&&/fantasia/.test(t))return 'emocionalidade-e-fantasia';
  if(/infancia/.test(t))return 'infância';
  if(/persona e (a )?sombra/.test(t))return 'persona-e-sombra';
  if(/^(?:[ivxlc]+|\d+)[. —-]*o? ?amor\b|^o amor$|amor e a esfera/.test(t))return 'amor';
  if(/personage[mn]s? historico/.test(t))return 'personagem-histórico';
  if(/cinematograf|literarios/.test(t))return 'literatura-e-cinema';
  if(/piadas?|charges|quadrinhos|vinheta/.test(t))return 'piadas-e-charges';
  if(/transformacao|recomendacoes terapeuticas/.test(t))return 'transformação';
  if(/autobiograf/.test(t))return 'autobiografia';
  if(/equivalencias/.test(t))return 'equivalências-acadêmicas';
  if(/introducao|contrastes/.test(t))return 'introdução';
  return title.replace(/^(?:\d+|[IVXLCDM]+)[.\s—-]+/u,'').trim();
}
const channelName=s=>s.toLocaleLowerCase('pt-BR').replace(/[^\p{L}\p{N}]+/gu,'-').replace(/^-|-$/g,'').slice(0,85)||'leitura';
// The three E2 autobiographies are siblings of the subtype books in the reader.
// Only numbered chapters open channels. Credits and internal headings stay inline.
function twoLayout(toc,add){
  const groups={conservacao:'SP2',sexual:'SX2',social:'SO2'};
  function chapterName(title){
    const t=norm(cleanTitle(title));
    if(/necessidade neurotica/.test(t)){
      const need=/\b(privilegio|seducao|ambicao)\b/.exec(t);
      if(need)return {privilegio:'privilégio',seducao:'sedução',ambicao:'ambição'}[need[1]];
    }
    if(/personagens? historicas?/.test(t))return 'personagem-histórico';
    return shortName(title);
  }
  for(const top of toc){
    const t=norm(cleanTitle(top.title)).trim();
    const match=/^(?:e|eneatipo)\s*2\s+(conservacao|sexual|social)(?:\s*[-—–:]\s*((?:uma )?autobiografia\b.*))?$/.exec(t);
    if(!match){add('E2',top,shortName(top.title));continue;}
    const group=groups[match[1]];
    if(match[2]){add(group,top,'autobiografia');continue;}
    add(group,top,'créditos');
    for(const child of top.children||[]){
      if(/^(?:\d+[.)]\s+|(?:uma )?autobiografia\b)/.test(norm(child.title.trim())))
        add(group,child,chapterName(child.title));
    }
  }
}
// E6 uses different wording from E7 and gives each autobiography its own H1.
function sixName(title){
  const t=norm(cleanTitle(title));
  if(/^eneatipo\s+6\b/.test(t))return 'medo';
  if(/como o medo atua no instinto/.test(t))return 'paixão';
  if(/emocoes e fantasia/.test(t))return 'emocionalidade-e-fantasia';
  if(/literatura academica/.test(t))return 'equivalências-acadêmicas';
  return shortName(title);
}
function sixLayout(toc,add){
  const groups={conservacao:'SP6',sexual:'SX6',social:'SO6'};
  for(const top of toc){
    const title=norm(cleanTitle(top.title));
    const sub=/^(?:e|eneatipo)\s*6\s+(conservacao|sexual|social)\s*$/.exec(title);
    const bio=/^(?:e|eneatipo)\s*6\s+(conservacao|sexual|social)\s*[-—–:]\s*(?:uma )?autobiografia\b/.exec(title);
    if(sub){
      const group=groups[sub[1]];
      add(group,top,'créditos');
      for(const child of top.children||[])add(group,child,sixName(child.title));
    }else if(bio)add(groups[bio[1]],top,'autobiografia');
    else add('E6',top,sixName(top.title));
  }
}
export function planReading(book,chapters,{images=false}={}){
  const toc=book.toc,type=bookType(book);
  if(!chapters.length)throw new Error('Este livro não tem capítulos.');
  if(chapters.some(c=>c.error))throw new Error('Há capítulos com erro.');
  // TXT or unstructured works use actual chapter boundaries, never invented topics.
  if(!Array.isArray(toc)||!toc.length||chapters.some(c=>!c.html?.trim()&&c.plain_text?.trim())){
    const groups=[];
    for(const [i,c] of chapters.entries()){
      if(!c.html?.trim()&&!c.plain_text?.trim())continue;
      const groupIndex=Math.floor(groups.reduce((n,g)=>n+g.sections.length,0)/50);
      if(!groups[groupIndex])groups[groupIndex]={name:genericCategory(book,groupIndex),sections:[]};
      const g=groups[groupIndex],title=cleanTitle(c.title||('Parte '+(i+1)));
      const base=channelName(title);let name=base,n=2;
      while(g.sections.some(s=>s.name===name))name=base+'-'+n++;
      g.sections.push({key:c.id+':section-0',title,name,group:g.name,messages:formatReading({title,authors:[]},[{...c,title:''}])});
    }
    if(!groups.length)throw new Error('Nenhum conteúdo disponível.');
    if(type){
      const general={name:'E'+type,sections:groups.flatMap(g=>g.sections).map(s=>({...s,group:'E'+type}))};
      return standardize([general],type);
    }
    return groups;
  }
  const isDP=/^dramatis personae\b/i.test(book.title);
  const general=type?'E'+type:isDP?'Dramatis Personae':genericCategory(book);
  const groups=new Map(),sections=[],starts=new Map();
  function add(group,node,name){
    if(!node.chapterId||!node.anchor)throw new Error('Seção sem referência no índice: '+node.title);
    if(!groups.has(group))groups.set(group,{name:group,sections:[]});
    const list=groups.get(group).sections;
    let base=channelName(name),label=base,n=2;
    while(list.some(s=>s.name===label))label=base+'-'+n++;
    const section={key:node.chapterId+':'+node.anchor,title:cleanTitle(node.title),name:label,group,html:[]};
    if(starts.has(section.key))throw new Error('Âncora duplicada no índice.');
    starts.set(section.key,section);list.push(section);sections.push(section);
  }
  if(isSyntax(book)){
    for(const row of syntaxLayout(toc))add(row.group,row.node,row.name);
  }else if(isDP){
    for(const row of dramatisLayout(toc)){
      add(row.group,row.nodes[0],row.name);
      const section=sections.at(-1);
      section.title=row.title;
      section.keepHeadings=row.nodes.length>1||row.index||row.name==='introdução'||row.name==='prefácio';
      section.generatedIndex=!!row.index;
      for(const node of row.nodes.slice(1)){
        if(!node.chapterId||!node.anchor)throw new Error('Seção sem referência no índice: '+node.title);
        const key=node.chapterId+':'+node.anchor;
        if(starts.has(key))throw new Error('Âncora duplicada no índice.');
        starts.set(key,section);
      }
    }
  }else if(type==='2'){
    twoLayout(toc,add);
  }else if(type==='6'){
    sixLayout(toc,add);
  }else for(const [index,top] of toc.entries()){
    const sub=type&&!/^(?:introducao|contrastes|diferencas)/.test(norm(top.title))&&/(?:\bE\s*|\bEneatipo\s*)[1-9]\s+(Conservação|Sexual|Social)\s*$/iu.exec(top.title);
    if(sub){
      const group=({conservacao:'SP',sexual:'SX',social:'SO'})[norm(sub[1])]+type;
      add(group,top,'créditos');
      for(const child of top.children||[])add(group,child,shortName(child.title));
    }else if(type)add(general,top,shortName(top.title));
    else add(genericCategory(book,Math.floor(index/50)),top,top.title);
  }
  // Some editions nest bibliographies, notes or translations in an appendix.
  if(type){
    function visit(node){
      for(const child of node.children||[]){
        const key=child.chapterId+':'+child.anchor;
        if(!starts.has(key)&&[4,5,6,7].includes(slot(child.title,type)))add(general,child,shortName(child.title));
        visit(child);
      }
    }
    for(const top of toc){
      if(starts.get(top.chapterId+':'+top.anchor)?.group===general)visit(top);
    }
  }
  // Traverse the actual DOM in chapter order. Only selected TOC anchors open
  // new channels; internal headings and continuation chunks stay in the same one.
  let active=sections[0];const seen=new Set();
  for(const chapter of chapters){
    if(chapter.error)throw new Error('Capítulo com erro: '+chapter.id);
    if(!chapter.html?.trim()&&chapter.plain_text?.trim())throw new Error('Capítulo sem HTML estruturado: '+chapter.id);
    const $=load(chapter.html||'',{},false);
    for(const node of $.root().contents().toArray()){
      const key=chapter.id+':'+(node.attribs?.id||'');
      if(starts.has(key)){active=starts.get(key);seen.add(key);}
      else if($(node).find('[id]').toArray().some(n=>starts.has(chapter.id+':'+n.attribs.id)))throw new Error('Âncora aninhada não suportada: '+chapter.id);
      active.html.push($.html(node));
    }
  }
  if(seen.size!==starts.size)throw new Error('O índice não corresponde ao HTML; nenhuma alteração foi feita.');
  for(const s of sections){
    const html=s.html.join('\n');
    const $=load(html,{},false);
    const body=$.root().contents().toArray().filter(n=>s.keepHeadings||!(n.name?.match(/^h[1-6]$/)&&n.attribs?.id===s.key.split(':').at(-1)));
    // One editorial title box per channel, followed by all text and subheadings.
    const index=s.generatedIndex?'<h2>Índice dos canais</h2><ul>'+sections.map(x=>'<li>#'+x.name+'</li>').join('')+'</ul><h2>Material complementar da obra</h2>':'';
    const rest=index+body.map(n=>$.html(n)).join('\n');
    if(images&&/^piadas-e-charges(?:-\d+)?$/.test(s.name)&&/^(SP|SX|SO|E)[1-9]$/.test(s.group)){
      s.images=$('img').toArray().map(img=>({src:img.attribs.src||'',alt:img.attribs.alt}));
    }
    s.messages=formatReading({title:s.title,authors:[]},[{title:'',html:rest,plain_text:''}]);
    delete s.html;
  }
  return type?standardize([...groups.values()],type):[...groups.values()];
}
const marker=(book,s)=>'biblioteca:'+book.id+':'+s.key;
export function describePlan(plan){
  return plan.map(g=>g.name+'\n'+g.sections.map(s=>'  # '+s.name+' — '+s.messages.length+' mensagens').join('\n')).join('\n\n');
}
// Only migrate channels identified by the original book and section marker.
// A custom channel name stays intact even when its category changes.
function sixChanges(book,plan,all,me){
  const changes=new Map();
  if(!plan.some(g=>g.name==='E6')||!plan.some(g=>['SP6','SX6','SO6'].includes(g.name)))return changes;
  for(const group of plan)for(const s of group.sections){
    const hits=all.filter(c=>c.type===ChannelType.GuildText&&c.topic===marker(book,s));
    if(hits.size>1)throw new Error('Canal duplicado: '+s.name);
    const channel=hits.first();
    if(!channel)continue;
    const source=all.get(channel.parentId)?.name;
    const move=source!==group.name;
    const bio=s.name==='autobiografia'&&source==='E6';
    const intro=s.name==='introdução'&&source==='SO6';
    if(move&&!bio&&!intro)throw new Error('Confira a categoria de #'+channel.name+' antes de reorganizar o E6.');
    const oldName=channelName(shortName(s.title));
    const generated=channel.name===oldName||
      (bio&&/^autobiografia-[23]$/.test(channel.name))||
      (intro&&channel.name==='créditos')||
      (group.name==='SO6'&&s.name==='créditos'&&channel.name==='créditos-2');
    const rename=(generated||group.name==='E6')&&channel.name!==s.name;
    if(!move&&!rename)continue;
    if(!channel.permissionsFor(me)?.has(PermissionFlagsBits.ManageChannels))
      throw new Error('Sem permissão para ajustar #'+channel.name);
    changes.set(channel.id,{channel,move,rename,name:rename?s.name:channel.name});
  }
  return changes;
}
export async function organizeGuild({guild,book,plan,publisher,publish,onReady}){
  const me=await guild.members.fetchMe();
  if(!me.permissions.has(PermissionFlagsBits.ManageChannels))throw new Error('Dê ao bot a permissão Gerenciar canais.');
  const all=await guild.channels.fetch();
  if(/^dramatis personae\b/i.test(book.title)&&all.some(c=>c.type===ChannelType.GuildText&&c.topic?.startsWith('biblioteca:'+book.id+':')&&c.parent?.name!=='Dramatis Personae'))throw new Error('Há canais de Dramatis em outra categoria. Preserve/exporte as edições e remova a estrutura antiga antes de organizar novamente. Nada foi alterado.');
  const changes=sixChanges(book,plan,all,me);
  for(const g of plan)if(/^E[1-9]$/.test(g.name))for(const s of g.sections){
    const old=all.find(c=>c.type===ChannelType.GuildText&&c.topic===marker(book,s));
    if(old&&old.name!==s.name&&!changes.has(old.id))
      throw new Error('Use /reorganizar antes de publicar. Canal anterior: #'+old.name);
  }
  const created=[];let needed=0;
  // Existing categories are reused only if a channel with our book marker is
  // inside them. An unrelated category with the same name is never adopted.
  for(const g of plan){
    const candidates=all.filter(c=>c.type===ChannelType.GuildCategory&&c.name===g.name);
    const owned=candidates.filter(c=>all.some(x=>x.parentId===c.id&&x.type===ChannelType.GuildText&&x.topic?.startsWith('biblioteca:'+book.id+':')));
    if(owned.size>1||(!owned.size&&candidates.size))throw new Error('Categoria já existe sem identificação inequívoca: '+g.name+'. Renomeie-a ou escolha outro servidor.');
    g.category=owned.first()||null;
    const existing=g.category?all.filter(c=>c.parentId===g.category.id):new Map();
    const staying=[...existing.values()].filter(c=>!changes.get(c.id)?.move);
    let incoming=0;
    if(g.category&&!g.category.permissionsFor(me)?.has([PermissionFlagsBits.ManageChannels,PermissionFlagsBits.ViewChannel,PermissionFlagsBits.SendMessages,PermissionFlagsBits.ReadMessageHistory]))throw new Error('Permissões insuficientes em '+g.name);
    for(const s of g.sections){
      const hits=[...existing.values()].filter(c=>c.type===ChannelType.GuildText&&c.topic===marker(book,s));
      if(hits.length>1)throw new Error('Canal duplicado: '+s.name);
      s.channel=hits[0]||null;
      const change=[...changes.values()].find(x=>x.channel.topic===marker(book,s));
      if(change?.move){s.channel=change.channel;incoming++;}
      const target=change?.name||s.name;
      if((!s.channel||change)&&staying.some(c=>c.id!==s.channel?.id&&c.name===target))throw new Error('Canal existente não será sobrescrito: '+s.name);
      if(s.channel&&!s.channel.permissionsFor(me)?.has([PermissionFlagsBits.ViewChannel,PermissionFlagsBits.SendMessages,PermissionFlagsBits.ReadMessageHistory]))throw new Error('Permissões insuficientes em '+s.name);
      if(s.channel&&publish&&!s.reserved){
        const job=publisher.get(s.channel.id);
        if(job&&(job.book!==book.id||job.chapter!==s.key||job.revision!==book.revision||job.status==='deleting'))throw new Error('Publicação existente diferente em #'+s.name+'. Resolva antes de continuar.');
        if(!job&&(await s.channel.messages.fetch({limit:1})).size)throw new Error('Canal contém mensagens sem registro: #'+s.name);
      }
    }
    const newCount=g.sections.filter(s=>!s.channel).length;
    if(staying.length+incoming+newCount>50)throw new Error('Categoria excederia 50 canais: '+g.name);
    needed+=newCount+(g.category?0:1);
  }
  if(all.size+needed>500)throw new Error('O servidor excederia o limite de 500 canais.');
  for(const g of plan){
    const category=g.category||await guild.channels.create({name:g.name,type:ChannelType.GuildCategory,reason:'Biblioteca da Tipologia'});
    if(!g.category)await recordCreated(publisher,category,book.id);
    const ordered=[];
    for(const s of g.sections){
      const channel=s.channel||await guild.channels.create({name:s.name,type:ChannelType.GuildText,parent:category.id,topic:marker(book,s),reason:'Biblioteca da Tipologia'});
      const change=changes.get(channel.id);
      if(change)await channel.edit({
        ...(change.move?{parent:category.id,lockPermissions:false}:{}),
        ...(change.rename?{name:s.name}:{}),
        reason:'Biblioteca da Tipologia — padronização do E6'
      });
      if(!s.channel)await recordCreated(publisher,channel,book.id);
      created.push({section:s,channel});
      ordered.push(channel);
    }
    if(/^E[1-9]$/.test(g.name)&&ordered.some((c,i)=>i&&c.rawPosition<ordered[i-1].rawPosition)){
      await guild.channels.setPositions(ordered.map((c,position)=>({channel:c.id,position})));
    }
  }
  await onReady(created.length);
  if(!publish)return {channels:created.length,published:0};
  let published=0;
  for(const {section:s,channel} of created){
    if(s.reserved)continue;
    let job=publisher.get(channel.id);
    if(!job)job=await publisher.create(channel.id,book,s.key,s.messages);
    if(job.status!=='complete')await publisher.start(channel.id);
    if(job.status!=='complete')throw new Error('Publicação pausada em #'+s.name+'. Execute /organizar novamente para continuar.');
    published++;
  }
  return {channels:created.length,published};
}
