const PAGE = 100;
export function createCatalog(url, key) {
  const base = new URL(url);
  if (base.protocol !== 'https:') throw new Error('SUPABASE_URL precisa usar HTTPS.');
  if (!key || key.startsWith('sb_secret_')) throw new Error('Use a chave pública do Supabase.');
  if (key.split('.').length === 3) {
    const claims = JSON.parse(Buffer.from(key.split('.')[1], 'base64url').toString());
    if (claims.role !== 'anon') throw new Error('Use apenas uma chave anon/publishable.');
  }
  async function rows(table, params) {
    const result = [];
    for (let offset = 0; ; offset += PAGE) {
      const endpoint = new URL('/rest/v1/' + table, base);
      endpoint.search = new URLSearchParams({...params, limit: String(PAGE), offset: String(offset)}).toString();
      const headers = {apikey: key};
      if (key.split('.').length === 3) headers.Authorization = 'Bearer ' + key;
      const response = await fetch(endpoint, {headers, signal: AbortSignal.timeout(15000)});
      if (!response.ok) throw new Error('Supabase: HTTP ' + response.status + ' (' + table + ')');
      const page = await response.json();
      result.push(...page);
      if (page.length < PAGE) return result;
    }
  }
  async function books() {
    const list = await rows('book_readers', {
      select: 'book_id,revision,format,toc,books!inner(id,title,authors,topics,status)',
      format: 'in.(markdown,txt)', processing_status: 'eq.ready',
      'books.status': 'eq.published', order: 'book_id.asc'
    });
    return list.map(({books: book, ...reader}) => ({...book, ...reader})).sort((a,b) => a.title.localeCompare(b.title, 'pt-BR'));
  }
  async function book(id) {
    const entry = (await books()).find(b => b.id === id);
    if (!entry) throw new Error('Livro não disponível: selecione uma leitura rápida publicada.');
    return entry;
  }
  async function chapters(entry, includeText = false) {
    const select = includeText ? 'id,title,order,html,plain_text,error' : 'id,title,order,error';
    const result = await rows('book_chapters', {select,book_id:'eq.'+entry.id,order:'order.asc'});
    const latest = await book(entry.id);
    if (latest.revision !== entry.revision) throw new Error('A leitura foi alterada durante a consulta. Tente novamente.');
    if (includeText && result.some(c => c.error)) throw new Error('Há capítulos com erro na leitura rápida. Corrija a importação antes de publicar.');
    return result;
  }
  async function originalE5Pdf(){
    const id='969650e9-ae75-4b4c-91a5-77ad55d8ff70';
    const [entry]=await rows('books',{select:'id,status,source_type,file_provider,file_path,file_size',id:'eq.'+id,status:'eq.published'});
    if(!entry||entry.source_type!=='upload'||entry.file_size!==1860531||
      entry.file_path!==id+'/b90a895e-8022-493d-954c-77eaf028a26c.pdf')throw new Error('Original do E5 mudou; confira as páginas ou use o pacote de imagens');
    const headers={apikey:key,'Content-Type':'application/json'};
    if(key.split('.').length===3)headers.Authorization='Bearer '+key;
    let response,url;
    if(entry.file_provider==='r2'){
      response=await fetch(new URL('/functions/v1/book-storage',base),{method:'POST',headers,body:JSON.stringify({action:'read',bookId:id}),signal:AbortSignal.timeout(15000)});
      if(!response.ok)throw new Error('Original E5 indisponível no R2: HTTP '+response.status+'; use o pacote de imagens');
      url=new URL((await response.json()).url);
    }else{
      response=await fetch(new URL('/storage/v1/object/sign/library-files/'+entry.file_path,base),{method:'POST',headers,body:JSON.stringify({expiresIn:120}),signal:AbortSignal.timeout(15000)});
      if(!response.ok)throw new Error('Original E5 indisponível no Storage: HTTP '+response.status+'; use o pacote de imagens');
      const signed=(await response.json()).signedURL;
      if(typeof signed!=='string'||!signed.startsWith('/object/sign/library-files/'))throw new Error('Endereço do original inválido');
      url=new URL('/storage/v1'+signed,base);
    }
    if(url.protocol!=='https:'||url.username||url.password)throw new Error('Endereço do original inválido');
    response=await fetch(url,{signal:AbortSignal.timeout(30000)});
    if(!response.ok)throw new Error('Não foi possível baixar o E5: HTTP '+response.status);
    const bytes=Buffer.from(await response.arrayBuffer());
    if(bytes.length!==entry.file_size||bytes.subarray(0,5).toString()!=='%PDF-')throw new Error('PDF do E5 inválido ou incompleto');
    return bytes;
  }
  return {books, book, chapters, originalE5Pdf};
}
