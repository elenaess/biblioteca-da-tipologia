import {load} from 'cheerio';
import {isAuthorName} from './quotes.mjs';
import {normalizeEditorial,cleanTitle} from './editorial.mjs';
export const LIMIT = 1950;
const tick = String.fromCharCode(96);
const escape = s => s.replace(/[\\*_~|`\[\]<>]/g, '\\$&');
const safeUrl = value => {
  try { const u = new URL(value); return ['http:','https:'].includes(u.protocol) ? u.href.replace(/[()]/g, c => c === '(' ? '%28' : '%29') : ''; } catch { return ''; }
};
const blockTags = new Set(['p','div','section','article','main','header','footer','blockquote','ul','ol','li','table','thead','tbody','tr','td','th','pre','hr','h1','h2','h3','h4','h5','h6','figure','figcaption']);
const skipped = new Set(['script','style','template','noscript']);
function inline(nodes, marks = []) {
  const out = [];
  for (const n of nodes || []) {
    if (n.type === 'text') { out.push({text:n.data.replace(/\s+/gu,' '),marks}); continue; }
    if (!n.name || skipped.has(n.name)) continue;
    if (n.name === 'br') { out.push({text:'\n',marks:[]}); continue; }
    if (n.name === 'img') { if (n.attribs.alt) out.push({text:'[Imagem: '+n.attribs.alt+']',marks}); continue; }
    let extra = {b:'**',strong:'**',i:'*',em:'*',u:'__',s:'~~',del:'~~',strike:'~~',code:tick}[n.name];
    const next = extra && !marks.includes(extra) ? [...marks,extra] : marks;
    out.push(...inline(n.children,next));
    if (n.name === 'a') {
      const url = safeUrl(n.attribs.href);
      if (url) out.push({text:' ('+url+')',marks:[]});
    }
  }
  return out;
}
function wrap(text, marks) {
  const match = /^(\s*)([\s\S]*?)(\s*)$/u.exec(text);
  if (!match[2]) return text;
  const styles = marks.filter(m => m !== tick);
  let body = escape(match[2]);
  if (marks.includes(tick)) body = tick + match[2].replaceAll(tick,'ˋ') + tick;
  for (const m of [...styles].reverse()) body = m + body + m;
  return match[1] + body + match[3];
}
function blocksFrom(html, plain) {
  if (!html?.trim()) return (plain || '').split(/\n\s*\n/u).filter(s=>s.trim()).map(text=>({runs:[{text,marks:[]}],prefix:''}));
  const $ = load(html, {}, false);
  const blocks = [];
  function emit(runs,prefix='',heading=false) {
    if (runs.some(r=>r.text.trim())) blocks.push({runs,prefix,heading});
  }
  function walk(nodes, prefix='') {
    let buffer = [];
    const flush=()=>{emit(inline(buffer),prefix);buffer=[];};
    for (const n of nodes || []) {
      if (n.name && skipped.has(n.name)) continue;
      if (!blockTags.has(n.name)) {buffer.push(n);continue;}
      flush();
      const tag=n.name;
      if (/^h[1-6]$/.test(tag)) emit(inline(n.children,tag==='h1'||tag==='h2'?[]:['**']),prefix+(tag==='h1'?'# ':tag==='h2'?'## ':''),true);
      else if (tag==='blockquote') walk(n.children,prefix+'> ');
      else if (tag==='ul'||tag==='ol') {
        let number=Number(n.attribs.start)||1;
        for (const li of n.children.filter(c=>c.name==='li')) {
          const nested=li.children.filter(c=>['ul','ol'].includes(c.name));
          const rest=li.children.filter(c=>!nested.includes(c));
          emit(inline(rest),prefix+(tag==='ol'?(number++)+'. ':'- '));
          for (const child of nested) walk([child],prefix+'  ');
        }
      } else if (tag==='tr') {
        const cells=n.children.filter(c=>['td','th'].includes(c.name));
        const runs=[];
        for(const cell of cells){if(runs.length)runs.push({text:'  |  ',marks:[]});runs.push(...inline(cell.children,cell.name==='th'?['**']:[]));}
        emit(runs,prefix);
      } else if (tag==='hr') {emit([{text:'—',marks:[]}],prefix);}
      else if (tag==='pre') {emit(inline(n.children),prefix);}
      else walk(n.children,prefix);
    }
    flush();
  }
  walk($.root().contents().toArray());
  return blocks;
}
function render(runs,prefix) {
  const body=runs.map(r=>wrap(r.text,r.marks)).join('').trim();
  return normalizeEditorial(body.split('\n').map(line=>prefix+line).join('\n')).text;
}
function splitBlock(block, limit) {
  if(block.attribution){
    const suffix=' '+block.attribution.map(r=>r.rendered?r.text:wrap(r.text,r.marks)).join('').trim();
    const body={...block,attribution:null};
    const parts=splitBlock(body,limit-suffix.length);
    if(parts.length)parts[parts.length-1]+=suffix;
    return parts;
  }
  if (render(block.runs,block.prefix).length<=limit) return [render(block.runs,block.prefix)];
  const pieces=[]; let current=[];
  // The same style stays open within a message and is closed at each boundary.
  function append(token,marks) {
    const next=current.map(r=>({...r}));
    const last=next.at(-1);
    if(last && last.marks.join('\0')===marks.join('\0')) last.text+=token;
    else next.push({text:token,marks});
    if(render(next,block.prefix).length<=limit){current=next;return true;}
    return false;
  }
  function flush(){const p=render(current,block.prefix);if(p.trim()!==block.prefix.trim()&&p.trim())pieces.push(p);current=[];}
  for (const run of block.runs) {
    for (const token of run.text.match(/\s+|[^\s]+/gu)||[]) {
      if(append(token,run.marks))continue;
      flush();
      if(append(token,run.marks))continue;
      for(const ch of token){if(!append(ch,run.marks)){flush();if(!append(ch,run.marks))throw new Error('Prefixo de formatação excede o limite.');}}
    }
  }
  flush();return pieces;
}
function titleBox(title) {
  return tick.repeat(3)+'\n'+cleanTitle(title).replaceAll(tick,'ˋ').replace(/\s+/g,' ').trim().toLocaleUpperCase('pt-BR')+'\n'+tick.repeat(3);
}
export function formatReading(book,chapters,limit=LIMIT) {
  if(limit<300||limit>2000) throw new Error('Limite inválido.');
  const blocks=[{fixed:titleBox(book.title),heading:true}];
  if(book.authors?.length)blocks.push({runs:[{text:book.authors.join(', '),marks:['*']}],prefix:''});
  for(const chapter of chapters){
    const content=blocksFrom(chapter.html,chapter.plain_text);
    if(!content.length)continue;
    const first=content[0].runs.map(r=>r.text).join('').trim().toLowerCase();
    if(chapter.title && first!==chapter.title.trim().toLowerCase())blocks.push({runs:[{text:chapter.title,marks:[]}],prefix:'## ',heading:true});
    blocks.push(...content);
  }
  // Keep signed quotations as one logical block before message packing.
  for(let i=1;i<blocks.length;i++){
    const prev=blocks[i-1],next=blocks[i];
    if(!prev.runs||!next.runs||prev.prefix!=='> '||next.prefix!=='> '||prev.attribution)continue;
    const raw=normalizeEditorial(next.runs.map(r=>r.text).join('').trim()).text;
    const match=/^—\s+(.+)$/u.exec(raw);
    const previous=prev.runs.map(r=>r.text).join('').trim();
    if(match&&isAuthorName(match[1])&&/[”»"’'][.!?]?$/.test(previous)){
      prev.attribution=[{text:normalizeEditorial(next.runs.map(r=>wrap(r.text,r.marks)).join('').trim()).text,marks:[],rendered:true}];
      blocks.splice(i,1);i--;
    }
  }
  const messages=[];let current='';
  function flush(){if(current)messages.push(current);current='';}
  const prepared=blocks.flatMap(b=>b.fixed?[{text:b.fixed,heading:b.heading}]:splitBlock(b,limit).filter(Boolean).map((text,i)=>({text,heading:b.heading&&i===0})));
  for(let i=0;i<prepared.length;i++){
    const {text,heading}=prepared[i];
    if(text.length>limit)throw new Error('Título ou bloco excede o limite.');
    const following=prepared[i+1]?.text;
    if(heading&&current&&following&&current.length+2+text.length+2+following.length>limit)flush();
    if(current&&current.length+2+text.length>limit)flush();
    current+=(current?'\n\n':'')+text;
  }
  flush();
  return messages;
}
