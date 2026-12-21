# Serafina: Neo e toki pona

A seleção desses idiomas na interface web envia a preferência a /api/morgana.
Groq, Gemini e Workers AI recebem o guia linguístico e as referências a cada
solicitação. Não se trata de treinamento dos pesos dos modelos.

## Neo 3.8
Fonte: [elenaess/neo](https://github.com/elenaess/neo/tree/482ec3920cbe7e6d241e65381ed51390344b2ffc),
motor src/engine/neoV3.js e documentação NEO_V3.md / NEO_3_8.md.
A exportação contém 14.182 registros após normalização estrita e inclusão do
glossário web. Prioriza Esti, Kei, Nara, Keinara, Esti Keinarana, Taelkei,
Enneagram e Protoanalysis, conforme as escolhas do autor.
Outras propostas web continuam provisórias. A seleção recupera entradas por
palavras do diálogo, terminações de caso e vocabulário básico e de tipologia.
Para regenerar a partir do checkout da revisão indicada, na raiz:
`node scripts/export-neo-serafina.cjs /caminho/para/neo`.

## toki pona
Guia de gramática, glossário e exemplos originais, baseados na língua de Sonja
Lang ([tokipona.org](https://tokipona.org/)) e no curso
[lipu sona pona](https://lipu-sona.pona.la/en/). Conceitos de tipologia são
explicados em frases simples, preservando nomes técnicos e códigos.

## Limitações
A fluência não é garantida: o modelo pode errar mesmo com as referências.
A voz Gemini recebe instruções de pronúncia, mas é experimental. Não se usa
Fish nem uma voz local portuguesa como substituto. O ditado fica indisponível
para os dois idiomas por falta de reconhecimento confiável.
Não há alteração no banco, livros, publicações nem APK.
