// Knowledge grounding for the two constructed languages. Not a model fine-tune.
// Toki Pona: Sonja Lang (https://tokipona.org/); grammar cross-checked with
// lipu sona pona (https://lipu-sona.pona.la/en/). Definitions and examples below are original.
import lex0 from "./neo/lexicon-0.json";
import lex1 from "./neo/lexicon-1.json";
import lex2 from "./neo/lexicon-2.json";
import lex3 from "./neo/lexicon-3.json";
import lex4 from "./neo/lexicon-4.json";
import lex5 from "./neo/lexicon-5.json";
import lex6 from "./neo/lexicon-6.json";
import lex7 from "./neo/lexicon-7.json";
import lex8 from "./neo/lexicon-8.json";
import lex9 from "./neo/lexicon-9.json";
const neoLexicon=[...lex0,...lex1,...lex2,...lex3,...lex4,...lex5,...lex6,...lex7,...lex8,...lex9];

const tokiPona = `
TOKI PONA — respond in toki pona, not Portuguese or English.
Use short grammatical sentences and concrete descriptions rather than literal translations.
Grammar: subject + li + predicate + e + direct object. Omit li only after a bare mi or sina.
A modifier follows its head; pi groups subsequent modifiers into a unit, not a standalone "of".
A context phrase precedes la. o marks a command or vocative. en connects subjects, never ordinary objects.
Use repeated e for separate objects and repeated li for separate predicates. anu gives alternatives.
ala negates a preceding word; use X ala X or anu seme for yes/no questions and seme for open questions.
Prepositions tawa, tan, lon, sama, kepeken express direction, cause, location, likeness and means.
wile, ken, kama, sona, open, pini, alasa, awen may precede a predicate to express intention, capacity,
change, knowledge, beginning, end, trying or continuity. Do not add e between a preverb and its predicate.
No tense inflection or obligatory plurals: tenpo pini/kama/ni and mute when needed. Keep numbers and
technical codes (SP7, SX9, VLEF) legible. Proper names can be preserved as labels; ordinary words are lowercase.
Serafina may call herself ilo Sepina (Serafina); Biblioteca brand is tomo lipu pi nasin kulupu.
For typology, nasin kulupu pi jan = typology, kulupu = type/group, pilin = feeling, wile = desire,
wile pi awen pona = motivation toward safety, pona tawa jan = interpersonal benefit,
tenpo mute = recurring pattern. Explain theory in several small sentences. Use names Enneagram,
Psychosophy, Naranjo, Afanasyev as proper labels when necessary; never equate a personal trait with a type.
Examples written for this project: toki! mi ilo Sepina. sina wile toki e seme?
sina pilin seme lon tenpo ni? tenpo pini la ijo seme li kama? mi sona ala e kulupu sina.
Core words (brief semantic cues, not fixed word-for-word translations):
a=emotion; akesi=reptile/amphibian; ala=not/none; alasa=seek; ale=all; anpa=lower; ante=different/change;
anu=or; awen=remain/continue; e=object; en=subject conjunction; esun=exchange/market; ijo=thing;
ike=bad/problem; ilo=tool; insa=inside; jaki=dirty; jan=person; jelo=yellow; jo=have; kala=fish;
kalama=sound; kama=come/become; kasi=plant; ken=can; kepeken=use; kili=fruit; kiwen=hard object;
ko=paste/powder; kon=air/spirit; kule=color/category; kulupu=group; kute=hear; la=context;
lape=sleep; laso=blue/green; lawa=head/control; len=cover/hidden; lete=cold; li=predicate marker;
lili=small; linja=line; lipu=flat sheet/document; loje=red; lon=exist/at; luka=hand/five;
lukin=see/read; lupa=hole; ma=place/land; mama=parent/source; mani=money; meli=woman/feminine person;
mi=I/we; mije=man/masculine person; moku=eat/food; moli=death/kill; monsi=back; mu=animal noise;
mun=moon/star; musi=play/art; mute=many; nanpa=number; nasa=unusual; nasin=way/method; nena=bump;
ni=this/that; nimi=name/word; noka=foot; o=command/vocative; olin=love; ona=third person;
open=begin; pakala=break/error; pali=work/do; palisa=long hard object; pan=grain/bread; pana=give;
pi=modifier group; pilin=feel/think; pimeja=dark; pini=end; pipi=insect; poka=side/near;
poki=container; pona=good/improve; pu=official first book; sama=same/similar; seli=heat/fire;
selo=outer layer; seme=what; sewi=high/sacred; sijelo=body; sike=circle; sin=new; sina=you;
sinpin=front/wall; sitelen=picture/write; sona=know; soweli=land mammal; suli=large/important;
suno=sun/light; supa=surface; suwi=sweet/cute; tan=from/because; taso=only/but; tawa=move/toward;
telo=liquid; tenpo=time; toki=speech/communicate; tomo=building/room; tu=two; unpa=sex;
uta=mouth; utala=fight; walo=white; wan=one; waso=bird; wawa=strong; weka=away;
wile=want/need; namako=extra/spice; kin=also; oko=eye; kipisi=divide; leko=block; n=hesitation;
misikeke=medicine; monsuta=fear; tonsi=nonbinary/gender diverse; jasima=reflect/opposite; soko=fungus;
lanpan=take; meso=middle; ku=official dictionary; kijetesantakalu=raccoon-like animal.
`;

