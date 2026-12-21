# Serafina: Neo e toki pona

Ao selecionar Neo ou toki pona na interface web, o cliente envia o idioma ao endpoint
/api/morgana. As instruções e a base linguística acompanham a solicitação nos três
provedores (Groq, Gemini e Workers AI). Nenhum treinamento de pesos é realizado.

## Neo 3.8
Fonte do léxico: [elenaess/neo](https://github.com/elenaess/neo/tree/482ec3920cbe7e6d241e65381ed51390344b2ffc),
motor src/engine/neoV3.js, documentação em docs/NEO_V3.md e docs/NEO_3_8.md.
A exportação contém 14.182 registros, após normalização estrita e inclusão do
glossário web. Inclui as escolhas do autor Esti, Kei, Nara, Keinara, Esti Keinarana,
Taelkei, Enneagram e Protoanalysis. As outras propostas web continuam provisórias.
A seleção de contexto recupera entradas por palavras do diálogo e terminações
de caso, além do vocabulário básico e de tipologia. Para regenerar com o
checkout da revisão indicada, execute na raiz:
`node scripts/export-neo-serafina.cjs /caminho/para/neo`.

## toki pona
Guia de gramática e glossário com explicações e exemplos originais, baseados
na língua de Sonja Lang ([tokipona.org](https://tokipona.org/)) e no curso
[lipu sona pona](https://lipu-sona.pona.la/en/). Conceitos de tipologia são
explicados em frases simples; os nomes técnicos e códigos podem ser preservados.

## Limitações
O modelo pode errar apesar das referências. O recurso é experimental. A voz
Gemini recebe orientações de pronúncia; não existe garantia de pronúncia correta.
Não se usa voz Fish nem voz local portuguesa como substituto nesses idiomas.
O ditado fica indisponível para ambos por falta de reconhecimento confiável.
Não há alteração no banco, conteúdo dos usuários, livros ou APK.

## Revisão de respostas e voz Neo
O contexto dá prioridade a termos de comparação tipológica, exemplos conferidos
no motor e formas pronominais reais. Comparações pedidas pelo usuário solicitam
5–9 frases completas, em vez de limitar a resposta a poucas palavras. Uma
revisão opcional de uma única inferência é acionada quando aparecem termos
estrangeiros recorrentes ou uma comparação fica curta demais. A revisão não é
um parser completo; a substituição final se limita a entradas inequívocas do
glossário.

O adaptador de voz usa a implementação do motor
`src/engine/phonology.js` (mesma revisão indicada acima, convertido para ESM).
Converte algarismos em numerais Neo, compõe cardinais até 9999 (acima disso, ou
zeros à esquerda, lê dígito por dígito), e expande os códigos SP/SO/SX, E e as
posições da Psicossofia para termos Neo no áudio. As siglas e algarismos são
preservados na resposta escrita. A voz recebe também o IPA e a sílaba tônica
calculados pelo motor, sem ler essas anotações. A pronúncia das siglas expandidas
é uma escolha do adaptador, não uma nova regra oficial do Neo.

A voz utilizada continua sendo Gemini TTS, com instruções fonéticas
determinísticas: não houve treinamento de um vocoder exclusivo do Neo.
A aderência acústica precisa ser verificada com gravações reais; testes
automatizados verificam o texto e as anotações enviados ao serviço.
