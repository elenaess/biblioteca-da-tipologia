// Source: elenaess/neo@482ec3920cbe7e6d241e65381ed51390344b2ffc, src/engine/phonology.js. ESM export for Pages.
/* Stable pronunciation for native Neo 3 spelling, not a borrowed orthography. */
const V='aeiou';
const CLUSTERS=new Set(['pr','tr','kr','pl','kl','fl','st','sk']);
const isV=c=>!!c&&V.includes(c);
function phonemes(word,oral=false){
  const w=String(word??'').toLowerCase();
  const out=[];
  for(let i=0;i<w.length;i++){
    const c=w[i],n=w[i+1],p=w[i-1];
    if(c==='-'){out.push({value:'-',vowel:false,boundary:true});continue}
    if(isV(c)){
      if(c==='i'&&isV(p)&&isV(n)&&p!=='i'&&n!=='i'){out.push({value:'j',vowel:false,spelling:c});continue}
      if(oral&&c===n&&c!=='u'&&w[i+2]==='u'&&!isV(w[i+3])){out.push({value:c+'ːu̯',vowel:true,spelling:c+n+'u'});i+=2;continue}
      if(c===n){out.push({value:c+'ː',vowel:true,spelling:c+n});i++;continue}
      if(oral&&c!=='u'&&n==='u'&&!isV(w[i+2])){out.push({value:c+'u̯',vowel:true,spelling:c+n});i++;continue}
      if(c!=='i'&&n==='i'&&!isV(w[i+2])){out.push({value:c+'i̯',vowel:true,spelling:c+n});i++;continue}
      out.push({value:c,vowel:true,spelling:c});continue;
    }
    out.push({value:c==='r'?'ɾ':c==='g'?'ɡ':c,vowel:false,spelling:c});
  }
  return out;
}
function syllabify(word,oral=false){
  const p=phonemes(word,oral),nuc=[];
  for(let i=0;i<p.length;i++)if(p[i].vowel)nuc.push(i);
  if(!nuc.length)return [p];
  const cuts=[0];
  for(let i=0;i<nuc.length-1;i++){
    const a=nuc[i],b=nuc[i+1],gap=p.slice(a+1,b),n=gap.length;
    if(!n){cuts.push(b);continue}
    const dash=gap.findIndex(x=>x.boundary);
    if(dash>=0){cuts.push(a+1+dash+1);continue}
    const last=gap.slice(-2).map(x=>x.spelling).join('');
    cuts.push(b-(n>=2&&CLUSTERS.has(last)&&!(oral&&/^s[tk]$/.test(last))?2:1));
  }
  cuts.push(p.length);
  return cuts.slice(0,-1).map((v,i)=>p.slice(v,cuts[i+1]));
}
// Hyphen separates lexical components; each retains its own stress.
function components(word,oral=false){
  if(!/^[ptkdgfshmnlraeiou]+(?:-[ptkdgfshmnlraeiou]+)*$/i.test(String(word)))return [];
  return word.toLowerCase().split('-').map(w=>syllabify(w,oral));
}
function pronounce(word,oral=false){
  const c=components(word,oral);if(!c.length)return '';
  return '/'+c.map(syll=>{
    const strong=Math.max(0,syll.length-2);
    return syll.map((s,i)=>(i===strong?'ˈ':'')+s.map(x=>x.value).join('')).join('.');
  }).join(' ' )+'/';
}
function pronunciationGuide(word,oral=false){
  const c=components(word,oral);if(!c.length)return '';
  return c.map(syll=>{
    const strong=Math.max(0,syll.length-2);
    return syll.map((s,i)=>{
      const spelling=s.map(x=>x.spelling).join('');
      return i===strong?spelling.toUpperCase():spelling;
    }).join('·');
  }).join(' – ');
}
export {pronounce,pronunciationGuide,syllabify,phonemes};
