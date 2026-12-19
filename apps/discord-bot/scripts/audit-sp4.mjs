import { Client, GatewayIntentBits, ChannelType, PermissionFlagsBits as P, AuditLogEvent } from 'discord.js';
import { createCatalog } from '../src/catalog.mjs';
import { planReading } from '../src/organizer.mjs';
import { bookType } from '../src/types.mjs';

const { DISCORD_TOKEN, DISCORD_GUILD_ID, SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } = process.env;
if (!DISCORD_TOKEN || !DISCORD_GUILD_ID || !SUPABASE_URL || !SUPABASE_PUBLISHABLE_KEY) throw new Error('Preencha o .env do bot.');
const client = new Client({ intents: [GatewayIntentBits.Guilds] });
try {
  await client.login(DISCORD_TOKEN);
  const guild = await client.guilds.fetch(DISCORD_GUILD_ID);
  const [all, roles, me] = await Promise.all([guild.channels.fetch(), guild.roles.fetch(), guild.members.fetchMe()]);
  const catalog = createCatalog(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY);
  const cats = [...all.values()].filter(c => c?.type === ChannelType.GuildCategory && c.name.trim().toUpperCase() === 'SP4');
  const actual = [...all.values()].filter(c => c?.type === ChannelType.GuildText && cats.some(cat => cat.id === c.parentId));
  const books = (await catalog.books()).filter(b => bookType(b) === '4');
  const marked = new Set(actual.map(c => /^biblioteca:([0-9a-f-]{36}):/i.exec(c.topic || '')?.[1]).filter(Boolean));
  const candidates = marked.size ? books.filter(b => marked.has(b.id)) : books;
  if (candidates.length !== 1) throw new Error('Não foi possível identificar um único livro E4: ' + candidates.map(b => b.title).join(', '));
  const book = candidates[0];
  const plan = planReading(book, await catalog.chapters(book, true));
  const expected = plan.find(g => g.name === 'SP4');
  if (!expected) throw new Error('O índice atual não define SP4. Nenhuma alteração foi feita.');
  const roleMatches = [...roles.values()].filter(r => r.name === 'E4');
  const role = roleMatches.length === 1 ? roleMatches[0] : null;
  console.log('AUDITORIA SOMENTE LEITURA | ' + guild.name + ' | ' + book.title);
  console.log('SP4: ' + cats.length + ' categoria(s), ' + actual.length + ' canais de texto existentes, ' + expected.sections.length + ' previstos.');
  const used = new Set();
  let missing = 0, moved = 0, hidden = 0, uncertain = 0;
  for (const s of expected.sections) {
    const marker = 'biblioteca:' + book.id + ':' + s.key;
    const hits = [...all.values()].filter(c => c?.type === ChannelType.GuildText && c.topic === marker);
    const local = hits.filter(c => actual.some(a => a.id === c.id));
    if (local.length === 1 && hits.length === 1) {
      const c = local[0]; used.add(c.id);
      const visible = role ? c.permissionsFor(role)?.has(P.ViewChannel) : null;
      if (visible === false) hidden++;
      console.log((visible === false ? 'SEM ACESSO E4' : 'OK') + ' #' + c.name + (c.name !== s.name ? ' (previsto #' + s.name + ')' : '') + (visible === null ? ' [cargo E4 não verificado]' : ''));
    } else if (hits.length > 1) {
      uncertain++; hits.forEach(c => used.add(c.id));
      console.log('DUPLICADO #' + s.name + ': ' + hits.map(c => (all.get(c.parentId)?.name || 'sem categoria') + '/#' + c.name).join(', '));
    } else if (hits.length === 1) {
      moved++; console.log('FORA DO SP4 #' + s.name + ': ' + (all.get(hits[0].parentId)?.name || 'sem categoria') + '/#' + hits[0].name);
    } else {
      const sameName = actual.filter(c => c.name === s.name);
      if (sameName.length) { uncertain++; sameName.forEach(c => used.add(c.id)); console.log('NOME IGUAL, MARCADOR DIFERENTE #' + s.name); }
      else { missing++; console.log('AUSENTE NO ÍNDICE ATUAL #' + s.name); }
    }
  }
  for (const c of actual.filter(c => !used.has(c.id))) console.log('EXTRA OU NÃO IDENTIFICADO #' + c.name);
  console.log('Resumo: ' + missing + ' ausentes, ' + moved + ' deslocados, ' + hidden + ' sem acesso pelo cargo E4, ' + uncertain + ' incertos.');
  console.log('A visibilidade de membros individuais pode variar por outros cargos. A edição atual não é um backup histórico.');
  if (me.permissions.has(P.ViewAuditLog)) {
    try {
      const audit = await guild.fetchAuditLogs({ type: AuditLogEvent.ChannelDelete, limit: 100 });
      console.log('Últimas exclusões de canais no servidor (até 100; podem incluir outras categorias):');
      for (const e of audit.entries.values()) console.log(new Date(e.createdTimestamp).toISOString() + ' | ' + (e.target?.name || e.changes?.find(c => c.key === 'name')?.old || e.targetId) + ' | executor ' + (e.executor?.username || e.executorId));
    } catch (e) { console.log('Registro de auditoria indisponível: ' + e.message); }
  } else console.log('Sem permissão para consultar exclusões no registro de auditoria.');
  console.log('Nenhuma alteração realizada.');
} finally { client.destroy(); }
