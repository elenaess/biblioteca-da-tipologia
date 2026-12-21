# Neo 3.8 — localização web experimental
- Idioma interno: `neo`; HTML: `art-x-neo`; preferência: `bdt.locale.v1`. O APK continua com PT, EN e ES; nenhum arquivo do app Android, versão, release ou livro foi alterado.
- Fonte: motor e dicionário Neo 3.8 de [elenaess/neo@482ec39](https://github.com/elenaess/neo/tree/482ec39). O catálogo estático `packages/domain/src/i18n/neo.ts` cobre todas as chaves PT/EN/ES e não recorre ao português para uma chave ausente. Não depende de tradução automática em tempo real.
- `neo-web-lexicon.json` registra as propostas lexicais usadas nesta interface, seus significados, classes e origem. Foram consultadas as raízes e o inventário de aliases; as propostas iniciais passam pelo filtro fonotático do motor strict. A criação de palavras foi autorizada especificamente para a Biblioteca; nenhuma base canônica do Neo foi alterada. As raízes Esti, Kei e Nara e os empréstimos Enneagram e Protoanalysis foram solicitados pelo autor; veja o glossário atualizado. A tradução e a gramática das frases ainda exigem curadoria humana: a cobertura de chaves não prova fluência ou exatidão semântica.
- UI: biblioteca, ficha e leitor, comunidade, perfil, conta, Serafina, apoio, administração, telas legais e download web. Datas Gregorianas são mostradas como DD/MM/AAAA ou dia + mês numerado em Neo + ano. Metadados livres de edição/data permanecem originais.
- Nomes próprios, códigos técnicos (PDF, APK, Pix etc.), títulos, conteúdo editorial, publicações, comentários, documentos legais originais, histórico e respostas da Serafina continuam intactos. As telas legais indicam que o documento oficial está em PT. Sugestões de conversa mostram rótulos Neo e mantêm prompts PT; modelo, ditado e voz ainda trabalham em PT.
- O login Google em Neo usa o botão local traduzido e o fallback OAuth existente; os próprios serviços Google/Discord, Stripe e Drive não oferecem Neo. Valores BRL preservam seu formato e a ordenação de livros continua priorizando PT, sem ocultar outros idiomas.
- Para revisar traduções, preserve os parâmetros e códigos técnicos. Edite o catálogo e, para novas palavras, registre conceito, classe e composição no glossário.
## Prévia Cloudflare Pages
No worktree isolado da branch, sem tocar em `main` ou na instalação do bot:
```sh
cd ~/biblioteca-neo
git pull --ff-only origin feature/neo-i18n
npm ci
npm test
npm run typecheck
npm run build
npx wrangler pages deploy dist --project-name=bibliotecadatipologia --branch=feature-neo-i18n
```
Use a URL de prévia retornada pelo Wrangler. A execução real depende da sessão Cloudflare autorizada. Não use o alias de produção nem faça merge sem revisão linguística.
