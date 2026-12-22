# Emergência de egress — 22/12/2026

Diagnóstico (janela de 24 horas em 22/12, logs edge, soma de Content-Length quando informado; não é o faturamento total):
- imagens editoriais assinadas: 2.125,11 MiB em 1.684 solicitações não OPTIONS;
- fotos de perfil: 28,25 MiB; arquivos de livros: 19,95 MiB;
- GET editorial: 1.933,65 MiB MISS / 186,46 MiB HIT;
- origem principal: bibliotecadatipologia.pages.dev (1.866,71 MiB em GET), seguida de elenaess.github.io (170,85 MiB).
- cinco capas PNG publicadas, maiores que o limite antigo de cache de 2 MiB, respondem por 1.673,67 MiB.
- armazenamento total aproximado: 155 MiB.

## Implantação
1. Testar e aprovar este PR. Publicar o site principal no Cloudflare Pages e o GitHub Pages. Não basta publicar uma prévia.
2. Confirmar no navegador que a primeira página baixa somente as capas próximas à área visível. Abrir a Biblioteca de novo e conferir que as imagens já vistas vêm do cache local, sem novos downloads grandes. A primeira visita continua precisando da imagem original.
3. No painel de administração, abrir cada livro abaixo, guardar a capa original localmente, reenviar a mesma imagem e salvar. O novo upload usa WebP reduzido preservando a proporção. O original permanece em storage, pois uploadImage usa um novo UUID, sem upsert; saveBook altera apenas a ficha. Se o navegador não suportar conversão, converter localmente para WebP de até 320 KiB antes de enviar. Não remover o arquivo antigo.
    - Baixas Paixões
    - O Manual Básico do Neurotyping: Um manifesto de conjunturas
    - El Eneagrama de La Sociedad
    - Eneagrama da Sociedade
    - Descriptions for self-discovery
4. Conferir visualmente cada capa e o PDF após salvar. A mudança beneficia os clientes que consultam o catálogo, incluindo APKs antigos; não muda o APK em si. Em caso de problema, restaurar a URL original da capa na ficha (as imagens originais continuam no bucket).
5. Monitorar no painel Usage e nos logs o total de bytes das imagens editoriais e MISS nas próximas 24h. Não recarregar os arquivos em massa para testar.
6. Verificar o fim do ciclo na organização e pedir extensão da carência ao suporte imediatamente. O egress acumulado não pode ser reduzido retroativamente, portanto a implantação não garante impedir HTTP 402.

## Rollback
Reverter o PR no GitHub e republicar. Não alterar políticas, buckets, dados de autenticação ou arquivos PDF. Não ativar R2 ou planos pagos para esta correção.

## Referências
- https://supabase.com/docs/guides/platform/manage-your-usage/egress
- https://supabase.com/kb/faqs/platform/exceed-egress-quota