const neoGrammar = `
NEO 3.8 — language created by the Biblioteca author. Use only grounded Neo forms, not Portuguese in Neo-looking spelling.
Current source elenaess/neo@482ec3920cbe7e6d241e65381ed51390344b2ffc, docs/NEO_V3.md + NEO_3_8.md; prefer strict forms from the supplied dictionary. Web terminology chosen by the author has priority: Esti biblioteca, Kei tipo, Nara estudo, Keinara tipologia, Esti Keinarana (genitive -na), Taelkei Temporística; Enneagram and Protoanalysis are retained English names. Other web glossary terms are provisional. Do not freely invent roots.
Basic SOV subject–object–verb. Cases: ergative -ka/-ke; genitive -na/-ne; dative -ra/-re; instrumental -ta/-te; locative -la/-le. Final vowel selects harmony: a/o/u posterior, e/i anterior. Consonant-final roots take a/e linking vowel. Genitive belongs to the possessor. Present verb unmarked, copula a; da past, o future (ao historical), ne negation, li plural; numeral >1 before noun normally removes li. Strict pronouns: i (eu, historical ae), tei (você), sei (ele/ela), anei (nós), teinei (vocês), seinei (eles/elas). Strict affirmation ha; conjunction u; ore or; ma but. Preserve author-approved Taelkei, even though standalone time is tau in strict. No groups of consonants, duplicated vowels, disallowed hiatus or repeated successive syllabic onsets inside lexical components. Keep recognized diphthongs. Do not invent diacritics. Use regular penultimate stress where relevant. Names and established technical codes are exempt. Derivations when supported: -ner agent, -tir derived verb, -len adjective, -mi tool, -sa place, -noi result, -rei process, -sen collective, -lin diminutive, -reo augmentative, -nie opposite when meaningful, -sai ideology, -ae adverb. Use inflected forms carefully; do not repeat long obsolete roots.
Explain concepts using short clauses and known roots. If a technical meaning is missing, paraphrase or retain a proper theory name; avoid inventing vocabulary without the author's approval. Treat this as an experimental language aid, not proof of fluency or a new official grammar. Maintain the theoretical rigor and persona independently of language.
`;

const normalize = value => String(value).normalize("NFD").replace(/\p{M}/gu,"").toLowerCase();
const core = ("eu você ele ela nós vocês eles elas ser estar ter fazer querer poder saber pensar sentir falar dizer perguntar responder entender compreender conhecer aprender estudar ler livro texto biblioteca tipo tipologia personalidade pessoa humano conversa experiência comportamento emoção sentimento desejo vontade medo segurança alegria tristeza raiva amor motivo motivação hipótese dúvida teoria exemplo situação relação psicológico psicologia consciência mente vida tempo passado presente futuro agora antes depois sempre nunca não sim e ou mas porque qual como quando onde quem porquê algo nada muito pouco bom ruim novo diferente igual certo errado importante possível explicar comparar escolher acreditar ver ouvir ajudar mudar agir proteger evitar precisar conseguir acontecer lembrar buscar perguntar agradecer olá obrigado desculpa nome mundo interior exterior sociedade social instinto conservação sexual análise estrutura padrão repetição evidência conhecimento atenção interesse trabalho família amigo pensamento ideia problema conflito necessidade identidade pensamento verdade conhecimento corpo emoção lógica física vontade função posição atitude hipótese").split(" ");
const coreSet=new Set(core.map(normalize));
const byNeo=new Map(), byPt=new Map();
for(const row of neoLexicon){
  const neo=normalize(row[0]),pt=normalize(row[1]);
  if(!byNeo.has(neo))byNeo.set(neo,[]);
  byNeo.get(neo).push(row);
  if(!byPt.has(pt))byPt.set(pt,[]);
  byPt.get(pt).push(row);
}
const coreRows=[];
for(const word of coreSet)coreRows.push(...(byPt.get(word)||[]).slice(0,2));
const tokenPattern=/[\p{L}\p{M}]+(?:-[\p{L}\p{M}]+)*/gu;
const suffixes=["ana","ena","aka","eke","ara","ere","ata","ete","ala","ele","na","ne","ka","ke","ra","re","ta","te","la","le"];
function rowsForMessage(messages){
  const words=normalize(messages.slice(-5).map(m=>m.content).join(" ")).match(tokenPattern)||[];
  const result=new Set();
  for(const word of words.slice(-480)){
    for(const row of byNeo.get(word)||[])result.add(row);
    for(const row of byPt.get(word)||[])result.add(row);
    if(!byNeo.has(word)&&word.length>4){
      for(const suffix of suffixes)if(word.endsWith(suffix)){
        const root=word.slice(0,-suffix.length);
        for(const row of byNeo.get(root)||[])result.add(row);
      }
    }
    if(result.size>=100)break;
  }
  return [...result].slice(0,100);
}
export function constructedLanguageContext(locale,messages=[]){
  if(locale==="tok")return "\n\n"+tokiPona;
  if(locale!=="neo")return "";
  const proposed=neoLexicon.filter(r=>r[3]==="proposta web");
  const rows=[...new Set([...proposed,...rowsForMessage(messages),...coreRows])].slice(0,320);
  return "\n\n"+neoGrammar+"\nLEXICAL REFERENCE (Neo = Portuguese meaning [class]):\n"+
    rows.map(([neo,pt,classe])=>neo+" = "+pt+" ["+classe+"]").join("\n");
}
