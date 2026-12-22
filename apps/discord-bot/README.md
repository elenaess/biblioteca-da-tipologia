# Biblioteca da Tipologia — Bot do Discord

Aplicativo independente do site e do app móvel. Lê livros publicados de qualquer tema que tenham uma leitura rápida Markdown ou TXT pronta. Consulta as tabelas existentes com a chave pública do Supabase e RLS; não grava nada na Biblioteca.

## Instalação (Node.js 22.12+)

1. Crie uma aplicação exclusiva no [Discord Developer Portal](https://discord.com/developers/applications), em New Application. Na aba Bot, gere o token e guarde-o localmente.
2. Na aba Installation (Guild Install), configure os escopos bot e applications.commands e as permissões View Channel, Send Messages, Read Message History, Attach Files. Não é necessário Administrator nem Message Content Intent. Convide a aplicação para o servidor.
3. Ative o modo desenvolvedor no Discord, copie o ID do servidor e, se desejar, dos canais permitidos.
4. Na raiz do repositório, execute:

    cd apps/discord-bot
    npm install --workspaces=false
    cp .env.example .env
    npm test

5. Edite .env, preenchendo DISCORD_TOKEN e DISCORD_GUILD_ID. A URL e a chave pública já estão preenchidas. DISCORD_CHANNEL_IDS é opcional, mas recomendável. Não use service_role ou sb_secret. Nunca envie o token ao GitHub, Discord ou chat.
6. Execute:

    npm start

No Termux, instale git e nodejs-lts com pkg, clone o repositório e siga os passos acima. O bot só funciona enquanto o processo estiver rodando. Para operação contínua, use um servidor Node com volume persistente para BOT_DATA_DIR. Execute uma única instância; não compartilhe esse diretório entre processos.

## Comandos

Os comandos administrativos são restritos a quem tem Gerenciar Servidor no servidor configurado. O bot é dedicado e substitui os comandos de aplicação dessa mesma aplicação no servidor ao iniciar.

- /biblioteca: lista os livros de todos os temas em arquivo privado.
- /buscar livro: lista os capítulos.
- /visualizar livro [capitulo]: mostra a primeira mensagem e anexa uma prévia completa com as divisões.
- /publicar livro [capitulo] confirmar: verdadeiro: publica no canal atual. Omitir capítulo publica o livro inteiro.
- /status: estado, total e progresso.
- /pausar e /retomar: interrompe e continua a fila.
- /sincronizar: detecta nova revisão. Não apaga nem republica automaticamente; visualize, desfaça e publique novamente se desejar.
- /desfazer confirmar: verdadeiro: apaga somente IDs registrados da publicação daquele canal.
- /resolver resultado [mensagem]: em caso de envio incerto após falha, confira o canal; se já foi enviado, copie o ID da mensagem. Se não foi, indique isso explicitamente para permitir retomada.

## Estética e limites

Título do livro em bloco monoespaçado, caixa alta. Cabeçalhos, subtítulos, negritos, itálicos, citações e listas são convertidos do HTML sem IA. Cada mensagem tem até 1950 unidades UTF-16, margem para o limite Discord de 2000. O envio é sequencial, com pausa de 900 ms entre mensagens e tratamento de rate limits pelo discord.js. Menções automáticas e previews de links são desativados nas mensagens públicas.

Tabelas são exibidas por linha; imagens são representadas pelo texto alternativo quando presente, sem republicar imagens. Links HTTP(S) são preservados como texto. CSS, cores, alinhamentos e recursos HTML sem equivalente nativo não são reproduzidos. Não é uma conversão visual idêntica ao leitor do site.

O estado fica em data/jobs.json (ou BOT_DATA_DIR). Há uma publicação registrada por canal, inclusive após concluir; use canais separados ou desfaça antes de substituir. O bot não publica nada automaticamente. Após reinício, a fila fica pausada; retome manualmente. Em falhas ambíguas, o nonce protege contra duplicatas por um período curto; depois disso o bot exige reconciliação explícita. Não apague o estado local se precisar retomar ou desfazer.

Publique apenas obras e traduções para as quais tenha autorização de distribuição. Uma leitura disponível no site não implica licença de republicação.

## Organização automática do servidor

Dê ao bot também a permissão **Gerenciar canais** (Manage Channels), e ao administrador que executará o comando. Não é necessário conceder Administrator. Deixe DISCORD_CHANNEL_IDS vazio para permitir a criação de canais novos. O comando atua apenas no servidor DISCORD_GUILD_ID.

- /organizar livro: gera prévia privada com categorias, canais e quantidade de mensagens, sem criar nada.
- /organizar livro confirmar: verdadeiro publicar: falso: cria somente a estrutura.
- /organizar livro confirmar: verdadeiro: cria a estrutura e publica as seções na ordem do índice. Confirme somente quando tiver autorização de distribuição.

E1 a E9 ficam em categorias gerais E1 etc. e SP1/SX1/SO1 etc. Os nomes dos canais são abreviados a partir do índice real. Dramatis Personae usa uma única categoria com os 27 subtipos. Não cria subtipos ou temas sem fonte. As continuações técnicas do leitor ficam na mesma seção e não viram canais separados. O título completo é mostrado no início da seção.

Não renomeia, exclui nem adota categorias preexistentes sem identificação. Os tópicos dos canais criados contêm uma marca de origem; não a remova. Se a criação falhar depois de criar uma categoria vazia e antes de criar seu primeiro canal, renomeie a categoria vazia antes de repetir o comando. Repetir o comando confirmado reutiliza canais identificados e não reenvia publicações concluídas na mesma revisão. Se a publicação tiver mudado de revisão, /desfazer no canal correspondente antes de publicar novamente. Em caso de envio incerto, use /resolver. Se interrompido, execute o comando novamente depois de resolver o problema. A execução longa registra progresso no terminal e em /status; o aviso privado final pode expirar. Canais novos herdam as permissões padrão do servidor/categoria; não são bloqueados para leitura automaticamente. A estrutura pode ser criada num servidor de testes primeiro.

## Editar uma leitura já publicada

Depois de concluir a publicação, pressione a mensagem do bot e escolha Apps > Editar texto da Biblioteca. Alternativamente, copie o link da mensagem e use /editar mensagem: link no mesmo canal. O editor abre o Markdown atual preenchido, com limite de 1950 caracteres. Envie para alterar a mesma mensagem, mantendo o ID e a posição. Não cria, remove ou republica mensagens. Só administradores autorizados podem editar mensagens registradas do próprio bot. Preserve o diretório data e não execute /desfazer nem /organizar para editar. As versões originais permanecem em jobs.json e as edições são registradas em manualEdits para comparação posterior. A exportação de relatório ainda não está implementada.

## Assinaturas de citações

O formatador une a assinatura isolada em caixa alta à citação anterior no mesmo bloco, preservando ênfases e reservando espaço para o autor na última mensagem. Para publicações existentes, use /corrigir-citacoes livro: (selecione o livro) sem confirmar para contar as alterações, ou com confirmar: verdadeiro para editar as mensagens no lugar. O comando usa o texto atual do Discord, preserva as demais edições manuais e não cria nem apaga mensagens. Só corrige pares inequívocos dentro da mesma mensagem, com aspas de fechamento e assinatura em caixa alta. Pares em mensagens diferentes ou ambíguos permanecem intactos para revisão manual. Não apague data/jobs.json. O resultado é registrado no terminal; o aviso privado pode expirar em execuções longas.

## Modelo editorial unificado

A regra comum do formatador vale para todos os livros que passam pelo bot: assinatura junto da citação, travessão único, listas romanas/alfabéticas/numéricas com marcadores separados, remoção de prefixos editoriais Liber/Livro I etc. quando seguidos do título real. Não altera os arquivos originais ou o Supabase. Não renumera sequências ambíguas.

1. /corrigir-formatacao livro: (selecione o E1) sem confirmar = prévia. Com confirmar: verdadeiro = corrige mensagens existentes no lugar. /corrigir-citacoes é um alias. Une também assinaturas em mensagens consecutivas se a anterior tiver espaço e a seguinte não ficar vazia; casos inseguros ficam para revisão. Mantém IDs, canais e demais edições. Evite editar o livro manualmente durante a correção.
2. /salvar-modelo livro: (E1) [preferencias: texto] = salva snapshot local data/modelo-<id>.json e anexa relatório privado; pode substituir snapshot anterior. A captura inclui a estrutura atual, nomes, ordem, mensagens originais do jobs.json, texto atual do Discord e métricas de estilo. Não altera o livro nem cria mensagens públicas.
3. /verificar-modelo livro: (E1) = exporta comparação com as publicações originais, os nomes previstos no índice e o último snapshot salvo (se houver), além de avisos. O relatório fica em data/relatorio-<id>.json e é anexado em resposta privada (compactado em .json.gz se grande). Envie o relatório ao ChatGPT para interpretar as preferências e aplicar os padrões aos próximos livros. A captura não lê mensagens de outros usuários; os canais adicionais nas categorias do livro aparecem como metadados, não como conteúdo. O modelo salvo não é aplicado automaticamente aos nomes ou estilos inferidos: essas regras precisam de revisão a partir do relatório. Preserve o diretório data.

## Limpeza da estrutura criada pelo bot

Execute /limpar-biblioteca em #geral ou outro canal não criado pelo organizador. Confira a lista privada; depois execute /limpar-biblioteca confirmar: verdadeiro em até 10 minutos, pelo mesmo administrador. A exclusão de um canal é irreversível e apaga todas as mensagens nele, inclusive eventuais mensagens de terceiros. Não executa exclusão no site ou no Supabase. A estrutura futura é registrada por ID em data/estrutura-criada.json. Para estruturas antigas, canais com marca de origem válida são identificados, e categorias com nome editorial esperado e apenas canais marcados são inferidas e explicitadas na prévia. Categorias com canais não identificados, categorias antigas vazias e canais manuais não marcados são preservados. A confirmação é recusada se a lista mudou. O bot e o usuário precisam de Gerenciar canais; o usuário também precisa de Gerenciar servidor. Um arquivo limpeza-*.json guarda o estado local dos jobs antes da exclusão (não é backup integral do Discord); modelos e relatórios existentes são mantidos. Salve/exporte o modelo antes de limpar. A limpeza não restaura nem republica conteúdo.

A nomenclatura aprendida do relatório E1 abrevia mensagem do editor, prólogo e título principal para o nome do tema quando explícito; remove o marcador editorial {DISCLAIMER} dos títulos. O relatório E1 indicava 118 correções automáticas, duas edições manuais e três renomeações. Nenhuma preferência adicional de destaque foi inferida sem evidência.

## Outros sistemas tipológicos

O catálogo inclui todos os livros publicados com leitura rápida MD/TXT pronta, sem filtro de tema. A Sintaxe do Amor tem sete categorias: Psicossofia, Emoção, Lógica, Física, Vontade, Psicotipos e Relações interpessoais. Os canais de funções usam 1e–4e, 1l–4l, 1f–4f, 1v–4v; os psicotipos usam os códigos do índice original, em minúsculas no Discord. Créditos e introduções são preservados. A natureza dual do homem e demais livros sem layout especializado usam uma categoria com o título do livro e canais para as seções principais, mantendo subtítulos internos. TXT sem índice usa os capítulos existentes, divididos em categorias de até 50 canais. As proteções de publicação e limpeza permanecem; novos canais e categorias são registrados por ID. Use /organizar sem confirmar para conferir a estrutura antes de publicar.

## Dramatis Personae — categoria única

A organização usa 30 canais: prefácio, introdução, índice e os 27 subtipos. A ordem começa por 9, 8, 1 (modelo do servidor), seguida de 2, 3, 4, 5, 6, 7; dentro de cada tipo, SP, SX e SO. O prefácio inclui os créditos originais; a introdução reúne as seções gerais e comparativas; o índice editorial gerado lista os canais e preserva os textos finais, bibliografia e notas. Os canais de subtipo mantêm os títulos completos no conteúdo. Nenhuma passagem textual é descartada pelo agrupamento. Se houver canais marcados de Dramatis em outras categorias, a organização é recusada para evitar duplicação: exporte as edições e remova apenas a estrutura antiga antes de republicar. A limpeza geral apaga também outros livros gerenciados, portanto não a utilize sem conferir a prévia.

## Remover apenas um livro

Em um canal fora da estrutura do livro, como #geral, execute /apagar-livro livro: (selecione o livro). Confira a prévia e, em até dez minutos, repita /apagar-livro com o mesmo livro e confirmar: verdadeiro. A confirmação é independente da limpeza geral e de outros livros. Apaga somente canais identificados como pertencentes ao livro escolhido e suas categorias exclusivas; categorias compartilhadas, canais manuais e categorias antigas vazias sem identificação são preservados. Todas as mensagens dos canais excluídos são removidas irreversivelmente. O site, o Supabase e os modelos salvos não são alterados. Depois da limpeza bem-sucedida, use /organizar com o livro escolhido e confirmar: verdadeiro para publicar a revisão disponível no catálogo.

## Tipos, ordem e seleção de leituras

As categorias gerais E1 a E9 usam a paixão do tipo, apresentação, prólogo, introdução, equivalências acadêmicas, notas e referências e bibliografia, nessa ordem. Notas de tradução aparecem quando identificadas no índice, inclusive como posfácio do tradutor. Se faltar uma seção, o canal fica reservado e vazio. Em novas publicações, títulos adicionais ficam agrupados com seus textos. SP, SX e SO seguem o conteúdo disponível.

- Use /reorganizar num canal comum. Confira o arquivo privado. Repita com confirmar verdadeiro em até dez minutos. A categoria Dramatis Personae vai para o fim com os filhos. Só são padronizados os canais gerais marcados dos livros identificados. Canais manuais e subtipos são preservados. Versões incompatíveis ficam de fora. A confirmação exclui permanentemente os canais excedentes listados e todas as suas mensagens, inclusive intervenções manuais. Não transfere nem republica mensagens antigas. Exporte o que quiser preservar antes de confirmar. Novas seções vazias podem ser preenchidas com /organizar quando houver conteúdo disponível.
- Execute /filtro em um canal público fora dos canais de leitura. O bot e o administrador precisam de Gerenciar cargos e Gerenciar canais, além das permissões normais de publicação. Mantenha o cargo do bot acima dos nove cargos Biblioteca · E1 a E9. São cargos exclusivos, sem privilégios de servidor. Não lhes conceda outras permissões. Preserve o arquivo filtro-<servidor>.json no diretório de dados.
- Cada leitor abre o menu, marca todas as opções que deseja manter ou usa Mostrar todos ou Limpar seleção. Os cargos não relacionados permanecem. O menu é privado, os cargos podem ser visíveis no perfil. Sem seleção, as leituras filtradas ficam ocultas. Administradores e pessoas com permissões explícitas adicionais podem continuar a vê-las.
- O filtro atua nos canais de leitura marcados em E, SP, SX e SO e nos 27 canais de subtipo de Dramatis. Prefácio, introdução e índice de Dramatis continuam comuns. Canais privados preexistentes são preservados. O comando exibe as exceções. Repetir /filtro no mesmo canal atualiza o painel. Com o filtro ativo, /organizar atualiza as permissões antes do envio, e /reorganizar as revisa após a mudança.

## Imagens de piadas e charges

Use /charges para conferir os destinos e /charges confirmar: verdadeiro para enviar as imagens ao fim de cada canal organizado de piadas e charges. A opção livro limita o envio a um eneatipo. Sem ela, o comando percorre todos os volumes de eneatipos disponíveis no catálogo com canais marcados. As imagens precisam estar na leitura rápida. O comando não extrai arquivos do PDF.

O bot precisa de Ver canal, Ler histórico de mensagens, Enviar mensagens, Anexar arquivos e, para URLs HTTPS, Inserir links. O envio usa anexos para imagens embutidas e embeds para URLs. Não altera o texto existente. Ao repetir, o bot procura no histórico seus anexos de mesmo conteúdo ou embeds da mesma URL e pula os já encontrados. Confira o relatório privado para identificar fontes ausentes ou canais com erro. Quando existe um registro local da publicação, /desfazer também remove os anexos registrados por /charges.


## Substituição pontual do E7 pelo Termux/Debian

O script `scripts/replace-e7.mjs` busca a leitura Markdown vigente de **Eneatipo 7 - Gula** (ID verificado), prepara a estrutura E7/SP7/SX7/SO7 e exige um único cargo existente chamado E7. Ele não cria cargos, nem atribui cargos a membros, nem envia imagens. Categorias/canais com marcações incompatíveis ou canais manuais bloqueiam a exclusão.

Na raiz de `apps/discord-bot`, use o mesmo `.env` configurado para o servidor e chave pública do Supabase, com `DISCORD_CHANNEL_IDS` vazio:

```bash
npm install
node --env-file=.env scripts/replace-e7.mjs
node --env-file=.env scripts/replace-e7.mjs --apply
```

O primeiro comando do script é somente prévia. Confira servidor, revisão, cargo e canais listados; a confirmação vale por 30 minutos e exige que o plano e a revisão não tenham mudado. A exclusão é irreversível e inclui todas as mensagens e imagens antigas nos canais listados. A publicação cria canais privados para o cargo E7 e o bot (administradores continuam com acesso), ordena os capítulos e reposiciona somente categorias de leitura marcadas em ordem numérica E/SP/SX/SO, com Dramatis Personae no fim. Não altera o conteúdo, os nomes ou os cargos dos demais livros. Categorias manuais preservam sua ordem relativa.

Não rode outros comandos de publicação ou reorganização durante a operação. Os registros da publicação via terminal são mantidos no diretório local `$BOT_DATA_DIR/replace-e7-<guild-id>` (por padrão, `./data/replace-e7-<guild-id>`), separados dos dados do bot hospedado. Preserve esse diretório. O registro de limpeza não é um backup restaurável das mensagens antigas.

Se a conexão cair **depois que todos os novos canais foram criados**, tente `node --env-file=.env scripts/replace-e7.mjs --resume`: ele verifica o índice, permissões, revisão e os registros locais, e só retoma publicações pendentes. Se houver envio incerto antigo ou estrutura parcial, interrompe sem reenviar; confira os logs. Caso seja necessário reconstruir, gere nova prévia. Se o processo foi morto abruptamente, confira se ele realmente terminou antes de remover o arquivo `operation.lock` no diretório local informado.
