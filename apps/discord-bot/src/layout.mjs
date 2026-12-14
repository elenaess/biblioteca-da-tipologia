const norm=s=>s.normalize('NFD').replace(/\p{M}/gu,'').toLowerCase();
export function isSyntax(book){return norm(book.title)==='a sintaxe do amor';}
export function syntaxLayout(toc){
  const rows=[];
  const add=(group,node,name)=>rows.push({group,node,name});
  for(const top of toc){
    const t=norm(top.title);
    if(t==='introducao a psicosofia'){
      add('Psicossofia',top,'introdução-à-psicossofia');
      let group='Psicossofia';
      for(const child of top.children||[]){
        const c=norm(child.title);
        const intro={'paleta dos sentimentos':'Emoção','para todo sabio, basta simplicidade':'Lógica','me foi dado um corpo':'Física','o mundo como vontade e representacao':'Vontade'};
        const found=Object.keys(intro).find(key=>c.replace(/[.…]+$/u,'')===key);
        if(found){group=intro[found];add(group,child,'introdução');continue;}
        const f=/\(([1-4])(?:ª|a|º|o)\s+(emocao|logica|fisica|vontade)\)\d*$/u.exec(c);
        if(f){
          const names={emocao:'Emoção',logica:'Lógica',fisica:'Física',vontade:'Vontade'};
          group=names[f[2]];
          add(group,child,f[1]+({emocao:'E',logica:'L',fisica:'F',vontade:'V'})[f[2]]);
        }else add(group,child,child.title);
      }
    }else if(t==='os psicotipos'){
      add('Psicotipos',top,'créditos');
      for(const child of top.children||[]){
        const type=/\(([VELF]{4})\)\s*$/i.exec(child.title)?.[1];
        add('Psicotipos',child,type&&new Set(type.toUpperCase()).size===4?type:'Psicotipos — Introdução à Tipologia'===child.title?'introdução':child.title);
      }
    }else if(t==='as relacoes interpessoais'){
      add('Relações interpessoais',top,'créditos');
      for(const child of top.children||[])add('Relações interpessoais',child,/^introducao\b/.test(norm(child.title))?'introdução':/^apendice\b/.test(norm(child.title))?'apêndice':child.title);
    }else add('Psicossofia',top,t==='a sintaxe do amor'?'sintaxe-do-amor':top.title);
  }
  return rows;
}
export function genericCategory(book,index=0){
  const suffix=index?' · '+(index+1):'';
  return book.title.trim().slice(0,100-suffix.length)+suffix;
}
