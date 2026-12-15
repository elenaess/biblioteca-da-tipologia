export const passions=['','ira','orgulho','vaidade','inveja','avareza','medo','gula','luxúria','preguiça'];
export const norm=s=>s.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase().trim();
export function bookType(book){
  return /^(?:eneatipo\s+|e)([1-9])\b/i.exec((book.title||"").trim())?.[1]||
    /^eneatipo\s+([1-9])\b/i.exec(book.toc?.[0]?.title||'')?.[1];
}
export function baseNames(n){
  return [passions[n],'apresentação','prólogo','introdução','equivalências-acadêmicas','notas-e-referências','bibliografia','notas-de-tradução'];
}
export function slot(title,n){
  const t=norm(title).replace(/^(?:\d+|[ivxlcdm]+)[. )—-]+/,'');
  if(/^(?:notas?|observacoes|comentarios?|posfacio|prefacio|mensagem|advertencia|consideracoes).{0,45}\btrad(?:ucao|utor|utora|utores|utoras)\b/.test(t))return 7;
  if(/bibliografia|referencias bibliograficas/.test(t))return 6;
  if(/^notas?\b|referencias|^rodapes?\b/.test(t)&&!/^nota editorial/.test(t))return 5;
  if(/equivalencias|academi|^apendice/.test(t))return 4;
  if(/introducao|contrastes|diferencas entre/.test(t))return 3;
  if(/prologo|prefacio/.test(t))return 2;
  if(/apresentacao|mensagem do editor|nota editorial|do autor|sobre o autor/.test(t))return 1;
  if(/^(eneatipo\s*[1-9]|e[1-9])\b/.test(t)||t.includes(norm(passions[n])))return 0;
  return null;
}
// Each source section keeps its own title box, even when sharing a channel.
// Reserved channels have no fabricated text or publication job.
export function standardize(groups,n){
  const name='E'+n;
  const group=groups.find(g=>g.name===name)||{name,sections:[]};
  const names=baseNames(n),bins=names.map(()=>[]);
  for(const section of group.sections)bins[slot(section.title,n)??0].push(section);
  group.sections=names.flatMap((label,i)=>{
    const parts=bins[i];
    if(!parts.length)return i===7?[]:[{group:name,name:label,title:label,key:'chapter-0000:section-'+(900+i),messages:[],reserved:true}];
    const lead=parts.find(s=>s.name===label)||parts.find(s=>slot(s.title,n)===i)||parts[0];
    return [{...lead,name:label,messages:parts.flatMap(s=>s.messages),mergedKeys:parts.filter(s=>s!==lead).map(s=>s.key)}];
  });
  return [group,...groups.filter(g=>g!==group)];
}
