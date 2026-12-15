export type TranslatorProfile = {
  name: string;
  role: "Tradutor" | "Tradutora";
  bio: string;
  tag: string;
  tone: "rose" | "amber" | "blue" | "green";
  avatar: string | null;
  project: "ocarina" | "luisa" | null;
};

// Original portraits supplied by the library curators.
export const translatorProfiles: Record<string, TranslatorProfile> = {
  elena: {
    name: "Elena",
    role: "Tradutora",
    bio: "Tradutora de arquivos gerais, especializada em Neurotype e Temporística. Ela adora coelhinhos.",
    tag: "SP1 SLI",
    tone: "rose",
    avatar: "/translators/elena.webp",
    project: "ocarina",
  },
  horus: {
    name: "Horus",
    role: "Tradutor",
    bio: "Tradutor de arquivos de Sociônica e Jung, quando o assunto é performar, ele é o melhor.",
    tag: "SP3 ESE",
    tone: "amber",
    avatar: "/translators/horus.webp",
    project: null,
  },
  victor: {
    name: "Victor",
    role: "Tradutor",
    bio: "Tradutor de arquivos de Eneagrama, ele é tudo, Siri, Guaxinim, ET, Gatos, Horizontes, Montanhas, Universos...",
    tag: "SP7 ILE",
    tone: "blue",
    avatar: "/translators/victor.webp",
    project: "ocarina",
  },
  luisa: {
    name: "Luísa",
    role: "Tradutora",
    bio: "Tradutora de arquivos gerais, com especialidade em Eneagrama e Protoanálise, seu vício em shoujo é de assustar.",
    tag: "SP2 ESI",
    tone: "green",
    avatar: "/translators/luisa.webp",
    project: "luisa",
  },
};

export function findKnownTranslator(translators: readonly string[] | string | null | undefined): TranslatorProfile | null {
  const names = typeof translators === "string" ? [translators] : translators ?? [];
  for (const name of names) {
    const key = name.trim().normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
    const canonical = key === "babs" ? "luisa" : key;
    if (Object.prototype.hasOwnProperty.call(translatorProfiles, canonical)) return translatorProfiles[canonical];
  }
  return null;
}
