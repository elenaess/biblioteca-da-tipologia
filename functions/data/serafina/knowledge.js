import references from "./referencias-serafina.json" with { type: "json" };

function normalize(value) {
  return String(value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

export function referenceContext(messages) {
  const recent = messages.slice(-6)
    .map(m => typeof m.content === "string" ? m.content : "")
    .join(" ");

  const text = normalize(recent);
  const types = new Set();

  for (const match of text.matchAll(/\b(sp|so|sx)\s*([1-9])\b/g)) {
    types.add((match[1] + match[2]).toUpperCase());
  }

  const patterns = [
    ["SP", "conservacao|autoconservacao|auto conservacao"],
    ["SO", "social"],
    ["SX", "sexual"]
  ];

  for (const [prefix, pattern] of patterns) {
    for (let n = 1; n <= 9; n++) {
      const regex = new RegExp(
        "\\b(?:(?:e|eneatipo)?\\s*" + n +
        "\\s+(?:" + pattern + ")|(?:" +
        pattern + ")\\s+(?:e|eneatipo)?\\s*" +
        n + ")\\b"
      );
      if (regex.test(text)) types.add(prefix + n);
    }
  }

  const named = references.filter(r => {
    const name = normalize(r.nome);
    return name && (" " + text + " ").includes(" " + name + " ");
  });

  const related = references.filter(r =>
    types.has(r.subtipo)
  );

  const selected = [...new Set([...named, ...related])]
    .slice(0, 60);

  const rules = `
REFERÊNCIAS TIPOLÓGICAS DA CURADORIA:
As classificações fornecidas pela Biblioteca são referências
interpretativas, não diagnósticos ou fatos comprovados.
Priorize essas referências ao apresentar exemplos.
Não invente citações, cenas ou justificativas biográficas.
Não atribua estas classificações a Naranjo ou outros autores.
Fernando Pessoa é SP5 nesta curadoria.
Se não houver referência disponível, não invente uma
classificação oficial da Biblioteca.
`;

  if (!selected.length) return "\n\n" + rules;

  return "\n\n" + rules + "\n" +
    selected.map(r =>
      `${r.nome} — ${r.subtipo}` +
      (r.obra ? ` (${r.obra})` : "") +
      (r.categoria ? ` [${r.categoria}]` : "")
    ).join("\n");
}
