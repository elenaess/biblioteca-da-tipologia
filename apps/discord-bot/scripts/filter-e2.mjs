import { Client, GatewayIntentBits, ChannelType, PermissionFlagsBits as P } from 'discord.js';
import { checkRole } from '../src/filter.mjs';

const apply = process.argv.includes('--apply');
const { DISCORD_TOKEN, DISCORD_GUILD_ID } = process.env;
if (!DISCORD_TOKEN || !DISCORD_GUILD_ID) throw new Error('Preencha DISCORD_TOKEN e DISCORD_GUILD_ID no .env.');

const client = new Client({ intents: [GatewayIntentBits.Guilds] });
try {
  await client.login(DISCORD_TOKEN);
  const guild = await client.guilds.fetch(DISCORD_GUILD_ID);
  const [all, roles, me] = await Promise.all([guild.channels.fetch(), guild.roles.fetch(), guild.members.fetchMe()]);
  const names = ['E2', 'SP2', 'SO2', 'SX2'];
  const categories = names.map(name => {
    const found = [...all.values()].filter(c => c?.type === ChannelType.GuildCategory && c.name.trim().toUpperCase() === name);
    if (found.length !== 1) throw new Error('Esperava exatamente uma categoria chamada ' + name + '; encontrei ' + found.length + '. Nada alterado.');
    return found[0];
  });
  const categoryIds = new Set(categories.map(c => c.id));
  const matches = [...roles.values()].filter(r => r.name === 'E2');
  if (matches.length !== 1) throw new Error('Esperava exatamente um cargo E2. Nada alterado.');
  const role = matches[0];
  checkRole(role, '2');
  if (!me.permissions.has([P.ManageRoles, P.ManageChannels])) throw new Error('O bot precisa de Gerenciar cargos e canais.');

  const channels = [...all.values()].filter(c => categoryIds.has(c?.parentId) && c.type === ChannelType.GuildText);
  if (!channels.length) throw new Error('Nenhum canal de texto nas categorias do E2.');
  const plan = [];
  const skipped = [];
  for (const c of channels) {
    const cache = c.permissionOverwrites.cache;
    const allow = id => cache.get(id)?.allow.has(P.ViewChannel);
    const deny = id => cache.get(id)?.deny.has(P.ViewChannel);
    if (!c.permissionsFor(guild.roles.everyone)?.has(P.ViewChannel) && !allow(role.id)) {
      skipped.push(all.get(c.parentId).name + '/#' + c.name + ': privado sem vínculo E2; preservado');
      continue;
    }
    if (!c.permissionsFor(me)?.has([P.ViewChannel, P.ManageRoles])) throw new Error('Sem permissão em #' + c.name + '. Nada alterado.');
    const extra = [...cache.values()].filter(o => ![guild.id, role.id, me.id].includes(o.id) && o.allow.has(P.ViewChannel));
    if (extra.length) console.log('AVISO #' + c.name + ': outras permissões de visualização serão preservadas.');
    const changes = [];
    if (!allow(me.id)) changes.push([me, true]);
    if (!allow(role.id)) changes.push([role, true]);
    if (!deny(guild.id)) changes.push([guild.roles.everyone, false]);
    plan.push({ c, changes });
  }

  console.log('Servidor: ' + guild.name + ' | Categorias: ' + categories.map(c => c.name).join(', '));
  for (const {c, changes} of plan) console.log(all.get(c.parentId).name + '/#' + c.name + ': ' + (changes.length ? changes.length + ' ajustes de visualização' : 'já configurado'));
  for (const line of skipped) console.log('IGNORADO: ' + line);
  console.log('Total: ' + channels.length + ' canais; ' + plan.filter(x => x.changes.length).length + ' para ajustar; ' + skipped.length + ' preservados.');
  if (!apply) {
    console.log('PRÉVIA: nada alterado. Execute novamente com --apply para aplicar.');
  } else {
    for (const {c, changes} of plan) {
      for (const [target, view] of changes) {
        await c.permissionOverwrites.edit(target, { ViewChannel: view }, { reason: 'Filtro pontual E2' });
      }
      if (changes.length) console.log('OK #' + c.name);
    }
    console.log('Concluído. Nenhuma categoria, cargo ou canal fora de E2, SP2, SO2 e SX2 foi editado.');
  }
} finally {
  client.destroy();
}
