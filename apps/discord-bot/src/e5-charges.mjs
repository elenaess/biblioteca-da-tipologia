import {execFile} from 'node:child_process';
import {promisify} from 'node:util';
import {mkdtemp,readFile,readdir,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
const run=promisify(execFile);
const BOOK='969650e9-ae75-4b4c-91a5-77ad55d8ff70';
const PAGES={SP5:{page:115,anchor:'chapter-0025:section-61',caption:/pequeno que vive dentro do meu/i},SX5:{page:195,anchor:'chapter-0040:section-134',caption:/criatura de duas cabe/i},SO5:{page:280,anchor:'chapter-0056:section-180',caption:/mais iluminado que eu/i}};
const signature='89504e470d0a1a0a';
function png(bytes){
  if(bytes.length>8*1024*1024||bytes.subarray(0,8).toString('hex')!==signature)throw new Error('PNG da vinheta inválido');
  return {src:'data:image/png;base64,'+bytes.toString('base64'),alt:''};
}
export function isE5Vignette(book,group,section){
  return book.id===BOOK&&Object.hasOwn(PAGES,group)&&/^piadas-e-charges(?:-\d+)?$/.test(section.name)&&/vinheta/i.test(section.title);
}
export function e5Fallback(book,catalog){
  let pdf;
  return async group=>{
    const entry=PAGES[group];
    if(book.id!==BOOK||!entry)throw new Error('Vinheta não cadastrada');
    try{
      return png(await readFile(new URL('../assets/charges/'+BOOK+'/'+group+'.png',import.meta.url)));
    }catch(e){if(e.code!=='ENOENT')throw e;}
    // Use only the published, verified edition; never guess pages in another PDF.
    pdf??=catalog.originalE5Pdf();
    const bytes=await pdf;
    const dir=await mkdtemp(join(tmpdir(),'biblioteca-e5-'));
    try{
      const source=join(dir,'original.pdf');
      await writeFile(source,bytes);
      const n=String(entry.page);
      const {stdout}=await run('pdftotext',['-f',n,'-l',n,source,'-'],{timeout:30000});
      if(!/uma vinheta/i.test(stdout)||!entry.caption.test(stdout))throw new Error('A página da vinheta diverge da edição conferida');
      await run('pdfimages',['-f',n,'-l',n,'-png',source,join(dir,'image')],{timeout:30000});
      const images=(await readdir(dir)).filter(x=>/^image-\d+\.png$/.test(x));
      if(images.length!==1)throw new Error('Número inesperado de imagens na página da vinheta');
      return png(await readFile(join(dir,images[0])));
    }catch(e){
      if(e.code==='ENOENT')throw new Error('Instale poppler-utils ou extraia o pacote de charges E5 na pasta do bot');
      throw e;
    }finally{await rm(dir,{recursive:true,force:true});}
  };
}
