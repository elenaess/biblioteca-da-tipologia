# Migração temporária R2 (22/12/2026)

A função editorial-storage usa as quatro variáveis R2 já usadas por book-storage. Não torna buckets públicos: o acesso de cada imagem é validado pela assinatura Supabase sob RLS. O conteúdo é transferido diretamente do R2, não pelo Edge Function. Quando uma cópia não existe, permanece a URL Supabase.

## Operação
1. Confirmar que o R2 Standard existente continua ativo e o token tem leitura/escrita no bucket. CORS deve permitir os domínios oficiais para leitura, e PUT para a migração de originais existente.
2. Implantar editorial-storage com verificação JWT na própria função (visitantes podem ler apenas imagens permitidas por RLS).
3. Publicar a versão web. Entrar como proprietário, abrir Administração e selecionar Migrar armazenamento para R2. A etapa editorial copia cada arquivo mantendo o original, verifica SHA-256, e não sobrescreve objeto divergente. Depois migra os livros restantes com a integração existente. Pode retomar em caso de falha.
4. Testar o catálogo, uma publicação com imagens, os PDFs e a leitura por visitante. Confirmar tráfego pelo host R2. O APK precisa de atualização para imagens; PDFs já usam file_provider se compatível com a integração anterior.
5. Novas imagens são mantidas no Supabase para rollback; upload do proprietário tenta também copiar ao R2. Outros editores podem usar a migração do proprietário. Fotos de perfil permanecem no Supabase.

## Retorno
Reverter o código da leitura editorial e publicar; as URLs canônicas do banco continuam sendo Supabase. Para cada PDF migrado, confirmar que o original ainda existe e só então alterar file_provider para supabase. Arquivos novos exclusivamente R2 precisam ser copiados e verificados primeiro. Não remover dados.

A migração não apaga o egress já acumulado. Se houver HTTP 402, Auth, catálogo e assinatura dependentes do Supabase podem falhar ainda que os bytes estejam no R2. Solicitar extensão ao suporte.
