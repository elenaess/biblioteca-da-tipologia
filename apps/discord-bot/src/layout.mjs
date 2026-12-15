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

 // One category; the example starts with the gut triad (9, 8, 1).
export function dramatisLayout(toc){
  const group='Dramatis Personae';
  const front=[],intro=[],refs=[],types=new Map();
  let prefaceSeen=false;
  for(const top of toc){
    const t=norm(top.title);
    const n=/^([1-9])\./.exec(top.title)?.[1];
    if(n){
      intro.push(top);
      for(const child of top.children||[]){
        const c=norm(child.title);
        const match=new RegExp('\\be'+n+'\\s+(conservacao|sexual|socia(?:l|is))\\b').exec(c);
        if(!match){if(/^a psicodinamica comparativa/.test(c)){intro.push(child);continue;}throw new Error('Seção de Dramatis não reconhecida: '+child.title);}
        const code=({conservacao:'sp',sexual:'sx',social:'so',sociais:'so'})[match[1]]+n;
        if(types.has(code))throw new Error('Subtipo duplicado: '+code);
        types.set(code,child);
      }
    }else if(t==='prefacio'){
      front.push(top);prefaceSeen=true;
      const first=top.children?.[0];
      if(first)intro.push(first);
    }else if(!prefaceSeen)front.push(top);
    else refs.push(top);
  }
  const codes=[9,8,1,2,3,4,5,6,7].flatMap(n=>['sp','sx','so'].map(prefix=>prefix+n));
  if(types.size!==27||codes.some(c=>!types.has(c))||!front.length||!intro.length||!refs.length)throw new Error('Índice de Dramatis incompleto; confira as 27 seções e o material editorial.');
  return [
    {group,name:'prefácio',title:'Prefácio',nodes:front},
    {group,name:'introdução',title:'Introdução',nodes:intro},
    {group,name:'índice',title:'Índice',nodes:refs,index:true},
    ...codes.map(code=>({group,name:code,title:types.get(code).title,nodes:[types.get(code)]}))
  ];
}
