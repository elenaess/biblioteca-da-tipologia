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
      'books.status': 'eq.published', 'books.topics': 'cs.{eneagrama}', order: 'book_id.asc'
    });
    return list.map(({books: book, ...reader}) => ({...book, ...reader})).sort((a,b) => a.title.localeCompare(b.title, 'pt-BR'));
  }
  async function book(id) {
    const entry = (await books()).find(b => b.id === id);
    if (!entry) throw new Error('Livro não disponível: selecione uma leitura rápida publicada de eneagrama.');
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
  return {books, book, chapters};
}
