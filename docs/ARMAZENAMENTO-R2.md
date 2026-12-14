# Cloudflare R2 — ativação gradual

O Supabase continua responsável pela autenticação, permissões, catálogo, textos, comentários, imagens editoriais, imagens dos capítulos e progresso. R2 armazena somente os originais de livros. O Google Drive e os antigos uploads continuam funcionando sem migração obrigatória.

## Configuração

1. No Cloudflare, crie um bucket privado exclusivo, por exemplo `biblioteca-da-tipologia` (não use o bucket de outro projeto). Crie credenciais S3 com acesso de leitura e escrita apenas a esse bucket.
2. Configure CORS no bucket. Adapte os domínios aos ambientes realmente utilizados; não é necessário tornar o bucket público.

```json
[
  {
    "AllowedOrigins": ["https://bibliotecadatipologia.pages.dev"],
    "AllowedMethods": ["GET", "HEAD", "PUT"],
    "AllowedHeaders": ["Content-Type", "Range"],
    "ExposeHeaders": ["ETag", "Accept-Ranges", "Content-Length", "Content-Range"],
    "MaxAgeSeconds": 3600
  }
]
```

3. No projeto Supabase existente, faça backup do banco e aplique a migration `20261214140000_r2_book_storage.sql` (coluna adicional com padrão Supabase). Nenhuma tabela é apagada.
4. No painel Supabase, Edge Functions > Secrets, cadastre `R2_ACCOUNT_ID`, `R2_BUCKET`, `R2_ACCESS_KEY_ID` e `R2_SECRET_ACCESS_KEY`. Não cole chaves no repositório, no frontend ou em mensagens. Não use credenciais globais de outros buckets.
5. Com o CLI autenticado no projeto correto, publique `supabase functions deploy book-storage --no-verify-jwt`. A função valida o usuário com Supabase Auth, aplica RLS e exige admin/owner para upload, cópia e exclusão. As leituras públicas respeitam a publicação da ficha. Os links são temporários e não tornam o bucket público.
6. Publique a versão atualizada do site e do aplicativo Android. **Atualize o Android antes de ativar R2**, pois versões antigas buscam os originais apenas no Supabase.
7. Abra Administração, edite um livro e confirme que aparece "Novos envios: Cloudflare R2". Faça teste com um livro pequeno, verificando rascunho, publicação, leitura original anônima, leitura semântica e exclusão. O limite por arquivo continua em 25 MiB para compatibilidade com o leitor existente.

## Livros já existentes

O botão "Copiar original para o R2" copia um upload Supabase, verifica o tamanho recebido e altera somente o provedor na ficha. O caminho, ID e capítulos permanecem iguais. O original anterior permanece como backup, mesmo após a cópia. Não apague backups em massa antes de testar o catálogo e o aplicativo. Links do Drive continuam intactos; para migrá-los, envie o arquivo original pelo editor.

## Exclusão

Excluir livro remove a ficha, comentários, capítulos e progresso por cascata do banco, além do original armazenado. Quando há cópia do Supabase para R2, a exclusão explícita tenta apagar ambas. Falhas de limpeza física são avisadas com o caminho correspondente. Leituras e artigos são excluídos junto com seus comentários. Imagens editoriais e imagens de capítulos permanecem para evitar exclusão de referências compartilhadas; a limpeza de arquivos órfãos deve ser planejada separadamente. Arquivos externos do Google Drive nunca são apagados. A migração não executa exclusões.
