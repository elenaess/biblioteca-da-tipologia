// Shared editorial rules: preserve wording; correct only identifiable formatting.
const roman='I|II|III|IV|V|VI|VII|VIII|IX|X|XI|XII|XIII|XIV|XV|XVI|XVII|XVIII|XIX|XX';
const value=s=>/^\d+$/.test(s)?Number(s):/^[a-z]$/.test(s)?s.charCodeAt(0)-96:roman.split('|').indexOf(s)+1;
const family=s=>/^\d+$/.test(s)?'number':/^[a-z]$/.test(s)?'letter':'roman';
const label='(?:'+roman+'|\\d{1,2}|[a-z])';
export function cleanTitle(title){
  title=title.replace(/\s*\{DISCLAIMER\}\s*$/iu,'').trim();
  const standalone=/^\s*Liber\s+(One|Duo|Tertius|Tirtus|Primus|Secundus|I|II|III|1|2|3)\s*$/iu.exec(title);
  if(standalone){const key=standalone[1].toLowerCase();return 'Parte '+({one:1,primus:1,i:1,'1':1,duo:2,secundus:2,ii:2,'2':2,tertius:3,tirtus:3,iii:3,'3':3})[key];}
  return title.replace(/^\s*(?:Liber|Livro)\s+(?:[IVXLCDM]+|One|Duo|Tertius|Tirtus|Primus|Secundus|Tres|Três|Three|Two|[0-9]+)\s*[-—–:]\s*/iu,'')
    .replace(/^\s*(?:Primeiro|Segundo|Terceiro)\s+livro\s*[-—–:]\s*/iu,'');
}
export function normalizeEditorial(text){
  let lists=0,dashes=0,titles=0,fenced=false,codeTitle=false;
  const output=[];
  for(const raw of text.split('\n')){
    if(/^\s*(?:>\s*)?[\x60~]{3,}/.test(raw)){
      fenced=!fenced;codeTitle=fenced&&output.length===0&&raw.trim()==='\x60\x60\x60';output.push(raw);continue;
    }
    if(fenced){
      const next=codeTitle?cleanTitle(raw):raw;if(next!==raw)titles++;output.push(next);continue;
    }
    if(/\x60/.test(raw)){output.push(raw);continue;}
    let line=raw.replace(/^(#{1,3}\s+)(.*)$/u,(_,p,t)=>{const n=cleanTitle(t);if(n!==t)titles++;return p+n;});
    line=line.replace(/(^|[\s>])([*_]{0,3})[—–][ \t]*[-—–][ \t]*(?=[\p{L}*_“"«])/gu,(_,p,m)=>{dashes++;return p+m+'— ';});
    line=line.replace(/(^|[\s>])[—–]\s+([*_]{1,3})[-—–]\s*(?=\p{L})/gu,(_,p,m)=>{dashes++;return p+'— '+m;});
    const start=new RegExp('^(\\s*(?:>\\s*)?(?:[*_]{1,3})?)('+label+')([.)])\\s*(?=\\S)','u').exec(line);
    if(start&&!(family(start[2])==='number'&&start[3]==='.'&&/^\d/.test(line.slice(start[0].length)))){
      const prefix=start[1],first=start[2],punct=start[3],rest=line.slice(start[0].length);
      const closing=prefix.match(/([*_]{1,3})$/)?.[1];
      const normalized=closing&&rest.startsWith(closing)?prefix+first+punct+closing+' '+rest.slice(closing.length).trimStart():prefix+first+punct+' '+rest;
      if(normalized!==line)lists++;
      line=normalized;
      const pattern=new RegExp("([.!?;:,](?:[”»\"’']|[*_])*)\\s+("+label+")([.)])\\s*(?=\\S)","gu");
      let last=value(first),kind=family(first),cursor=0,parts=[];
      for(const m of line.matchAll(pattern)){
        if(m.index<start[0].length||family(m[2])!==kind||value(m[2])!==last+1||(kind==='number'&&m[3]==='.'&&/^\d/.test(line.slice(m.index+m[0].length))))continue;
        parts.push(line.slice(cursor,m.index+m[1].length));cursor=m.index+m[0].length;parts.push('\n'+prefix.replace(/[*_]+$/,'')+m[2]+m[3]+' ');last=value(m[2]);lists++;
      }
      if(parts.length)line=parts.join('')+line.slice(cursor);
    }
    output.push(line);
  }
  const lines=output.join('\n').split('\n');
  // Do not change ambiguous numbering: only the explicit I II II IV pattern.
  let inFence=false;
  for(let i=0;i<lines.length;i++){
    if(/^\s*(?:>\s*)?[\x60~]{3,}/.test(lines[i])){inFence=!inFence;continue;}
    if(inFence)continue;
    if(!/^\s*(?:> )?I[.)] /u.test(lines[i]))continue;
    const ids=[];for(let j=i+1;j<lines.length&&ids.length<3;j++){if(!lines[j].trim())continue;ids.push(j);}
    if(ids.length!==3)continue;
    const [b,c,d]=ids;
    if(/^\s*(?:> )?II[.)] /.test(lines[b])&&/^\s*(?:> )?II[.)] /.test(lines[c])&&/^\s*(?:> )?IV[.)] /.test(lines[d])){
      lines[c]=lines[c].replace(/^(\s*(?:> )?)II([.)] )/,'$1III$2');lists++;
    }
  }
  return {text:lines.join('\n'),lists,dashes,titles};
}
