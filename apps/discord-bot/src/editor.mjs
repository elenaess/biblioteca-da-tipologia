import {createHash} from 'node:crypto';
import {ActionRowBuilder,ModalBuilder,TextInputBuilder,TextInputStyle,MessageFlags} from 'discord.js';
export const EDIT_COMMAND='Editar texto da Biblioteca';
export const EDIT_LIMIT=1950;
export const fingerprint=s=>createHash('sha256').update(s).digest('hex').slice(0,24);
export function parseMessageId(value,guildId,channelId){
  const raw=value.trim();
  if(/^\d{17,20}$/.test(raw))return raw;
  const m=/^https:\/\/(?:(?:ptb|canary)\.)?discord(?:app)?\.com\/channels\/(\d{17,20})\/(\d{17,20})\/(\d{17,20})\/?$/.exec(raw);
  if(!m||m[1]!==guildId||m[2]!==channelId)throw new Error('Use o ID ou link de uma mensagem deste mesmo canal.');
  return m[3];
}
export function checkEditable(publisher,channelId,message,botId){
  if(message.channelId!==channelId||message.author?.id!==botId||message.webhookId||!message.content?.trim())throw new Error('Escolha uma mensagem de texto publicada pelo próprio bot neste canal.');
  const job=publisher.get(channelId);
  const index=job?.ids.indexOf(message.id)??-1;
  if(index<0)throw new Error('Esta mensagem não está no registro local da Biblioteca. Preserve o diretório data do bot.');
  if(publisher.running.has(channelId)||job.status!=='complete'||job.pending)throw new Error('Aguarde a conclusão da publicação antes de editar.');
  return {job,index};
}
export function editModal(message){
  if(message.content.length>EDIT_LIMIT)throw new Error('Mensagem acima do limite de edição.');
  const input=new TextInputBuilder().setCustomId('texto').setLabel('Texto e formatação Markdown').setStyle(TextInputStyle.Paragraph).setRequired(true).setMaxLength(EDIT_LIMIT).setValue(message.content);
  return new ModalBuilder().setCustomId('biblioteca-editar:'+message.id+':'+fingerprint(message.content)).setTitle('Editar leitura').addComponents(new ActionRowBuilder().addComponents(input));
}
export async function applyEdit({publisher,channelId,messageId,expected,text,botId,editorId}){
  if(!text.trim()||text.length>EDIT_LIMIT)throw new Error('O texto deve ter entre 1 e 1.950 caracteres.');
  const channel=await publisher.channel(channelId);
  const message=await channel.messages.fetch({message:messageId,force:true});
  const {job,index}=checkEditable(publisher,channelId,message,botId);
  if(fingerprint(message.content)!==expected)throw new Error('Esta mensagem mudou desde que você abriu o editor. Abra novamente.');
  if(message.content===text)return false;
  const original=message.content;
  publisher.running.add(channelId);
  try{
    await message.edit({content:text,allowedMentions:{parse:[],repliedUser:false},flags:MessageFlags.SuppressEmbeds});
    // Preserve the original messages and IDs as the baseline for a later report.
    job.manualEdits??={};
    job.manualEdits[messageId]={index,original:job.manualEdits[messageId]?.original??original,content:text,editedAt:new Date().toISOString(),editorId};
    try{await publisher.save();}catch{throw new Error('A mensagem foi editada no Discord, mas não foi possível salvar o histórico local. Confira o armazenamento do bot.');}
    return true;
  }finally{publisher.running.delete(channelId);}
}
