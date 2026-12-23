# Prévia Web de migração — 22/12/2026

Somente leitura. A versão oficial, a branch main e os dados originais continuam
intactos. O Worker usa apenas o banco D1 e o bucket R2 dedicados
biblioteca-migration-stage e o projeto Firebase já provisionado.

No Debian, com Wrangler autenticado e o bootstrap concluído:

```bash
(
set -e
cd ~/biblioteca-da-tipologia
git fetch origin feature/firebase-d1-migration
git worktree add --detach "$HOME/biblioteca-migration-app" origin/feature/firebase-d1-migration
cd "$HOME/biblioteca-migration-app"
python3 scripts/migration/deploy_readonly.py
)
```

Se o worktree dedicado já existir, confira que é o mesmo repositório antes de
atualizá-lo com git switch --detach origin/feature/firebase-d1-migration.

O script utiliza a configuração pública Web existente no diretório privado,
compila a UI e publica apenas biblioteca-migration-app.workers.dev (o endereço
completo depende da subconta Workers). Valida a interface, os números do catálogo,
os 31 originais publicados, uma capa, um intervalo de PDF e o bloqueio de escrita.
Não transfere novamente o R2, não ativa faturamento e não executa migrações no D1.
O domínio deve ser autorizado em Firebase Authentication > Settings > Authorized
domains antes de testar uma conta Google já migrada.

A API permite o catálogo já público e só resolve arquivos publicados; /v1/me
exige um token Firebase validado e o identificador Google original. A leitura de
progresso é restrita à própria conta. Administração, gravação de progresso,
comentários novos, Discord OAuth, comunidade, pagamentos, Serafina e APK ainda
não estão habilitados na prévia. A importação é um snapshot, não sincronização:
não utilizar como produção sem implementar escritas, permissões e reconciliação
das alterações posteriores ao backup. Não distribuir o endereço da prévia até
passar pelos testes. Não compartilhar arquivos privados, chaves ou tokens.

Testes isolados (Node com suporte a node:sqlite):
```bash
node --import tsx --test tests/migration-app.test.mjs
```

## Etapa de escrita do leitor (depois de testar o Login Google)

No worktree dedicado já existente, atualize o commit e publique com
`python3 scripts/migration/deploy_readonly.py --enable-member-writes --reuse-deps`.
O modo padrão continua somente leitura; a opção habilita exclusivamente:

- edição do próprio nome e foto de perfil (fotos novas têm chave imutável no R2);
- inserção de comentários em obras publicadas, com limite de frequência;
- remoção de comentários próprios ou moderação por administrador/proprietário,
  registrada em auditoria;
- sincronização de progresso na própria conta, na revisão e capítulo publicados,
  sem substituir uma posição mais recente por uma antiga.

A API deriva o UID e a função administrativa do token Firebase verificado e
do mapa de identidades original; nenhuma função aceita um UID fornecido pelo
cliente para editar outra conta. O Worker e o site oficial não compartilham
dados de escrita; este continua sendo um snapshot de testes isolado.

Teste com uma conta migrada: alterar o nome, atualizar a página, restaurar o
nome; abrir a leitura rápida, ler um pouco, recarregar; criar e remover um
comentário de teste. Não faça alterações reais ainda: a migração final deve
reconciliar o snapshot com os dados mais recentes do Supabase.

Não habilitamos administração do acervo, OAuth Discord, agenda de pagamentos,
Comunidade, Serafina ou APK. A equipe deve concluir essas etapas antes de
publicar oficialmente.

`node --import tsx --test tests/migration-app.test.mjs tests/migration-member-writes.test.mjs`

## Etapa Comunidade (snapshot isolado)

Depois de validar o login e as operações de conta, publique com:

```bash
python3 scripts/migration/deploy_readonly.py --enable-community --reuse-deps
```

Essa opção também habilita as escritas de conta e progresso. O frontend usa
rotas explícitas de /v1/community/ no Worker, sem consultar o Supabase. Perfis
opt-in, descoberta, seguidores, feed paginado, artigos, posts, enquetes,
curtidas, respostas, denúncias e notificações são mapeados para D1. Os
totais de enquetes são públicos; a escolha individual só aparece para
o próprio usuário. Notificações só são acessíveis ao destinatário e a
fila de denúncias é exclusiva de editores. Limites de frequência e tamanho
continuam aplicados no servidor. O login deve ser de uma conta migrada.

