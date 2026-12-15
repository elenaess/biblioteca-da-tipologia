import {mkdir,readFile,writeFile,rename} from 'node:fs/promises';
import {join} from 'node:path';
import {randomUUID,createHash} from 'node:crypto';
import {setTimeout as sleep} from 'node:timers/promises';
import {MessageFlags} from 'discord.js';
export const sendOptions={allowedMentions:{parse:[],repliedUser:false},flags:MessageFlags.SuppressEmbeds};
export class Publisher {
  constructor(client,dir){this.client=client;this.dir=dir;this.jobs={};this.running=new Set();this.writes=Promise.resolve();}
  async load(){
    await mkdir(this.dir,{recursive:true});
    try{this.jobs=JSON.parse(await readFile(join(this.dir,'jobs.json'),'utf8'));}
    catch(e){if(e.code!=='ENOENT')throw e;}
    for(const job of Object.values(this.jobs))if(job.status==='running')job.status='paused';
    await this.save();
  }
  save(){
    const snapshot=JSON.stringify(this.jobs,null,2);
    const write=async()=>{const tmp=join(this.dir,'jobs.tmp');await writeFile(tmp,snapshot,{mode:0o600});await rename(tmp,join(this.dir,'jobs.json'));};
    const pending=this.writes.catch(()=>{}).then(write);this.writes=pending;return pending;
  }
  get(channel){return this.jobs[channel];}
  async create(channel,entry,chapter,messages){
    if(this.get(channel))throw new Error('Já existe uma publicação registrada neste canal. Use /retomar, /status ou /desfazer.');
    if(messages.length<1||messages.some(m=>!m.trim()||m.length>1950))throw new Error('Publicação inválida.');
    const job={id:randomUUID(),channel,book:entry.id,title:entry.title,revision:entry.revision,chapter,messages,ids:[],status:'paused',pending:null};
    this.jobs[channel]=job;await this.save();return job;
  }
  async channel(id){const c=await this.client.channels.fetch(id);if(!c?.isTextBased()||!c.isSendable())throw new Error('Canal de texto indisponível.');return c;}
  async start(id,notify=()=>{}){
    const job=this.get(id);if(!job)throw new Error('Não há publicação neste canal.');
    if(this.running.has(id))throw new Error('Já está enviando.');
    if(job.status==='complete'||job.status==='deleting')throw new Error('Publicação concluída ou em remoção.');
    if(job.pending&&Date.now()-job.pending.at>60000)throw new Error('Envio anterior incerto. Use /resolver antes de retomar.');
    this.running.add(id);job.status='running';
    try{
      await this.save();
      const channel=await this.channel(id);
      while(job.status==='running'&&job.ids.length<job.messages.length){
        const index=job.ids.length;
        const nonce=createHash('sha256').update(job.id+':'+index).digest('hex').slice(0,24);
        job.pending??={at:Date.now(),index};await this.save();
        const message=await channel.send({content:job.messages[index],nonce,enforceNonce:true,...sendOptions});
        job.ids.push(message.id);job.pending=null;await this.save();
        if(job.status==='running'&&job.ids.length<job.messages.length)await sleep(900);
      }
      if(job.ids.length===job.messages.length)job.status='complete';
      await this.save();
      await notify(job.status==='complete'?'Publicação concluída: '+job.ids.length+' mensagens.':'Publicação pausada.');
    }catch(e){job.status='paused';await this.save();throw e;}
    finally{this.running.delete(id);}
  }
  async pause(id){const job=this.get(id);if(!job||job.status!=='running')throw new Error('Nenhum envio em andamento.');job.status='paused';await this.save();}
  async resolve(id,answer,messageId){
    const job=this.get(id);if(!job?.pending||this.running.has(id))throw new Error('Não há envio incerto pausado.');
    if(answer==='enviada'){
      if(!messageId)throw new Error('Informe o ID da mensagem enviada.');
      const channel=await this.channel(id);const m=await channel.messages.fetch(messageId);
      if(m.author.id!==this.client.user.id||m.content!==job.messages[job.pending.index]||job.ids.includes(m.id))throw new Error('Mensagem não corresponde ao envio incerto.');
      job.ids.push(m.id);
    }
    job.pending=null;await this.save();
  }
  async undo(id){
    const job=this.get(id);if(!job)throw new Error('Nenhuma publicação registrada.');
    if(this.running.has(id))throw new Error('Pause o envio e aguarde a mensagem em trânsito.');
    if(job.pending)throw new Error('Resolva o envio incerto antes de remover.');
    this.running.add(id);job.status='deleting';
    try{
      await this.save();const channel=await this.channel(id);
      while(job.chargeIds?.length){
        try{await channel.messages.delete(job.chargeIds.at(-1));}catch(e){if(e.code!==10008)throw e;}
        job.chargeIds.pop();await this.save();
      }
      while(job.ids.length){
        const messageId=job.ids.at(-1);
        try{await channel.messages.delete(messageId);}catch(e){if(e.code!==10008)throw e;}
        job.ids.pop();await this.save();await sleep(300);
      }
      delete this.jobs[id];await this.save();
    }finally{this.running.delete(id);}
  }
}
