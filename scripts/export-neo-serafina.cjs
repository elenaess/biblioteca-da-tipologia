const fs=require('fs');
const path=require('path');
const source=process.argv[2];
if(!source)throw Error('Usage: node scripts/export-neo-serafina.cjs /path/to/neo');
const repo=path.resolve(__dirname,'..');
const e=require(path.join(path.resolve(source),'src/engine/neoV3.js'));
const override={tipo:'kei',estudo:'nara',biblioteca:'esti',tipologia:'keinara',temporística:'taelkei',eneagrama:'Enneagram',protoanálise:'Protoanalysis'};
const entries=[]; const seen=new Set();
for (const entry of e.LEXICON) {
 const pt=entry.pt.trim(); const form=override[pt.toLowerCase()] || e.strictForm(entry.neo);
 if(!form || !pt || pt.length>120)continue;
 const key=form+'\t'+pt;
 if(seen.has(key))continue;seen.add(key);
 entries.push([form,pt,entry.classe,entry.dominio]);
}
const glossary=JSON.parse(fs.readFileSync(path.join(repo,'docs/neo-web-lexicon.json'))).entries;
for(const entry of glossary){const key=entry.neo+'\t'+entry.pt;if(!seen.has(key)){seen.add(key);entries.push([entry.neo,entry.pt,entry.classe,'proposta web'])}}
const dest=path.join(repo,'functions/data/serafina/neo');
fs.mkdirSync(dest,{recursive:true});
for(let i=0;i<entries.length;i+=1500)fs.writeFileSync(path.join(dest,'lexicon-'+(i/1500)+'.json'),JSON.stringify(entries.slice(i,i+1500))+'\n');
console.log('Exported',entries.length,'strict entries');