Os dados originais continuam no Supabase. Teste criando/removendo somente
conteúdo de teste; não exclua o perfil existente, nem use a prévia para
novos conteúdos oficiais. A migração final ainda exige a reconciliação
dos dados alterados depois do snapshot.

Testes isolados:

```bash
node --import tsx --test tests/migration-app.test.mjs tests/migration-member-writes.test.mjs tests/migration-community.test.mjs
```

Administração do acervo, Discord OAuth, Serafina, pagamentos e APK ainda
não estão habilitados. Nenhum deploy oficial.

## Etapa Administração (snapshot isolado)

```bash
python3 scripts/migration/deploy_readonly.py --enable-admin --reuse-deps
```

O script cria duas tabelas temporárias no D1 dedicado e gera, localmente,
uma chave secreta de assinatura de URLs de rascunhos. A chave fica na pasta
privada e é enviada como Secret do Worker, nunca ao Git nem ao frontend.
Esta opção mantém as operações de conta e Comunidade já habilitadas.

O painel existente passa a editar fichas, capas, originais, publicações e
leituras rápidas. Arquivos novos são gravados em chaves novas no R2, sem
sobrescrever originais. A exclusão explícita na prévia remove a ficha no D1
dedicado (e suas relações), mas não remove os arquivos do R2 ou do Supabase.
Uma substituição de leitura rápida usa lotes temporários e só muda a revisão
ativa quando todas as partes estão validadas e a revisão antiga não mudou.
URLs de arquivos de rascunho são assinadas por 30 minutos e não ficam no D1.

A fila de administradores é exclusiva da conta proprietária, que não pode
ser removida. Todas as rotas administrativas exigem Firebase e papel atual
em D1. Nenhum token Firebase é colocado em URLs de arquivo.

Teste com uma ficha de rascunho **nova**, PDF pequeno, capa e MD curto.
Não altere cargos ou conteúdo oficial enquanto a prévia permanecer isolada.
Remover a ficha criada para testar preserva seu arquivo R2 propositalmente.
O limite de linha D1 exige que HTML e texto de cada capítulo caibam juntos
em menos de aproximadamente 1,85 MB; lotes evitam enviar um livro inteiro
de uma só vez. Não use a prévia como produção antes da reconciliação.

Ainda pendentes: Discord OAuth, novas contas, Serafina, pagamentos e APK.
Nenhum deploy oficial.

### Autenticação estendida (prévia dedicada)

`python3 scripts/migration/deploy_readonly.py --enable-auth --reuse-deps`
habilita o cadastro Google, mantendo o UUID interno para identidades migradas
e mapeando novos UIDs do Firebase para UUIDs do D1. Novos cadastros são membros,
nunca administradores. Não há associação por e-mail nem substituição de
identidades antigas. Registros novos desta prévia não são automaticamente
copiados para produção; são somente testes até a sincronização definitiva.

