# Migração emergencial – Supabase para Cloudflare/Firebase

Esta etapa prepara dados e backups, não muda a aplicação nem publica em produção.
Nunca inclua snapshots, arquivos de usuários ou chaves no Git.

## Backup privado
O snapshot lógico contém dados das tabelas, esquema, inventário de Storage e
identidades sem senhas/tokens. Os binários de Storage precisam de uma cópia à parte.

Em uma máquina confiável com Python 3, extraia o ZIP privado fora do repositório:
```sh
python3 scripts/migration/prepare_d1.py /caminho/bdt-backup-2026-12-22 /caminho/d1-novo
```
A pasta de saída precisa ser nova; o script compara contagens, chaves estrangeiras
e o conteúdo do replay SQL. Não use esse banco diretamente em produção.

Para copiar objetos restantes, mantendo os originais intactos:
```sh
read -r -p 'Chave service_role (não compartilhe a tela): ' SUPABASE_SERVICE_ROLE_KEY
export SUPABASE_SERVICE_ROLE_KEY
python3 scripts/migration/backup_storage.py /caminho/bdt-backup-2026-12-22 /caminho/storage-backup --r2-bucket NOME_DO_BUCKET_EXISTENTE
unset SUPABASE_SERVICE_ROLE_KEY
```
O argumento R2 é opcional; exige Wrangler autenticado. Confira o manifesto e
todos os erros. Baixar arquivos do Supabase ainda consome egress; limite de
pagamento/bloqueio pode impedir uma cópia. Não habilite plano pago.

## Destinos e cutover (pendentes)
- Provisionar D1 isolado; importar SQL e conferir contagens, hashes e chaves.
  O SQL é grande; se a importação remota não aceitar o tamanho, dividir em
  lotes ordenados mantendo a integridade e repetir a validação.
- Traduzir RLS, funções RPC, triggers, checks e índices específicos de
  PostgreSQL para SQL D1 e autorização no Worker. Nunca expor D1 diretamente.
- Firebase Auth: importar os usuários preservando UUID e vínculo Google;
  Discord precisa de OAuth verificado no Worker e troca por custom token
  com o UUID existente, nunca vincular exclusivamente por email.
  Sessões Supabase antigas não são migradas; será necessário login novamente.
- R2: copiar e verificar binários, preservar ACLs de arquivos privados e
  servir por Worker autorizado. Não apagar os originais.
- Adaptar web, mobile, cliente compartilhado, comunidade, progresso,
  administração, Serafina, Stripe e bot Discord. Validar acesso anônimo,
  usuário, admin, rejeição de acesso indevido e consumo de cotas gratuitas.
- Fazer snapshot incremental e sincronização final antes de trocar o tráfego;
  preservar Supabase para rollback, sem exclusão. Não publicar esta etapa
  como migração completa.

## Continuação
Consulte [STAGING.md](STAGING.md) para provisionar os serviços e rodar os novos testes de migração isolados.
