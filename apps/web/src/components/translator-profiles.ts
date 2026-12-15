export type TranslatorProfile = {
  name: string;
  role: "Tradutor" | "Tradutora";
  bio: string;
  tag: string;
  tone: "rose" | "amber" | "blue" | "green";
  avatar: string | null;
  project: "ocarina" | null;
};

// Avatars can be assigned here once the approved photos are available.
export const translatorProfiles: Record<string, TranslatorProfile> = {
  elena: {
    name: "Elena",
    role: "Tradutora",
    bio: "Tradutora de arquivos gerais, especializada em Neurotype e Temporística. Ela adora coelhinhos.",
    tag: "SP1 SLI",
    tone: "rose",
    avatar: null,
    project: "ocarina",
  },
  horus: {
    name: "Horus",
    role: "Tradutor",
    bio: "Tradutor de arquivos de Sociônica e Jung, quando o assunto é performar, ele é o melhor.",
    tag: "SP3 ESE",
    tone: "amber",
    avatar: null,
    project: null,
  },
  victor: {
    name: "Victor",
    role: "Tradutor",
    bio: "Tradutor de arquivos de Eneagrama, ele é tudo, Siri, Guaxinim, ET, Gatos, Horizontes, Montanhas, Universos...",
    tag: "SP7 ILE",
    tone: "blue",
    avatar: null,
    project: "ocarina",
  },
  luisa: {
    name: "Luísa",
    role: "Tradutora",
    bio: "Tradutora de arquivos gerais, com especialidade em Eneagrama e Protoanálise, seu vício em shoujo é de assustar.",
    tag: "SP2 ESI",
    tone: "green",
    avatar: null,
    project: null,
  },
};

export function findKnownTranslator(translators: readonly string[] | string | null | undefined): TranslatorProfile | null {
  const names = typeof translators === "string" ? [translators] : translators ?? [];
  for (const name of names) {
    const key = name.trim().normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
    if (Object.prototype.hasOwnProperty.call(translatorProfiles, key)) return translatorProfiles[key];
  }
  return null;
}