Discord é opcional: no [Discord Developer Portal](https://discord.com/developers/applications)
configure OAuth2 > Redirects com
`https://biblioteca-migration-app.eliseeo.workers.dev/v1/auth/discord/callback`.
Use uma aplicação própria (pode ser a existente, sem redefinir sua chave,
ou uma aplicação dedicada). Uma nova aplicação conserva a identificação pelo ID
global do usuário Discord. O escopo é somente identify.

No Google Cloud IAM, crie preferencialmente uma conta de serviço dedicada
à assinatura de tokens Firebase, no projeto biblioteca-tipologia-45f62a,
sem atribuir papéis IAM desnecessários. Crie a chave JSON localmente.
Mesmo uma chave sem papéis IAM consegue assinar tokens personalizados do
Firebase: proteja-a como credencial de autenticação de alto privilégio.

Rode `python3 scripts/migration/deploy_readonly.py --enable-discord --reuse-deps`.
O script solicita Client ID, Client Secret e caminho do JSON apenas no seu
terminal, guarda uma cópia com permissão 0600 em
`~/.biblioteca-migration-private/discord-config.json` e publica os segredos
privadamente no Worker. Não copie esses dados para o GitHub ou para o chat.
Não compartilhe a saída da etapa de configuração. O script reaproveita a
configuração privada em execuções futuras. Os segredos não são enviados para
o frontend. Para trocar credenciais, atualize esse arquivo localmente e
republique; revogue chaves antigas quando não forem mais necessárias.

A prova do login real é manual: entre pelo Discord com uma conta migrada,
confira nome, perfil, progresso e cargo, saia e entre novamente pelo Google
com uma conta Google migrada. Os testes locais simulam Firebase e Discord e
não substituem esse teste real. O OAuth usa state associado a cookie HttpOnly,
uso único e expiração; o código Discord e a credencial Firebase não são
colocados na URL do frontend. Nenhuma chave de produção do Supabase é alterada.

### Serafina (prévia isolada)

Execute `python3 scripts/migration/deploy_readonly.py --enable-serafina --reuse-deps`.
O script inclui autenticação, administração, comunidade e as etapas anteriores.
A migração cria somente as estruturas ausentes, preservando a tabela
`serafina_chats` e suas linhas caso já estejam no snapshot do D1. A rota
`/v1/me/serafina` exige a identidade verificada pelo Firebase, deriva o UID
interno no servidor, e não aceita um UID fornecido pelo cliente. Nem o cargo
administrativo concede acesso ao histórico de terceiros.

`/api/morgana` reutiliza o mecanismo, persona, referências e idiomas
existentes, com perfil lido no D1, e não consulta o Supabase na prévia.
O binding AI do Worker usa o Qwen configurado no projeto. A prévia limita
o uso a oito solicitações por conta e 40 no total por dia UTC, sem alterar o
plano da Cloudflare. O limite de neurônios da conta gratuita continua
aplicável (não contrate nenhum plano pago para testar). A geração de áudio
remota e a pesquisa web não são ativadas sem as respectivas chaves; a voz
do navegador continua disponível quando houver voz para o idioma.

Opcionalmente, use `--enable-serafina --serafina-external --reuse-deps` para
informar, apenas no terminal local, chaves gratuitas já existentes dos
provedores Groq, Gemini, Fish Audio e Tavily. Cada chave pode ser omitida.
Não compartilhe as chaves. O arquivo privado de configuração é
`~/.biblioteca-migration-private/serafina-secrets.json` (0600). A opção
adicional configura somente os provedores explicitamente informados, e não
ativa assinatura de serviço pago. Verifique as cotas de cada provedor.
Para manter Discord habilitado, inclua também `--enable-discord` quando já
estiver configurado. A prévia não deve receber relatos íntimos de teste.

Validação: entre com uma conta migrada e acesse a Serafina. Envie uma
mensagem de teste inofensiva, recarregue a página e confira o histórico;
teste a leitura de voz disponível. A verificação automatizada confirma
binding e bloqueios anônimos, não garante disponibilidade do modelo remoto.

### Pagamentos de teste

`python3 scripts/migration/deploy_readonly.py --enable-payments --reuse-deps`
inclui todas as etapas até Serafina, e pede chaves **somente de teste** do
Stripe (pk_test_ e sk_test_ ou rk_test_), da mesma conta/ambiente de teste.
A chave secreta permanece no Worker e no arquivo local privado
`~/.biblioteca-migration-private/stripe-test.json` (0600). Chaves live
são recusadas tanto no deploy quanto no endpoint. Não compartilhe nenhuma
chave no chat. O checkout restringe os quatro valores já existentes, BRL
e cartões, sem confirmar nada no servidor. A criação da intenção exige
conta Firebase verificada e tem limite diário; o QR Pix direto e o link
Ko-fi não aparecem como meios de pagamento na prévia, porque poderiam
movimentar dinheiro real. A aplicação oficial permanece inalterada.

Teste a página /#/apoiar com conta migrada e cartão fictício documentado
pelo Stripe. A verificação automatizada rejeita a criação anônima e não
cria intenções de pagamento nem confirma cobranças. A ativação de
pagamentos reais é uma etapa separada de produção, após confirmar a
conta, a configuração e a autorização do responsável pela Biblioteca.
