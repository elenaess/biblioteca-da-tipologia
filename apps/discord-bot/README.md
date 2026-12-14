# Biblioteca da Tipologia — Bot do Discord

Aplicativo independente do site e do app móvel. Lê somente livros publicados de **eneagrama** que tenham uma leitura rápida Markdown ou TXT pronta. Consulta as tabelas existentes com a chave pública do Supabase e RLS; não grava nada na Biblioteca.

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

Todos são restritos a quem tem Gerenciar Servidor no servidor configurado. O bot é dedicado e substitui os comandos de aplicação dessa mesma aplicação no servidor ao iniciar.

- /biblioteca: lista os livros em arquivo privado.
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
