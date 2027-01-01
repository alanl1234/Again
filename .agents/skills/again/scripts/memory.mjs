// Recall uses only structured, local evidence. Long articles are unpacked on demand.
import {gzipSync,gunzipSync} from 'node:zlib';
import {key,localDate,effectiveFeedback} from './draw.mjs';
import {work,evidenceKey} from './media.mjs';
const valid=(ok,msg)=>{if(!ok)throw Error(msg)};
const label=x=>typeof x==='string'&&!!x.trim();
export const hasText=x=>!!(x?.reading||x?.manuscript);
export function manuscript(x){
 if(x?.reading)return x.reading;
 valid(x?.manuscript,'该讲没有保存文稿');
 return JSON.parse(gunzipSync(Buffer.from(x.manuscript,'base64')))
}
export function storeReading(x,reading){
 const sections=reading.sections.map(p=>({...p,blocks:p.blocks.map(b=>{
  if(!['listen','watch'].includes(b.type))return b;
  return {...work(b,localDate()),refs:b.refs,...(b.spoiler===true?{spoiler:true}:{})}
 })}));
 x.headings=sections.map(p=>p.heading);
 x.works=sections.flatMap(p=>p.blocks.filter(b=>['listen','watch'].includes(b.type)).map(b=>({
  title:b.title,creator:b.creator,edition:b.edition,type:b.type,identities:[...new Set(b.links.flatMap(l=>[l.identity,evidenceKey(l.url)]).filter(Boolean))],
  ...(b.role?{role:b.role,original:b.original,cut:b.cut,episode:b.episode,season:b.season,year:b.year,lookup:b.lookup,
    publishers:b.links.map(l=>[l.provider,l.by,l.pageTitle].join(' '))}:{})
 })));
 x.reading={...reading,sections};delete x.manuscript
}
const pointKey=p=>JSON.stringify([p.fact.trim().normalize('NFKC'),p.source]);
// The five-point cap bounds the current summary. Older points in the same revision
// still belong to the lesson and must be discoverable from their actual sources.
function currentPoints(x,available=()=>true){
 const notes=x.notes||[],changed=notes.findLastIndex(n=>n.previous!=null);
 const revision=notes[changed]?.date||x.date;
 if(!available(revision))return [];
 const unique=new Map();
 for(const p of [...x.points||[],...notes.slice(changed+1).flatMap(n=>n.earlierPoints||[])]){
  const recorded=p.recorded||revision;
  if(!available(recorded)||!x.sources.includes(p.source))continue;
  const id=pointKey(p);
  const item=unique.get(id)||{fact:p.fact,source:p.source,recorded,terms:[]};
  const terms=(p.terms||[]).filter((_,i)=>available(p.termDates?.[i]||recorded));
  item.terms=[...new Set([...item.terms,...terms])];
  unique.set(id,item)
 }
 return [...unique.values()]
}
export function setPoints(x,points,note){
 valid(Array.isArray(points)&&points.length<=5,'每次至多补充五个可查证的要点');
 const merged=new Map();
 for(const p of note?x.points||[]:[])merged.set(pointKey(p),p);
 for(const p of points){
  const terms=p.terms||[];
  valid(label(p.fact)&&p.fact.length<=350&&x.sources.includes(p.source)&&Array.isArray(terms)&&terms.length<=8&&terms.every(label),'要点需注明本讲实际来源。关键词请用少量人名、概念或原名');
  const id=pointKey(p),old=merged.get(id),now=note?.date||x.date;
  const recorded=old?.recorded||(old?x.date:now);
  const words=[...new Set([...(old?.terms||[]),...terms])].slice(0,8);
  const termDates=words.map(t=>old?.terms?.includes(t)?old.termDates?.[old.terms.indexOf(t)]||recorded:now);
  merged.set(id,{fact:p.fact,source:p.source,recorded,terms:words,
   ...(termDates.some(d=>d!==recorded)?{termDates}:{})})
 }
 const all=[...merged.values()];
 if(note&&all.length>5)note.earlierPoints=all.slice(0,-5);
 x.points=all.slice(-5)
}
export const activePreferences=effectiveFeedback;
export function maintain(s){
 const pinned=new Set([...s.current,...s.saved||[],s.selected,...s.sessions.map(x=>x.card),...(s.pending?.slots||[]),...(s.shortage?.slots||[])]);
 // IDs never shift. Prior appearances stay excluded even when introductions expire.
 for(let i=0;i<s.shown.length-120;i++){
  const c=s.shown[i];if(pinned.has(c.id)||c.condensed)continue;
  const {why,detail,sources,bridge,review,media,evidence,...identity}=c;
  if(media?.links)identity.workKeys=[...new Set([...(identity.workKeys||[]),...media.links.map(l=>l.identity).filter(Boolean)])];
  s.shown[i]={...identity,condensed:true}
 }
 for(let i=0;i<s.sessions.length-3;i++){
  const x=s.sessions[i];
  if(!x.reading||x.finished===false)continue;
  const raw=JSON.stringify(x.reading),blob=gzipSync(raw);
  valid(gunzipSync(blob).toString('utf8')===raw,'文稿校验失败');
  x.manuscript=blob.toString('base64');delete x.reading
 }
 if(s.draws?.length>80){
  s.archivedDraws=(s.archivedDraws||0)+s.draws.length-80;
  s.draws=s.draws.slice(-80)
 }
 return s
}
export function memoryReport(s){
 const prefs=activePreferences(s);
 return {seen:s.shown.length,condensed:s.shown.filter(x=>x.condensed).length,saved:s.saved?.length||0,
  lessons:s.sessions.length,unfinished:s.sessions.filter(x=>x.finished===false).length,rehearsals:s.rehearsals?.length||0,
  manuscripts:s.sessions.filter(hasText).length,compressed:s.sessions.filter(x=>x.manuscript).length,
  points:s.sessions.reduce((n,x)=>n+currentPoints(x).length,0),drawsKept:s.draws?.length||0,
  drawsSummarized:s.archivedDraws||0,preferences:prefs.explicit.length,blocked:prefs.blocked.length}
}
export function timeline(s,index){
 const x=s.sessions[index];valid(x,'未找到这一讲');
 return {index,topic:x.topic,started:x.date,revisions:x.notes||[],current:x.summary,points:currentPoints(x),checked:x.checked,sources:x.sources}
}
function rank(needles,fields){
 let total=0,hits=0;
 for(const term of needles){
  let best=0;
  for(const [field,weight] of fields){
   if(!field)continue;
   const t=key(field);
   if(t===term)best=Math.max(best,weight*2);
   else if(t.includes(term))best=Math.max(best,weight)
  }
  if(best){total+=best;hits++}
 }
 return hits===needles.length?total:0
}
const dateOnly=x=>/^\d{4}-\d{2}-\d{2}$/.test(x)&&new Date(x).toISOString().slice(0,10)===x;
export function recall(s,query,{from,to,limit=6}={}){
 valid((!from||dateOnly(from))&&(!to||dateOnly(to))&&(!from||!to||from<=to),'检索日期范围不正确');
 valid(Number.isInteger(limit)&&limit>0&&limit<=20,'每类最多取二十项');
 const terms=[...new Set(String(query||'').split(/\s+/).map(key).filter(Boolean))];
 const dated=stamp=>{const d=localDate(stamp);return (!from||d>=from)&&(!to||d<=to)};
 const lessons=[],cards=[],leads=[],studied=new Set(s.sessions.map(x=>x.card)),studiedRefs=new Set(s.sessions.map(x=>x.ref).filter(Boolean)),saved=new Set(s.saved||[]);
 const availableAtEnd=stamp=>!to||localDate(stamp)<=to;
 const order=(a,b)=>b.score-a.score||b.when.localeCompare(a.when);
 for(const [index,x] of s.sessions.entries()){
  const notes=x.notes||[],events=[x.date,...notes.map(n=>n.date)].filter(dated);
  if(!events.length)continue;
  const changed=notes.findLastIndex(n=>n.previous!=null);
  // A date restriction limits what can match. A later correction must neither
  // travel backwards in time nor revive a discarded claim.
  const revision=changed>=0?notes[changed].date:x.date;
  const validSummary=availableAtEnd(revision),validReading=validSummary&&availableAtEnd(x.readingUpdated||revision);
  const current=notes.slice(changed+1).filter(n=>dated(n.date));
  const fields=[[x.topic,12],[x.name,8],[x.chapter,8],[x.creator,9],[x.platform,5],[x.account,7],[x.form,4]];
  if(validSummary)fields.push([x.summary,5]);
  const practice=validSummary&&x.practice&&availableAtEnd(x.practice.recorded)?x.practice:undefined;
  if(practice)fields.push([practice.focus,8],[practice.demo,6],[practice.target,7],[practice.response,4]);
  for(const a of x.aliases||[])fields.push([a,11]);
  if(validReading){
   for(const h of x.headings||[])fields.push([h,6]);
   for(const w of x.works||[]){
    fields.push([w.title,10],[w.creator,9],[w.edition,5],[w.role,5],[w.original,10],[w.year,4],[w.cut,6],[w.lookup,5]);
    for(const publisher of w.publishers||[])fields.push([publisher,5],[publisher.replaceAll('哔哩哔哩','B站'),5]);
    if(w.season!=null)fields.push(['第'+w.season+'季',7]);
    if(w.episode!=null)fields.push(['第'+w.episode+'集',8],[(w.season!=null?'S'+String(w.season).padStart(2,'0'):'')+'E'+String(w.episode).padStart(2,'0'),8])
   }
  }
  const linked=s.shown[x.card-1]?.media;
  if(linked)fields.push([linked.title,8],[linked.creator,8],[linked.edition,5]);
  const indexed=currentPoints(x,availableAtEnd);
  for(const p of indexed)fields.push([p.fact,7],...p.terms.map(t=>[t,10]));
  for(const n of current)fields.push([n.note,3]);
  const next=validSummary&&availableAtEnd(x.nextUpdated||revision)?x.next:undefined;
  const score=rank(terms,fields);
  if(terms.length&&!score){
   const links=(validSummary?x.connections||[]:[]).filter(l=>availableAtEnd(l.recorded||revision));
   const candidates=[...(next?[{topic:next}]:[]),...links];
   for(const link of candidates){
    const relevance=rank(terms,[...fields,[link.topic,4],[link.why,2]]);
    if(relevance)leads.push({index,when:events.at(-1),score:relevance,status:'仅为延伸线索',from:x.topic,link})
   }
   continue
  }
  const points=terms.length?indexed.filter(p=>terms.some(t=>key([p.fact,...p.terms].join(' ')).includes(t))).slice(0,5):indexed.slice(0,5);
  const matchingNote=current.findLast(n=>!terms.length||terms.some(t=>key(n.note).includes(t)));
  const when=terms.length&&matchingNote?matchingNote.date:events.at(-1);
  const selection=linked&&terms.some(t=>[linked.title,linked.creator,linked.edition].some(v=>key(v).includes(t)))?linked:undefined;
  const finished=notes.find(n=>n.previousFinished!=null&&!availableAtEnd(n.date))?.previousFinished??(x.finished!==false);
  lessons.push({index,when,status:!validSummary?'后已更正，请查时间线':finished?'已讲':'未讲完',topic:x.topic,summary:validSummary?x.summary:undefined,
    score,points,practice,matchedNote:matchingNote,selectionMedia:selection,hasReading:validReading&&hasText(x),checked:validSummary&&(!to||!x.checked||x.checked<=to)?x.checked||localDate(revision):undefined,
    name:x.name,lesson:x.lesson,next,creator:x.creator,platform:x.platform,boundary:validSummary&&availableAtEnd(x.boundaryUpdated||revision)?x.boundary:undefined,corrected:changed>=0,correctedAt:changed>=0?revision:undefined,
    sources:!validSummary?[]:to&&!availableAtEnd(notes.at(-1)?.date||x.date)?[...new Set([...points.map(p=>p.source),...(matchingNote?.sources||[])])]:x.sources.slice(-3)})
 }
 for(const c of s.shown){
  if(!dated(c.date)||studied.has(c.id)||studiedRefs.has(c.ref))continue;
  const score=rank(terms,[[c.topic,10],[c.title,7],[c.why,3],[c.field,4],[c.creator,9],[c.platform,5],[c.account,7],[c.form,4],[c.media?.creator,7],[c.media?.title,9],...(c.aliases||[]).map(a=>[a,9])]);
  if(terms.length&&!score)continue;
  cards.push({id:c.id,when:c.date,score,status:saved.has(c.id)?'以后看':s.selected===c.id?'已选':'只展示过',
   topic:c.topic,title:c.title,url:c.url,creator:c.creator,platform:c.platform,condensed:c.condensed})
 }
 return {sessions:lessons.sort(order).slice(0,limit),cards:cards.sort(order).slice(0,limit),leads:leads.sort(order).slice(0,limit),
  count:{sessions:lessons.length,cards:cards.length,leads:leads.length},noLessonMatch:!lessons.length}
}

