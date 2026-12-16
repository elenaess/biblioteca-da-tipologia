import { Client, GatewayIntentBits, ChannelType, PermissionFlagsBits as P, Routes } from 'discord.js';
import { createCatalog } from '../src/catalog.mjs';
import { planReading } from '../src/organizer.mjs';
import { bookType } from '../src/types.mjs';

const apply = process.argv.includes('--apply');
const { DISCORD_TOKEN, DISCORD_GUILD_ID, SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } = process.env;
if (!DISCORD_TOKEN || !DISCORD_GUILD_ID || !SUPABASE_URL || !SUPABASE_PUBLISHABLE_KEY) throw new Error('Preencha o .env do bot.');
const client = new Client({ intents: [GatewayIntentBits.Guilds] });
const sorted = xs => [...xs].sort((a,b) => a.rawPosition-b.rawPosition || (BigInt(a.id)<BigInt(b.id)?-1:BigInt(a.id)>BigInt(b.id)?1:0));
try {
  await client.login(DISCORD_TOKEN);
  const guild = await client.guilds.fetch(DISCORD_GUILD_ID);
  const [all, me] = await Promise.all([guild.channels.fetch(), guild.members.fetchMe()]);
  const cats = [...all.values()].filter(c => c?.type === ChannelType.GuildCategory && c.name.trim().toUpperCase() === 'SP4');
  if (cats.length !== 1) throw new Error('Esperava exatamente uma categoria SP4. Nada alterado.');
  const cat = cats[0];
  const actual = sorted([...all.values()].filter(c => c?.parentId === cat.id && c.type === ChannelType.GuildText));
  const marked = new Set(actual.map(c => /^biblioteca:([0-9a-f-]{36}):/i.exec(c.topic || '')?.[1]).filter(Boolean));
  const catalog = createCatalog(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY);
  const books = (await catalog.books()).filter(b => bookType(b) === '4' && marked.has(b.id));
  if (marked.size !== 1 || books.length !== 1) throw new Error('Livro SP4 não identificado de forma inequívoca. Nada alterado.');
  const book = books[0];
  const expected = planReading(book, await catalog.chapters(book, true)).find(g => g.name === 'SP4');
  if (!expected?.sections.length) throw new Error('SP4 não consta no índice. Nada alterado.');
  const ordered = expected.sections.map(s => {
    const hits = [...all.values()].filter(c => c?.type === ChannelType.GuildText && c.topic === 'biblioteca:'+book.id+':'+s.key);
    if (hits.length !== 1 || hits[0].parentId !== cat.id) throw new Error('Canal ausente, duplicado ou fora do SP4: '+s.name+'. Nada alterado.');
    return hits[0];
  });
  if (new Set(ordered.map(c=>c.id)).size !== ordered.length) throw new Error('Índice ambíguo.');
  const ids = new Set(ordered.map(c=>c.id));
  const slots = actual.filter(c=>ids.has(c.id));
  if (new Set(actual.map(c=>c.rawPosition)).size !== actual.length) throw new Error('Posições empatadas no SP4. Nada alterado; confira a ordem manualmente.');
  let i=0;
  const desired=actual.map(c=>ids.has(c.id)?ordered[i++]:c);
  const changes=ordered.flatMap((c,j)=>c.rawPosition===slots[j].rawPosition?[]:[{id:c.id,position:slots[j].rawPosition}]);
  console.log('Servidor: '+guild.name+' | SP4 | '+book.title);
  console.log('Ordem atual: '+actual.map(c=>'#'+c.name).join(' → '));
  console.log('Ordem proposta: '+desired.map(c=>'#'+c.name).join(' → '));
  console.log(changes.length+' canais a reposicionar. Canais extras ficam nos seus lugares.');
  if(!apply) console.log('PRÉVIA: nada alterado.');
  else if(!changes.length) console.log('SP4 já está em ordem.');
  else {
    if(!cat.permissionsFor(me)?.has(P.ManageChannels)||ordered.some(c=>!c.permissionsFor(me)?.has(P.ManageChannels))) throw new Error('Sem permissão de gerenciar canais.');
    await client.rest.patch(Routes.guildChannels(guild.id), {body:changes, reason:'Ordenar exclusivamente os capítulos de SP4'});
    const refreshed=await guild.channels.fetch();
    const after=sorted([...refreshed.values()].filter(c=>c?.parentId===cat.id&&c.type===ChannelType.GuildText));
    if(after.map(c=>c.id).join(',')!==desired.map(c=>c.id).join(',')) throw new Error('A API não retornou a ordem esperada. Confira os canais antes de repetir.');
    console.log('Ordem de SP4 verificada. Nenhum canal foi criado, excluído, renomeado ou republicado.');
  }
} finally { client.destroy(); }
