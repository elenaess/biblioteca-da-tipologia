# i18n Neo (prévia do site)

- Idioma interno: `neo`; atributo HTML: `art-x-neo`; preferências do site: `bdt.locale.v1`.
- O app Android continua com as três opções existentes (PT, EN e ES). A configuração exclusiva do site está em `apps/web/src/i18n/LocaleContext.tsx`.
- A tradução experimental usa como fonte o motor e o vocabulário Neo 3.8 no commit [482ec39](https://github.com/elenaess/neo/tree/482ec39) da revisão `feat/neo-37-fluidez`. Não depende de API ou tradutor em tempo real.
- `packages/domain/src/i18n/catalogs.ts` contém os textos originais PT, EN e ES; `packages/domain/src/i18n/neo.ts` é o catálogo estático editável do Neo. As frases bloqueadas pela análise do motor ou que ainda não têm tradução confiável retornam em português. As traduções restantes são provisórias, não uma declaração de aprovação gramatical pelo projeto Neo.
- Marcas, nomes e termos de tipologia podem aparecer na grafia original. Títulos, texto dos livros, comentários, política legal oficial, históricos e respostas da Serafina não são traduzidos. A interface da Serafina é independente do modelo e do motor de áudio, que continuam com o comportamento anterior em português. Os botões de sugestões exibem o rótulo traduzido, mas preenchem o prompt em português.
- Para evitar problemas com serviços externos, a formatação de datas e moeda e o Google/Stripe usam PT-BR quando Neo está selecionado. A prioridade de livros também permanece em português, sem esconder outros idiomas.
- Para acrescentar ou corrigir uma tradução Neo, edite somente a chave correspondente em `neo.ts`, preservando parâmetros como `{name}`, `{count}` e `{progress}`. Os testes cobrem a integridade das chaves, parâmetros, troca de idioma e exclusividade do seletor web.