// On-demand concordance of the current manuscript. Quotes never come from discarded revisions.
export function trace(s,query,{index,limit=6}={}){
 const terms=[...new Set(String(query||'').split(/\s+/).map(key).filter(Boolean))];
 valid(terms.length||index!=null,'给出关键词或讲次索引');
 valid(index==null||Number.isInteger(index)&&s.sessions[index],'找不到指定讲次');
 valid(Number.isInteger(limit)&&limit>0&&limit<=20,'一次最多返回二十处证据');
 const matches=[];
 for(const [i,x] of s.sessions.entries()){
  if(index!=null&&index!==i)continue;
  const base=[[x.topic,7],[x.creator,6],[x.platform,4],...(x.aliases||[]).map(a=>[a,5])];
  const add=(fields,item)=>{
   const score=rank(terms,[...base,...fields]);
   if(!terms.length||score)matches.push({index:i,topic:x.topic,checked:x.checked||localDate(x.date),
    corrected:!!x.notes?.some(n=>n.previous!=null),score,...item})
  };
  for(const point of currentPoints(x)){
   add([[point.fact,8],...point.terms.map(t=>[t,9])],{kind:'要点',excerpt:point.fact,sources:[{url:point.source}]})
  }
  if(!hasText(x))continue;
  const d=manuscript(x);
  for(const [section,p] of d.sections.entries()){
   for(const [block,b] of p.blocks.entries()){
    const refs=b.refs.map(n=>({number:n,...d.sources[n-1]}));
    const phrases=[b.text,b.title,b.creator,b.original,b.cue,b.question,b.finding,b.limit,b.caption,b.scope,b.variation,
     ...(b.type==='practice'?b.pair.flatMap(x=>[x.label,x.material]):[]),
     ...(b.sides||[]).map(side=>side.observation),...(b.stages||[]).map(t=>[t.name,t.mechanism,t.constraint,t.effect].join(' ')),
     ...(b.links||[]).flatMap(l=>[l.by,l.provider]),...(b.rows||[]).map(row=>row.join(' '))].filter(Boolean);
    const fields=[[p.heading,6],...phrases.map(t=>[t,10]),...refs.flatMap(r=>[[r.title,4],[r.by,5],[r.note,4]])];
    const excerpt=phrases.find(v=>terms.some(t=>key(v).includes(t)))||phrases[0]||p.heading;
    if(b.spoiler===true){
     add(fields,{kind:b.type||'text',section,block,fragment:'#part'+section,passage:'#part'+section+'-block'+block,
      spoiler:true,excerpt:'含剧透，按需展开',sources:refs.map(r=>({number:r.number}))});
     continue
    }
    add(fields,{kind:b.type||'text',section,block,heading:p.heading,fragment:'#part'+section,
     passage:'#part'+section+'-block'+block,excerpt:excerpt.slice(0,500),sources:refs,
     ...(b.type==='contrast'?{finding:b.finding,limit:b.limit,sides:b.sides}:{}),
     ...(b.type==='watch'?{role:b.role,originalLinks:b.links.map(l=>({url:l.url,checked:l.checked,access:l.access}))}:{})})
   }
  }
 }
 matches.sort((a,b)=>b.score-a.score||b.index-a.index);
 return {count:matches.length,matches:matches.slice(0,limit),notice:matches.length?'仅查现行留存材料，时效结论需复核。':'留存的要点和原文未命中，不能据此推定讲过。'}
}
