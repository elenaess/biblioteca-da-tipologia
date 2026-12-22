# Etapa 2 — infraestrutura isolada R2 + D1 + Firebase Auth

Não é deploy oficial. A branch preserva a aplicação existente. As etapas abaixo
não removem originais, não apontam o site/APK para o novo backend e não alteram
a autenticação Supabase. Não habilite Blaze, Workers Paid ou R2 Infrequent Access.
R2 Standard pode cobrar ao exceder as franquias; confira o uso de toda a conta antes de ativar.
Use recursos novos dedicados: **biblioteca-migration-stage** (D1 e R2).
O nome pode precisar ser ajustado se já existir; não reutilize um banco de produção.

## Firebase (novo projeto)

1. Em https://console.firebase.google.com/, crie um projeto Biblioteca da Tipologia,
   no plano Spark. Não é necessário ativar Analytics. Anote o ID real do projeto.
2. Authentication > Sign-in method > Google > Enable. Configure o e-mail de suporte.
   Não exponha o login novo aos usuários antes da importação.
3. Em Project settings > Your apps, registre um app Web e obtenha a configuração
   pública (projectId, apiKey, authDomain e appId). Adicione o domínio oficial
   em Authentication > Settings > Authorized domains posteriormente.
4. Em Project settings > Service accounts, gere uma credencial de serviço somente
   para importar contas, num dispositivo confiável; guarde fora do Git, com modo 600.
   Não envie a chave JSON por chat. Revogue a chave depois que a importação for confirmada.
5. Prepare a conversão do backup como no README.md (diretórios privados fora da repo).
   Instale o SDK Admin em um ambiente local de migração, não no frontend:

       npm install --prefix scripts/migration --no-save --package-lock=false firebase-admin
       export GOOGLE_APPLICATION_CREDENTIALS="/caminho/privado/credencial.json"
       node scripts/migration/import_firebase.mjs ID_DO_PROJETO /caminho/d1-novo/firebase-users-private.json

   Após conferir a simulação, execute novamente com `--apply`. O script se recusa a
   importar sobre usuários diferentes ou usar credencial de outro projeto. Lê os usuários
   de volta para validar UID e vínculo Google. Não use simultaneamente com novos logins.
   As quatro contas Discord da fotografia de 22/12 são criadas com UID original, sem e-mail
   no Firebase; o vínculo real depende do futuro fluxo Discord OAuth + custom token.
   Isso evita vinculação de contas por simples coincidência de e-mail. Sessões antigas
   não serão reaproveitadas. Não faça cutover até o fluxo Discord funcionar.

## Cloudflare

Verifique primeiro a sessão e o plano (não aceite alteração para produto pago):

    npx wrangler whoami
    npx wrangler r2 bucket list
    npx wrangler d1 list

Se estiver conectado à conta correta, crie recursos dedicados *uma única vez*:

    npx wrangler r2 bucket create biblioteca-migration-stage --storage-class Standard
    npx wrangler d1 create biblioteca-migration-stage

Anote o database_id retornado e mantenha o bucket privado, sem domínio público/r2.dev.

### D1

Use o arquivo de importação local já validado. Execute em um banco novo vazio:

    npx wrangler d1 execute biblioteca-migration-stage --remote --file=/caminho/d1-novo/d1-import.sql
    npx wrangler d1 export biblioteca-migration-stage --remote --output=/caminho/privado/d1-export.sql
    python3 scripts/migration/verify_d1_export.py /caminho/d1-novo/validated.sqlite /caminho/privado/d1-export.sql

O export contém dados pessoais. Não envie a saída/arquivo por chat nem Git.
O D1 admite importações de arquivos de até 5 GiB e statements de até 100 KB;
verifique também limites por linha, escritas e tamanho do plano gratuito.
Não repita o import em banco parcialmente preenchido sem verificar o estado.
Ainda faltam as regras equivalentes a RLS, defaults, RPCs e triggers para produção.

### R2

Crie chaves S3 restritas ao novo bucket (leitura/escrita) e uma chave de leitura do
bucket R2 antigo. Não compartilhe chaves. A cópia dos PDFs de origem R2 usa
`books/<path>` do bucket antigo; demais conteúdos usam o Storage Supabase.
O novo bucket usa `library-files/<path>`, `editorial-images/<path>`,
`profile-photos/<path>` e `book-assets/<path>`. Nenhum arquivo é exposto.

    python3 -m venv /caminho/privado/venv
    source /caminho/privado/venv/bin/activate
    pip install "boto3>=1.40,<2"
    python3 scripts/migration/stage_r2.py /caminho/snapshot /caminho/cache-r2 --bucket biblioteca-migration-stage --old-bucket NOME_REAL_BUCKET_ANTIGO

Defina **localmente** R2_ACCOUNT_ID, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY,
OLD_R2_ACCESS_KEY_ID, OLD_R2_SECRET_ACCESS_KEY e SUPABASE_SERVICE_ROLE_KEY por
variáveis de ambiente (não grave no Git). Com o inventário correto, repita
com `--apply`. A simulação de 22/12 contém 153 objetos únicos, incluindo 14
originais já em R2; 219.514.664 bytes. Baixar conteúdo do Supabase ainda usa
egress. Se a conta bloquear (HTTP 402), o script para, preservando o cache e
registro de progresso; não habilite pagamentos por causa da cópia. Ele pode ser
retomado com o mesmo cache. Divergências nunca sobrescrevem o destino.

## Worker de teste

Copie workers/migration-preview/wrangler.toml.example para um arquivo wrangler.toml
local, substituindo IDs de Firebase/D1 e apiKey pública. Confirme o nome do novo
bucket. Antes de abrir a prévia, defina MIGRATION_PREVIEW_TOKEN (ao menos 32
caracteres aleatórios) como segredo Wrangler. Não passe o token para o frontend.
O Worker somente lê e é fechado sem o token. Não use domínio oficial nem deploy
automático nesta fase. Valida catálogo publicado, contagem, original R2 com
Range e identidade Google importada via consulta autenticada ao Firebase.
O endpoint de teste não suporta Discord, novas contas, edição ou escrita.
Não envie tokens/headers das requisições por chat.

Teste local:

    (cd scripts/migration && python3 -m unittest test_stage_r2.py)
    node --test workers/migration-preview/preview.test.mjs

## Antes do cutover

- Implementar regras de acesso, escrita e API em D1 e substituir integralmente
  as chamadas Supabase na web, mobile, leitor, comunidade, pagamentos e Serafina.
- Resolver imagens/avatares R2 respeitando as permissões de origem; nunca emitir
  URLs para chaves arbitrárias.
- OAuth Discord validado pelo subject, novos cadastros, testes de autorização,
  atualização do APK e migração do histórico incremental.
- Medir os limites gratuitos, preparar rollback, testar leitura pública/autenticada,
  papel admin/owner e negativas de acesso. Fazer uma sincronização final.
- Não apagar nem desativar Supabase até a validação de ponta a ponta.
