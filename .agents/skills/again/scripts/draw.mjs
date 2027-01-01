import {existsSync,readFileSync,readdirSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {createHash,randomInt} from 'node:crypto';
import {newWork,safeReference,pairedSources,evidenceKey} from './media.mjs';
import {creatorPick,platforms,planChannels,channelBatch,nominations,timely,reviewPost} from './creators.mjs';
const base=new URL('../catalog/',import.meta.url);
export const key=s=>String(s||'').normalize('NFKC').toLowerCase().replace(/([a-z])\+\+/g,'$1plusplus').replace(/([a-z])#/g,'$1sharp').replace(/[\p{P}\p{S}\s]/gu,'');
const subscriptionInfo=new Map(JSON.parse(readFileSync(new URL('subscriptions.json',import.meta.url),'utf8')).map(([,name,,lang,edition])=>[name,{lang,edition}]));
export function effectiveFeedback(s){
 const topics=new Map(),words=new Map();
 for(const [i,f] of s.feedback.entries()){
  const subject=f.subject&&f.scope==='长期'?key(f.subject):'';
  if(subject){
   topics.delete(subject);
   for(const [k,w] of words){w.owners.delete(subject);if(!w.owners.size)words.delete(k)}
   if(!f.withdraw)topics.set(subject,{subject:f.subject,meaning:f.meaning,date:f.date})
  }
  if(!f.withdraw)for(const word of f.ban||[]){
   const k=key(word);if(!k)continue;
   const w=words.get(k)||{word,owners:new Set()};
   w.owners.add(subject||i);words.set(k,w)
  }
  for(const word of f.allow||[])words.delete(key(word))
 }
 return {blocked:[...words.values()].map(w=>w.word),explicit:[...topics.values()]}
}
function blocker(word){
 const normalized=key(word);
 if(/^[a-z0-9]{1,4}$/.test(normalized)||/[+#]/.test(word)){
  const token=new RegExp('(?:^|[^a-z0-9+#])'+word.normalize('NFKC').trim().replace(/[.*+?^\x24{}()|[\]\\]/g,'\\$&')+'(?![a-z0-9+#])','i');
  return (_,raw)=>token.test(raw)
 }
 return line=>line.includes(normalized)
}
export function coverage(s){
 const rows=s.shown.slice(-60),known=subjects(),fields=new Set(known.rows.map(r=>r.field));
 const tally=arr=>Object.fromEntries([...family(arr.filter(Boolean),v=>v)].map(([k,list])=>[k,list.length]));
 const shown=tally(rows.map(x=>x.field));
 const studied=tally(s.sessions.slice(-20).map(x=>x.field||s.shown[x.card-1]?.field||x.reading?.field||'未分类'));
 const media=rows.filter(x=>x.published);
 return {recent:rows.length,shown,studied,unshown:[...fields].filter(f=>!shown[f]),
  recentLanes:tally(rows.map(x=>x.lane)),newsLanguages:tally(media.map(x=>x.lang)),newsEditions:tally(media.map(x=>x.edition)),
  annotatedRegions:tally(s.sessions.slice(-20).flatMap(x=>x.regions||[])),
  sourceLanguages:tally(s.sessions.slice(-20).flatMap(x=>x.languages||[])),
  screenForms:tally(rows.map(screenForm)),screenLanguages:tally(rows.map(screenLang)),
  creatorPlatforms:tally(rows.map(r=>r.platform)),creatorLanguages:tally(rows.filter(r=>r.creatorId).map(r=>r.lang)),
  creatorPaths:tally(rows.map(r=>r.discovery)),distinctCreators:new Set(rows.map(r=>r.author).filter(Boolean)).size,
  materialRoles:tally(s.sessions.slice(-20).flatMap(x=>(x.works||[]).map(w=>w.role))),
  method:'展示取最近 60 题，已讲取最近 20 讲。刊物版本不代表事件地点。影视语种只统计目录明确标注的记录。'}
}
const hash=s=>createHash('sha256').update(s).digest('hex').slice(0,16);
const random=a=>a[randomInt(a.length)];
// Optional recent editions are independent of the permanent study catalogue.
let newsCache;
function news(){
 if(newsCache)return newsCache;
 const ids=new Set(),rows=[],origins={},parts=[];
 for(const from of ['periodicals','voices']){
  const path=new URL(from+'.json.gz',base);
  if(!existsSync(path))continue;
  const bytes=readFileSync(path);parts.push(hash(bytes));
  const data=JSON.parse(gunzipSync(bytes));
  origins[from]={source:data.provider,date:data.asOf,loaded:data.origins.length,skipped:data.failed.length,records:data.rows.length,...(data.issues?{issues:data.issues}:{}),screen:data.screen};
  for(const [field,group,topic,detail,url] of data.rows){
   if(!(field&&group&&topic&&/^https:\/\//.test(url)))throw Error('索引格式不符 '+from);
   const id=hash(url),name=key(topic);
   if(ids.has(id)||!name)continue;
   ids.add(id);
   if(/^\d{4}-\d\d-\d\d/.test(detail))rows.push({id,name,field,group,topic,detail,url,from,published:detail.slice(0,10),...newsroom(url,group)});
  }
 }
 return newsCache={version:hash(parts.join('.')),rows,origins}
}
// The unit of selection is an authored subject with a located primary text,
// work, course or study. A museum identifier or feed item is never such a unit.
const screenTypes=new Set(['电影','剧情剧集','迷你剧与独立单元剧','电视动画','纪录节目','电视及网络节目','录像艺术']);
let subjectCache;
const redirects=new Map();
export function canonicalRef(id){
 if(typeof id!=='string'||id.startsWith('subject-'))return id;
 subjects();
 return redirects.get(id)||id
}
export function subjects(){
 if(subjectCache)return subjectCache;
 const rows=[],names=new Set(),anchors=new Set(),scopes=new Set();
 const prior=new Map(JSON.parse(readFileSync(new URL('upgrades.json',import.meta.url),'utf8')));
 const filled=s=>typeof s==='string'&&!!key(s);
 // Git explicitly allowlists published modules. Additional local modules
 // have the same validation, identity, weight and search behaviour.
 const modules=readdirSync(new URL('../subjects/',import.meta.url),{withFileTypes:true})
  .filter(f=>f.isFile()&&/^[a-z][a-z0-9_-]*\.json$/.test(f.name)).map(f=>f.name.slice(0,-5)).sort();
 if(!modules.length)throw Error('找不到学习专题');
 for(const section of modules){
  const data=JSON.parse(readFileSync(new URL('../subjects/'+section+'.json',import.meta.url),'utf8'));
  if(!Array.isArray(data)||!data.length)throw Error('缺少专题目录 '+section);
  for(const entry of data){
   if(!Array.isArray(entry)||![6,7].includes(entry.length))throw Error('专题缺少独立底本 '+section);
   const [field,topic,detail,terms,base,standing,film]=entry;
   if(entry.length===7&&(field!=='影视与表演'||!screenTypes.has(film?.form)||!filled(film.language)))
    throw Error('请标明影视作品的形式和原语 '+topic);
   if(![field,topic,detail].every(filled)||!Array.isArray(terms)||!terms.length||!terms.every(filled)||
    !Array.isArray(standing)||standing.length!==3||!standing.every(filled)||!['重要作品','历史进程','思想传统','学科主干'].includes(standing[0])||
    !Array.isArray(base)||base.length!==3||!base.every(filled)||!safeReference(base[0])||!base[0].startsWith('https://'))
    throw Error('专题需写明范围、检索词、底本、定位和材料依据 '+topic);
   const [url,locator,observation]=base,[kind,lineage,significance]=standing;
   const name=key(topic),anchor=evidenceKey(url)+'|'+key(locator);
   if(names.has(name)||anchors.has(anchor)||scopes.has(key(detail))||new Set([name,key(detail),key(observation),key(locator),key(significance)]).size!==5)
    throw Error('重复的专题、材料位置或说明 '+topic);
   names.add(name);anchors.add(anchor);scopes.add(key(detail));
   const id='subject-'+hash(name),aliases=prior.get(topic)||[];
   for(const [alias,ref] of aliases){
    if(!filled(alias)||!/^[a-f0-9]{16}$/.test(ref)||redirects.has(ref))throw Error('旧题映射有误 '+topic);
    redirects.set(ref,id)
   }
   prior.delete(topic);
   rows.push({id,name,field,group:lineage,kind,significance,topic,detail,terms,aliases:aliases.map(([alias])=>alias),from:'subjects',section,url,locator,observation,...(film?{film}:{})})
  }
 }
 if(prior.size)throw Error('缺少升级后的专题 '+prior.keys().next().value);
 rows.sort((a,b)=>a.id<b.id?-1:a.id>b.id?1:0);
 return subjectCache={version:hash(JSON.stringify(rows)),rows}
}
export const lookup=id=>subjects().rows.find(r=>r.id===canonicalRef(id))||news().rows.find(r=>r.id===id);
function subjectSource(s,filters){
 const list=subjects(),rows=available(s,filters,list).eligible;
 return {version:hash(list.version+'|'+rows.map(r=>r.id).join('|')),rows}
}
export function pool(s,filters={}){
 const p=s.shortage?.audit.externalSample?s.shortage:null;
 if(p){
  filters=p.audit.filters;
  s={...s,shown:s.shown.concat(p.drawn.map(r=>({...r,ref:r.id})))}
 }
 const {version,rows}=subjectSource(s,filters);
 const countBy=key=>Object.fromEntries([...family(rows,r=>r[key])].map(([f,a])=>[f,a.length]));
 const fields=countBy('field');
 return {version,size:rows.length,total:subjects().rows.length,unit:'有具体底本的独立专题',
  fields,kinds:countBy('kind'),fullBatches:Math.floor(rows.length/10),
  depletedFields:[...new Set(subjects().rows.map(r=>r.field))].filter(f=>!fields[f]),
  ...(p?{missing:p.slots.filter(x=>!x).length-p.drawn.length}:{}),
  order:rows.map(r=>[r.id,r.topic])}
}
// A shared artwork title such as Self-Portrait is not an object's identity.
function workScope(row){
 if(row.from!=='moma')return '';
 if(row.workScope)return row.workScope;
 const [who,when]=String(row.detail||'').split(' · ');
 return key(who)?key(who)+'/'+key(when):row.ref||row.id
}
function historyName(row,label){
 return row.from==='moma'?'art/'+workScope(row)+'/'+label:label
}
function exclusions(s,version){
 const ids=new Set(),names=new Set(),artTitles=new Set(),links=new Set();
 const excluded=(s.invalid||[]).filter(x=>x.reason==='duplicate'||x.reason==='bad-data'||(x.reason==='thin'&&Date.now()-Date.parse(x.date)<90*86400000)||(x.reason==='unverifiable'&&(Date.now()-Date.parse(x.date)<7*86400000||x.version===(version??news().version))));
 for(const item of [...s.shown,...s.sessions,...excluded]){
  if(item.ref)ids.add(canonicalRef(item.ref));
  for(const k of [item.topic,item.title,...(item.aliases||[])])if(k){
   names.add(historyName(item,key(k)));
   if(item.from==='moma')artTitles.add(key(k))
  }
  if(item.url)links.add(item.url);
  if(item.workId)links.add(item.workId);
  if(item.theme)links.add('theme:'+key(item.theme));
  for(const identity of item.workKeys||[])links.add(identity);
  for(const l of item.media?.links||[])if(l.identity)links.add(l.identity);
  if(item.works)for(const w of item.works)for(const id of w.identities||[])links.add(id);
 }
 return {ids,names,artTitles,links,barred:effectiveFeedback(s).blocked}
}
function available(s,filters={},source=subjects(),withGroups=false){
 const {ids,names,artTitles,links,barred}=exclusions(s,source.version);
 for(const id of filters.omit||[])ids.add(canonicalRef(id));
 const kinds=new Set(filters.kinds||[]),fields=new Set(filters.fields||[]),groups=new Set(filters.groups||[]),forms=new Set(filters.forms||[]);
 const terms=[...barred,...(filters.skip||[])].filter(key);
 const accounts=new Set(terms.map(t=>t.trim().replace(/^@/,'').toLowerCase()));
 const blocked=terms.filter(t=>!t.startsWith('@')&&!/^\d{6,}$/.test(t)).map(blocker);
 const buckets=new Map(),eligible=[];
 const corrections=new Map((s.invalid||[]).filter(x=>x.reason==='date-mismatch'&&x.published).map(x=>[x.ref,x.published]));
 const restrict=new Set(filters.platforms||[]),langs=new Set(filters.langs||[]);
 for(let r of source.rows){
  if(ids.has(r.id)||r.from!=='subjects'&&links.has(r.url))continue;
  if(r.published&&corrections.has(r.id))r={...r,published:corrections.get(r.id)};
  if(r.from==='moma'?artTitles.has(r.name)&&names.has(historyName(r,r.name)):names.has(r.name))continue;
  if(r.from==='subjects'&&r.aliases.some(a=>names.has(key(a))))continue;
  if(r.creatorId&&(links.has(r.identity)||links.has(r.workId)))continue;
  if(r.creatorId&&(accounts.has(r.account.replace(/^@/,'').toLowerCase())||r.theme&&links.has('theme:'+key(r.theme))))continue;
  if(restrict.size&&!restrict.has(r.platform)||langs.size&&!langs.has(r.lang))continue;
  if(kinds.size&&!kinds.has(r.kind)||fields.size&&!fields.has(r.field)||groups.size&&!groups.has(r.group))continue;
  if(forms.size&&!forms.has(screenForm(r)))continue;
  if(blocked.length){
   const raw=[r.field,r.group,r.topic,r.detail,...(r.terms||[])].join('|').normalize('NFKC');
   const line=key(raw);
   if(blocked.some(b=>b(line,raw)))continue;
  }
  eligible.push(r);
  if(!withGroups)continue;
  if(!buckets.has(r.field))buckets.set(r.field,new Map());
  const byGroup=buckets.get(r.field);
  if(!byGroup.has(r.group))byGroup.set(r.group,[]);
  byGroup.get(r.group).push(r)
 }
 return {buckets,eligible}
}
export function stats(s){
 const {order,...summary}=pool(s);
 return {subjects:summary,recent:freshness(s)};
}
// Read-only editorial check. Every hit still needs human judgement.
export function catalogReview(){
 const {rows,version}=subjects();
 const host=r=>new URL(r.url).hostname.replace(/^www\./,'');
 const titles=rs=>rs.map(r=>r.topic);
 const repeated=by=>[...family(rows,by)].filter(([k,a])=>k&&a.length>1).map(([,a])=>titles(a));
 const fields=Object.fromEntries([...family(rows,r=>r.field)].map(([field,list])=>{
  const sources=[...family(list,host)].sort((a,b)=>b[1].length-a[1].length);
  return [field,{subjects:list.length,origins:sources.length,largest: sources[0][0],count:sources[0][1].length}]
 }));
 return {version,total:rows.length,fields,origins:family(rows,host).size,upgraded:rows.filter(r=>r.aliases.length).length,
  sharedWorks:repeated(r=>key(r.topic.match(/《([^》]+)》/u)?.[1])),
  sharedPages:repeated(r=>evidenceKey(r.url)),
  sharedExplanations:repeated(r=>key(r.significance)),
  note:'共同页面可能有独立章节。逐组核对学习对象、核心问题和解释是否重复。来源域名只反映分布，不能证明独立性或教学价值。'}
}
export function groups(s,field){
 const b=available(s,{fields:[field]},subjects(),true).buckets.get(field);
 return b?Object.fromEntries([...b].map(([k,a])=>[k,a.length])):{}
}
function weighted(entries){
 const weights=entries.map(([,a])=>Math.max(1,Math.round(100*Math.sqrt(a.length))));
 let k=randomInt(weights.reduce((a,b)=>a+b,0));
 for(let i=0;i<entries.length;i++){k-=weights[i];if(k<0)return entries[i][1]}
}

const arts=new Set(['音乐','影视与表演','设计与建筑','游戏与互动','视觉艺术','文学与戏剧']);
const permanent=r=>!r.published;
function screenForm(r){
 if(r.from==='subjects')return r.film?.form||'';
 if(r.from==='screen')return r.group.split(' · ')[0];
 if(r.field!=='影视与表演'||r.published)return '';
 if(r.from==='arts'&&r.detail?.startsWith('Annecy International Animation Film Festival')){
  const section=r.detail.split(' · ')[1];
  if(section==='电视动画')return '电视动画';
  return ['长片竞赛','Contrechamp 长片竞赛','短片竞赛'].includes(section)?'电影':''
 }
 if(['电影与动画','Specific films','Film'].includes(r.group))return '电影';
 if(['Specific television shows','Specific web video shows'].includes(r.group))return '电视及网络节目';
 return r.group==='Video'?'录像艺术':''
}
const screenLang=r=>r.film?.language||(r.from==='screen'&&r.detail?.startsWith('TVmaze · ')?r.detail.split(' · ')[2]:'');
function screenPick(rows,batch,history){
 const prior=batch.filter(screenForm);
 const languages=new Set(prior.map(screenLang).filter(Boolean));
 const forms=family(rows,screenForm);
 const counts=[...forms].map(([form,pool])=>({pool,n:prior.filter(x=>screenForm(x)===form).length,
  recent:history.filter(x=>screenForm(x)===form).length}));
 const low=Math.min(...counts.map(x=>x.n));
 const open=counts.filter(x=>x.n===low);
 const least=Math.min(...open.map(x=>x.recent));
 let pool=random(open.filter(x=>x.recent===least)).pool;
 pool=prefer(pool,r=>!languages.has(screenLang(r)));
 const sources=family(pool,r=>r.from);
 const groups=family(random([...sources.values()]),r=>screenLang(r)||r.group);
 return random(random([...groups.values()]))
}
const rare=r=>['游戏与互动','语言学习','世界文化与手艺','日常与体育'].includes(r.field);
const shuffle=list=>{
 const a=list.slice();
 for(let i=a.length-1;i>0;i--){const j=randomInt(i+1);[a[i],a[j]]=[a[j],a[i]]}
 return a;
};
export function localDate(date=new Date()){
 const d=new Date(date);return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');
}
function newsroom(url,group){
 const host=new URL(url).hostname.replace(/^www\./,'');
 const outlet=host.endsWith('globalvoices.org')?'globalvoices.org':host.endsWith('bbc.com')||host.endsWith('bbc.co.uk')?'bbc':/^(france24.com|rfi.fr)$/.test(host)?'France Médias Monde':host.endsWith('nasa.gov')?'nasa.gov':host;
 const lang=group.includes('全球之声')?group.split(' · ').at(-1).replace('zht','zh'):
 ({'华语独立音乐':'zh','华语电影评论':'zh','中文游戏与亚文化':'zh','中文数字生活':'zh','中文商业':'zh','中文技术周刊':'zh','人工智能':'zh','消费科技':'zh','华语社会报道':'zh','中文国际报道':'zh','法广中文':'zh','日本科技':'ja','日本文化':'ja','德语新闻':'de','法语世界':'fr','法语艺术文化':'fr','阿语世界':'ar','西语世界':'es','西语艺术文化':'es'})[group]||'en';
 const edition=subscriptionInfo.get(group);
 const publisher=host.startsWith('pv-magazine')?'pv-magazine':['supplychaindive.com','manufacturingdive.com'].includes(host)?'industry-dive':outlet;
 return {outlet:publisher,lang:edition?.lang||lang,edition:edition?.edition};
}
function age(r,day){return r.published?(Date.parse(day)-Date.parse(r.published))/86400000:Infinity}
function recent(r,day,days){const n=age(r,day);return n>=0&&n<days}
function family(rows,by){
 const map=new Map();
 for(const row of rows){const k=by(row);if(!map.has(k))map.set(k,[]);map.get(k).push(row)}
 return map;
}
export function freshness(s,date=new Date()){
 const source=news(),day=localDate(date),{eligible}=available(s,{},source),all=source.rows.filter(x=>x.published);
 const releases=Object.entries(source.origins);
 const summary=list=>{
  const window=days=>list.filter(r=>recent(r,day,days));
  const month=window(30),media=family(month,r=>r.outlet);
  return {total:list.length,today:window(1).length,week:window(7).length,month:month.length,
   publishers:media.size,languages:[...new Set(month.map(x=>x.lang))].sort(),
   leading:[...media].map(([name,a])=>[name,a.length]).sort((a,b)=>b[1]-a[1]).slice(0,4)}
 };
 return {day,due:releases.length<2||releases.some(([,x])=>x.date!==day),snapshots:releases,
   indexed:summary(all),unseen:summary(eligible.filter(x=>x.published))};
}
const sciences=new Set(['科学与数学','生命与自然','工程与技术','计算与传播']);
const economy=new Set(['政治与制度','经济与商业','社会与人类学']);
const humanities=new Set(['历史','思想与宗教','文学与戏剧']);
const industryGroups=new Set(['贸易与产业投资','制造业与工厂','物流与供应链','拉美能源产业','印度能源产业','电子与半导体工业','交通工程与政策']);
const isIndustry=r=>r.section==='industry'||r.section==='applied'&&['经济与商业','城市与地理','工程与技术'].includes(r.field)||industryGroups.has(r.group);
const corner=r=>r.from==='subjects'?r.group:'';
const standard=['本周','本月','政经社会','文史哲','理工与生活','作品','小众','盲区','延伸'];
function balancedLayout(s,hasCreators){
 const recent=s.shown.slice(-30).map(x=>x.lane);
 const choices=['行业','专论','文艺'];
 const counts=choices.map(c=>recent.filter(x=>x===c).length);
 const basic=standard.slice();
 if(hasCreators&&!s.shown.slice(-10).some(c=>c.creatorId))basic[basic.indexOf('小众')]='自媒体';
 return shuffle([...basic,random(choices.filter((_,i)=>counts[i]===Math.min(...counts)))])
}
function prefer(list,predicate){const subset=list.filter(predicate);return subset.length?subset:list}
function chooseNews(rows,used,outlets,languages,international=false,history=[]){
 let a=prefer(rows,r=>!outlets.has(r.outlet));
 if(languages.size)a=prefer(a,r=>!languages.has(r.lang));
 if(international)a=prefer(a,r=>!['zh','en'].includes(r.lang));
 a=prefer(a,r=>!used.has(r.field));
 const past=new Set(history.slice(-40).map(x=>x.field));
 if(history.length>=40)a=prefer(a,r=>!past.has(r.field));
 const usedOutlets=new Set(history.slice(-30).map(x=>x.outlet).filter(Boolean));
 a=prefer(a,r=>!usedOutlets.has(r.outlet));
 const sources=family(a,r=>r.outlet);
 return random(random([...sources.values()]));
}
function weightedPick(rows,used){
 const fields=family(rows,r=>r.field);
 const unused=[...fields.keys()].filter(x=>!used.has(x));
 const chosen=fields.get(random(unused.length?unused:[...fields.keys()]));
 const branches=family(chosen,r=>r.group);
 return random(weighted([...branches]))
}
// The editor sees independent leads. Only the object actually taught enters memory.
export function editorial(s,mode){
 const {eligible}=available(s,{},subjects());
 const held=new Set([...(s.pending?.drawn||[]),...(s.shortage?.drawn||[])].map(r=>r.id));
 const remaining=eligible.filter(r=>!held.has(r.id)&&(
  mode==='music'?r.field==='音乐':mode==='taste'?['视觉艺术','设计与建筑','影视与表演'].includes(r.field):
  mode==='knowledge'?!arts.has(r.field)&&r.field!=='语言学习':true));
 const rows=remaining.filter(permanent);
 const past=s.sessions.slice(-6),fields=new Set(past.map(x=>x.field));
 const unused=new Set([...s.shown.slice(-30),...past].map(c=>c.group));
 const pool=prefer(rows,x=>!fields.has(x.field)&&!unused.has(x.group));
 const leads=[];
 function add(kind,row){
  if(!row||leads.some(l=>l.item.name===row.name||l.item.id===row.id))return;
  leads.push({kind,item:row})
 }
 if(pool.length)add('explore',weightedPick(pool,fields));
 const linked=bridges(s,remaining.filter(permanent));
 if(linked.length)add('connection',random(prefer(linked,r=>r.field!==s.sessions[r.bridge.index]?.field)));
 return leads.map(({kind,item:{name,...item}})=>({kind,item}))
}
// Search terms include supporting concepts. Only unambiguous title forms
// can choose a subject, never a substring or a merely related keyword.
export function namedSubject(term){
 const name=key(term);
 if(!name)return;
 const list=subjects().rows;
 const exact=list.find(r=>r.name===name||r.id===canonicalRef(term));
 if(exact)return exact;
 const matches=list.filter(r=>{
  const work=r.topic.match(/《([^》]+)》/u);
  return r.aliases.some(a=>key(a)===name)||work&&key(work[1])===name||key(r.film?.title)===name||
   (r.field==='游戏与互动'||r.film)&&work&&r.kind==='重要作品'&&key(r.terms[0])===name&&!r.film?.title
 });
 if(matches.length===1)return matches[0]
}
export function findSubjects(term,limit=15){
 const word=key(term);
 if(!word)return [];
 const matches=[];
 for(const row of subjects().rows){
  let rank=row.name===word?0:row.name.startsWith(word)?1:row.name.includes(word)?2:3;
  if([...row.terms,...row.aliases,row.film?.title].some(t=>key(t)===word))rank=Math.min(rank,1);
  if(rank===3&&[row.group,row.field,...row.terms,...row.aliases,row.film?.title].some(t=>key(t).includes(word)))rank=2;
  if(rank===3)continue;
  matches.push({rank,from:row.from,locator:row.locator,terms:row.terms,observation:row.observation,film:row.film,kind:row.kind,significance:row.significance,id:row.id,topic:row.topic,field:row.field,group:row.group,url:row.url,detail:row.detail})
 }
 return matches.sort((a,b)=>a.rank-b.rank||a.topic.length-b.topic.length).slice(0,limit)
}
export function references(links){
 if(links==null)return [];
 if(!Array.isArray(links))throw Error('关联必须是数组');
 if(!links.length)return [];
 const wanted=new Set(links.map(x=>canonicalRef(x.ref)));
 const indexed=new Map(subjects().rows.filter(x=>wanted.has(x.id)).map(x=>[x.id,x]));
 return links.map(l=>{
  const r=indexed.get(canonicalRef(l.ref));
  if(!r||typeof l.why!=='string'||!l.why.trim()||!safeReference(l.source)||!l.source.startsWith('https://'))throw Error('请提供库内目标 ref、关联依据 why 和核查来源 source');
  return {ref:r.id,topic:r.topic,field:r.field,url:r.url,why:l.why.trim(),source:l.source}
 });
}
function bridges(s,rows,session){
 const links=new Map();
 for(const [i,x] of s.sessions.entries()){
  if(session!=null&&i!==session)continue;
  for(const l of (x.connections||[])){
   if(!l.ref||!l.why||!l.source)continue;
   links.set(canonicalRef(l.ref),{index:i,from:x.topic,why:l.why,source:l.source})
  }
 }
 return links.size?rows.filter(r=>links.has(r.id)).map(r=>({...r,bridge:links.get(r.id)})):[];
}
export function trails(s,index){
 const open=new Set(bridges(s,available(s).eligible,index).map(r=>r.id));
 const learned=new Map(s.sessions.map((x,i)=>[canonicalRef(x.ref),i]).filter(([id])=>id));
 return s.sessions.map((x,i)=>({index:i,topic:x.topic,next:x.next,
   links:(x.connections||[]).map(l=>({...l,ref:canonicalRef(l.ref),unseen:open.has(canonicalRef(l.ref)),studied:learned.get(canonicalRef(l.ref))}))})).filter(x=>index==null||x.index===index)
}
export function draw(s,e,date){
 if(s.pending)throw Error('本批尚未展示，请沿用已锁定的对象');
 if(s.shortage&&!(typeof e.abandon==='string'&&e.abandon.trim()))throw Error('还有部分锁定的候选。沿用 resume，明确要求放弃本批时记录 abandon');
 delete s.shortage;
 const count=e.fill?s.current.length:e.count??10;
 if(!Number.isInteger(count)||count<1||count>10)throw Error('每批可抽 1 至 10 个对象');
 const day=localDate(date),slots=e.fill?s.current.slice():Array(count).fill(null);
 const need=slots.filter(x=>!x).length;
 if(!need)throw Error('没有待补位的选题');
 const old=e.fill?s.lastBatch:null;
 const filters={};
 for(const k of ['fields','groups','forms','kinds','skip','omit','platforms','langs']){
  filters[k]=e[k]??old?.filters[k]??[];
  if(!Array.isArray(filters[k])||filters[k].some(x=>typeof x!=='string'||!x.trim()))throw Error('限制条件须为非空字符串数组')
 }
 filters.days=e.days??old?.filters.days??30;
 // An implicit 30-day default for the live slot must not turn the rest of a mix into news.
 filters.daysExplicit=e.days!=null||old?.filters.daysExplicit===true;
 filters.session=e.session??old?.filters.session??null;
 if(!Number.isInteger(filters.days)||filters.days<1||filters.days>365)throw Error('请输入 1–365 天的范围');
 const requested=e.mode??old?.mode??(filters.platforms.length||filters.langs.length?'creator':filters.forms.length?'screen':'uniform');
 const mode=requested==='mix'&&filters.daysExplicit?'recent':requested;
 const limited=mode==='recent'||(filters.daysExplicit&&mode!=='creator');
 if(mode==='screen'&&limited)throw Error('影视目录没有可按天筛选的首发日。近期影评可按影视与表演领域查阅');
 if(filters.platforms.some(p=>!platforms.includes(p)))throw Error('自媒体平台可选 B站、YouTube、小红书');
 if((filters.platforms.length||filters.langs.length)&&mode!=='creator')throw Error('限定自媒体平台或原语时请使用 creator');
 if(filters.forms.length&&mode!=='screen'&&mode!=='uniform')throw Error('限定影视类型时请用 screen 或 uniform 模式');
 if(!['mix','recent','uniform','spread','art','industry','science','screen','creator'].includes(mode))throw Error('未知模式');
 const standardPool=mode==='uniform'&&!limited;
 const source=standardPool?subjectSource(s,filters):
  limited||mode==='creator'?news():
  mode==='mix'?{origins:news().origins,version:hash(subjects().version+news().version),rows:[...subjects().rows,...news().rows]}:subjects();
 const pool=mode==='creator'?[]:standardPool?source.rows:available(s,filters,source).eligible;
 const eligible=limited?pool.filter(x=>recent(x,day,filters.days)):pool;
 if(!limited&&mode!=='mix'&&mode!=='creator'){
  const matches=({screen:screenForm,art:x=>arts.has(x.field),science:x=>sciences.has(x.field)||x.field==='日常与体育',industry:isIndustry})[mode];
  if(matches&&eligible.filter(matches).length<need)throw Error('指定范围余量不足，只有 '+eligible.filter(matches).length+' 项，所需 '+need+' 项。可指定更少的数量。')
 }
 const existing=slots.filter(Boolean).map(id=>s.shown[id-1]);
 const used=new Set(existing.map(x=>x.field)),seen=new Set(existing.map(x=>key(x.topic)));
 const outlets=new Set(existing.map(x=>x.outlet).filter(Boolean)),languages=new Set(existing.map(x=>x.lang).filter(Boolean));
 const dated=eligible.filter(x=>x.published),core=eligible.filter(permanent);
 const culture=(limited?dated:core).filter(x=>arts.has(x.field)),works=culture.filter(x=>x.kind==='重要作品'||screenForm(x)),small=core.filter(rare);
 const screens=works.filter(screenForm);
 const threads=bridges(s,eligible,filters.session);
 const ordinary=core.filter(x=>!arts.has(x.field)&&!rare(x));
 const covered=new Set(s.shown.slice(-30).map(x=>x.group));
 const recentSubjects=s.shown.slice(-60);
 const layout=e.layout||(old?.mode===mode&&old.layout)||(mode==='mix'?balancedLayout(s,true).slice(0,count):Array(count).fill(({recent:'近期',art:'文艺',screen:'影视作品',creator:'自媒体',uniform:'等概率',spread:'分散',industry:'行业',science:'理工与生活'})[mode]));
 // External draws use one-based ranks in the frozen eligible order. Never rerank them.
 const sample=e.sample;
 if(old?.external&&!sample)throw Error('原批次使用外部随机数，补位也需要新样本');
 if(standardPool&&core.length<need)throw Error('专题余量不足，符合条件的只有 '+core.length+' 项，所需 '+need+' 项。不会改抽素材。');
 if(sample!=null){
  if(!standardPool||!Array.isArray(layout)||layout.some(x=>x!=='等概率')||sample.version!==source.version||sample.size!==core.length||
   !Array.isArray(sample.ranks)||sample.ranks.length!==need||new Set(sample.ranks).size!==need||
   sample.ranks.some(n=>!Number.isInteger(n)||n<1||n>core.length)||!safeReference(sample.source))throw Error('外部抽样的版本、范围、来源或不重复序号无效');
 }
 const drawn=[],notices=[],liveSlots=[];
 if(mode==='mix'||limited){
  const snapshots=source.origins;
  if(['periodicals','voices'].some(k=>snapshots[k]?.date!==day))notices.push('近期索引未在今天更新，按原始日期筛选，非实时报道');
 }
 const order=['本周','本月','近期','延伸','行业','专论','自媒体','小众','政经社会','文史哲','理工与生活','作品','影视作品','文艺','通识','等概率','分散','盲区'];
 if(!Array.isArray(layout)||layout.length!==count||layout.some(x=>!order.includes(x)))throw Error('无效的抽取结构');
 if(mode==='creator'&&layout.some(x=>x!=='自媒体'))throw Error('限定自媒体不能混入其他对象');
 const holes=slots.map((id,i)=>i).filter(i=>!slots[i]).sort((a,b)=>order.indexOf(layout[a])-order.indexOf(layout[b]));
 const themes=new Set(existing.map(x=>key(x.theme)).filter(Boolean));
 const open=r=>!seen.has(r.name)&&(!r.theme||!themes.has(key(r.theme)));
 for(const i of holes){
  let lane=layout[i],r,angle;
  if(sample){
   r=core[sample.ranks[drawn.length]-1]
  }else if(lane==='自媒体'){
   if(!['creator','mix'].includes(mode))throw Error('此模式不含自媒体');
   liveSlots.push(i+1);continue;
  }else if(lane==='本周'||lane==='本月'||lane==='近期'){
   const period=lane==='本周'?7:lane==='本月'?30:filters.days;
   let options=dated.filter(x=>open(x)&&recent(x,day,period));
   if(mode==='mix'&&lane==='本周'&&!options.length){
    options=dated.filter(x=>open(x)&&recent(x,day,30));lane='本月';
    notices.push('过去 7 天无可用新题，改查近 30 天');
   }
   if(options.length)r=chooseNews(options,used,outlets,languages,mode==='mix'&&layout[i]==='本月'&&![...languages].some(l=>!['en','zh'].includes(l)),mode==='mix'?recentSubjects:[]);
   else if(mode==='mix'){lane='通识';notices.push('可核对日期的近期材料不足，改用长期题材')}
  }else if(lane==='延伸'){
   const list=threads.filter(x=>open(x)&&(!x.published||!outlets.has(x.outlet)));
   if(list.length)r=random(prefer(list,x=>!used.has(x.field)));
   else lane='探索';
  }
  if(!r){
   let pool=lane==='分散'?core:lane==='通识'?ordinary:lane==='作品'?works:lane==='文艺'?culture:lane==='小众'?small:lane==='探索'?core:lane==='近期'?[]:eligible;
   const focus=lane==='影视作品'||(lane==='作品'&&mode==='mix'&&
    ![...recentSubjects.slice(-30),...drawn,...existing].some(screenForm)&&screens.some(open));
   if(focus)pool=screens;
   else if(lane==='作品'&&mode==='mix'&&[...recentSubjects.slice(-20),...drawn].some(screenForm))pool=prefer(pool,x=>!screenForm(x)&&open(x));
   if(lane==='政经社会')pool=core.filter(x=>economy.has(x.field));
   if(lane==='文史哲')pool=core.filter(x=>humanities.has(x.field));
   if(lane==='专论')pool=core.filter(x=>x.kind==='思想传统'||x.field==='语言学习');
   if(lane==='行业')pool=(mode==='mix'?core:eligible).filter(isIndustry);
   if(lane==='理工与生活'){
    pool=(limited?dated:core).filter(x=>sciences.has(x.field)||x.field==='日常与体育');
    if(mode==='mix'&&!recentSubjects.slice(-30).some(x=>x.field==='日常与体育'))pool=prefer(pool,x=>x.field==='日常与体育'&&open(x));
    else if(mode==='mix')pool=prefer(pool,x=>x.field!=='日常与体育'&&open(x))
   }
   if(lane==='盲区'){
    // Balance exposure. Interest, clicks and popularity do not contribute.
    const fields=new Map(),counts=new Map();
    for(const x of recentSubjects){
     const tag=corner(x);
     if(tag)counts.set(tag,(counts.get(tag)||0)+1);
     fields.set(x.field,(fields.get(x.field)||0)+1)
    }
    const last=new Set(recentSubjects.slice(-40).map(x=>x.field));
    const absent=recentSubjects.length<40?[]:core.filter(x=>!used.has(x.field)&&!last.has(x.field)&&open(x));
    const options=absent.length?[]:[...family(core.filter(r=>corner(r)),corner)].filter(([,a])=>a.some(open));
    if(absent.length){
     const target=random([...new Set(absent.map(x=>x.field))]);
     angle=target;pool=absent.filter(x=>x.field===target)
    }else if(options.length){
     const ranked=prefer(options,([,a])=>a.some(x=>open(x)&&!used.has(x.field)));
     const score=([tag,a])=>2*(counts.get(tag)||0)+(fields.get(a[0].field)||0);
     const least=Math.min(...ranked.map(score));
     [angle,pool]=random(ranked.filter(x=>score(x)===least));
    }else{lane='探索';pool=core}
    pool=prefer(pool,x=>open(x)&&!covered.has(x.group))
   }
   let a=pool.filter(open);
   if(!a.length&&mode==='mix'){a=core.filter(open);lane='探索'}
   if(!a.length)throw Error((limited?'近 '+filters.days+' 天符合条件的未见题只有 '+drawn.length+' 个，仍需 '+(need-drawn.length)+' 个。':'')+'所选范围余量不足，不会临时拼题');
   if(lane==='小众'||lane==='探索')a=prefer(a,x=>!covered.has(x.group));
   if(lane==='通识'||lane==='探索')a=prefer(a,x=>!used.has(x.field));
   r=focus&&mode==='screen'?screenPick(a,[...existing,...drawn],recentSubjects):mode==='uniform'?random(a):weightedPick(a,used)
  }
  if(r.theme)themes.add(key(r.theme));
  used.add(r.field);seen.add(r.name);covered.add(r.group);
  if(r.outlet){outlets.add(r.outlet);languages.add(r.lang)}
  const {name,...item}=r;
  drawn.push({number:i+1,lane,...item,...(angle?{angle}:{})});
 }
 drawn.sort((a,b)=>a.number-b.number);
 const audit={version:source.version,date,day,mode,eligible:mode==='uniform'&&!limited?core.length:eligible.length,filters,layout,notices,review:true,
  ...(sample?{externalSample:{version:sample.version,size:sample.size,source:sample.source,ranks:sample.ranks,
   ...(sample.requests?{requests:sample.requests}:{})}}:{}),
  items:drawn.map(x=>[x.number,x.id,x.lane])};
 if(e.usedChannels)audit.usedChannels=e.usedChannels;
 (s.draws??=[]).push(structuredClone(audit));s.pending={slots,drawn,audit};
 if(liveSlots.length)beginLive(s,s.pending,liveSlots,date)
}

// Only the random channel order is locked at draw time. Never add a post to the permanent catalogue.
const insist=(ok,why)=>{if(!ok)throw Error(why)};
function beginLive(s,p,numbers,date){
 const f=p.audit.filters;
 const exclusions=[...effectiveFeedback(s).blocked,...f.skip];
 const deny=exclusions.map(blocker);
 const banned=x=>{
  const raw=[x.account,x.handle,x.hint,x.category,x.platform].filter(Boolean).join('|').normalize('NFKC');
  return deny.some(match=>match(key(raw),raw))
 };
 const {version,order}=planChannels(f,s.shown,numbers.length,banned,p.audit.usedChannels||[]);
 const goal=numbers.length+(numbers.length<5?1:2);
 p.live={numbers,goal,order,consumed:[],passed:[],candidates:[],reserve:{},started:date,day:localDate(date)};
 p.audit.channels=version;
 if(!order.length)finishLive(s,date)
}
export function channels(s){
 if(s.pending?.live)currentLive(s,new Date().toISOString());
 return channelBatch(s.pending?.live)
}
function currentLive(s,date){
 const live=s.pending?.live;
 insist(live,'没有需要实时审核的自媒体位置');
 insist(live.day===localDate(date)&&Date.parse(date)-Date.parse(live.started)<2*3600000,'临时审核已过期，用 renew 重新读本轮渠道');
 return live
}
export function renew(s,date){
 const p=s.pending,l=p?.live;
 insist(l&&(l.day!==localDate(date)||Date.parse(date)-Date.parse(l.started)>=2*3600000),'没有到期的审核');
 l.candidates=[];l.reserve={};l.passed=[];l.order=[...l.consumed,...l.order];l.consumed=[];l.day=localDate(date);l.started=date;
 delete p.audit.screened;delete p.audit.usedChannels
}
function allowed(s,p,items,pre=false){
 const f=p.audit.filters;
 const filters=pre?{platforms:f.platforms,skip:f.skip,omit:f.omit}:f;
 const other=[...p.drawn,...p.live.passed];
 const rows=items.map(x=>({...x,name:key(x.topic),detail:x.detail||x.creator}));
 const state={...s,shown:[...s.shown,...other.map(r=>({...r,ref:r.id,workKeys:[r.workId,r.identity]}))]};
 return new Set(available(state,filters,{version:p.audit.version,rows}).eligible.map(x=>x.id))
}
function logScreen(p,k,n=1){
 const log=p.audit.screened??={};
 log[k]=(log[k]||0)+n
}
export function intake(s,e,date){
 const p=s.pending,l=currentLive(s,date),batch=channelBatch(l);
 insist(batch.length&&Array.isArray(e.feeds)&&e.feeds.length===batch.length,'请先处理在审原作，或按本轮渠道顺序读取完整列表');
 const used=new Set();
 for(const [i,c] of batch.entries()){
  const options=nominations(c,e.feeds[i],l.day,p.audit.filters.days);
  const allow=allowed(s,p,options,true);
  let pool=options.filter(x=>allow.has(x.id)&&!used.has(x.workId));
  if(!pool.length)logScreen(p,e.feeds[i].items.length?'已见、排除或过期':'渠道不可读');
  // Collections may introduce several different authors. A prolific account gets one ticket.
  const count=c.route==='author'||l.numbers.length===1?1:Math.min(4,l.numbers.length);
  const selected=[];
  for(let j=0;pool.length&&j<count;j++){
   const authors=family(pool,x=>x.author);
   const picked=random(random([...authors.values()]));
   selected.push(picked);used.add(picked.workId);
   pool=pool.filter(x=>x.author!==picked.author)
  }
  for(const x of selected){
   l.candidates.push(x);
   const rest=options.filter(y=>!used.has(y.workId));
   if(!rest.length)continue;
   const alternate=random(prefer(rest,y=>!selected.some(z=>z.author===y.author)));
   l.reserve[x.id]=alternate;used.add(alternate.workId)
  }
 }
 (p.audit.usedChannels??=[]).push(...batch.map(x=>x.id));
 l.consumed.push(...l.order.splice(0,batch.length));
 if(!l.candidates.length&&!l.order.length)finishLive(s,date)
}
export function screen(s,e,date){
 const p=s.pending,l=currentLive(s,date);
 insist(Array.isArray(e.decisions)&&e.decisions.length&&e.decisions.length<=l.candidates.length,'请按顺序逐件审查本次抽到的原作');
 for(const d of e.decisions){
  const post=l.candidates[0];
  insist(d.ref===post.id,'不能跳过原作或临时更换审核对象');
  const before=l.passed.length;
  if(d.reason){
   insist(!d.review&&['受限','缺日期','过期','缺证','重复','推广','范围不符','已更正','内容单薄','作者不符'].includes(d.reason)&&typeof d.detail==='string'&&d.detail.trim().length>=4,'须说明未通过的具体原因');
   logScreen(p,d.reason)
  }else{
   const row={...reviewPost(post,d.review,l.day,p.audit.filters.days),verifiedAt:date};
   if(allowed(s,p,[row]).has(row.id)){
    l.passed.push(row);logScreen(p,'通过')
   }else logScreen(p,'重合或范围不符')
  }
  l.candidates.shift();
  const alternate=l.reserve[post.id];
  delete l.reserve[post.id];
  if(alternate&&before===l.passed.length&&l.passed.length<l.goal)l.candidates.push(alternate)
 }
 if(!l.candidates.length&&(l.passed.length>=l.goal||!l.order.length))finishLive(s,date)
}
function finishLive(s,date){
 const p=s.pending,l=p.live;
 const existing=p.slots.filter(Boolean).map(i=>s.shown[i-1]);
 let pool=l.passed;
 const missing=[];
 for(const n of l.numbers){
  if(!pool.length){missing.push(n);continue}
  const r=creatorPick(pool,[...existing,...p.drawn],s.shown);
  p.drawn.push({number:n,lane:'自媒体',...r});
  pool=pool.filter(x=>x.id!==r.id)
 }
 delete p.live;
 p.drawn.sort((a,b)=>a.number-b.number);
 p.audit.items=p.drawn.map(x=>[x.number,x.id,x.lane]);
 p.audit.verifiedAt=date;
 const recorded=s.draws.findLast(x=>x.date===p.audit.date);
 if(recorded)Object.assign(recorded,structuredClone(p.audit));
 if(!missing.length)return;
 if(p.audit.mode==='mix'){
  for(const n of missing)p.audit.layout[n-1]='小众';
  p.audit.notices.push('本轮没有足够可核实的自媒体原作，空位恢复小众选题');
  retry(s,{},date)
 }else{
  p.audit.notices.push('本轮还缺 '+missing.length+' 件可核实原作。保留通过项，不扩大范围。');
  s.shortage=p;delete s.pending
 }
}

export function recheck(s,e,date){
 const p=s.pending;
 const row=p?.drawn.find(r=>r.creatorId&&r.id===e.ref);
 insist(row,'请按原编号核对已经抽定的投稿');
 const report=reviewPost({...row,listed:row.evidence.published},e.review,localDate(date),p.audit.filters.days);
 insist(['lang','field','form','theme'].every(k=>report[k]===row[k]),'重新核验不可改变原作或所属范围');
 row.evidence=report.evidence;row.verifiedAt=date
}
function outsideWindow(p,date){
 const day=localDate(date),{mode,filters}=p.audit;
 return p.drawn.filter(r=>{
  if(!r.published)return false;
  const days=mode==='recent'||filters.daysExplicit?filters.days:r.lane==='本周'?7:r.lane==='本月'||r.lane==='近期'?30:null;
  return days!=null&&!recent(r,day,days)
 })
}
// Only the unoffered rows are refreshed. Expiration is neither a rejection nor a user preference.
export function refreshWindow(s,date=new Date().toISOString()){
 const p=s.pending;
 insist(p&&!p.live,'请先完成当前批次的渠道核查，或用 resume 补齐缺口');
 insist(outsideWindow(p,date).length,'本批没有超过时间范围的订阅题');
 retry(s,{},date)
}
export function finalize(s,cards,date){
 const p=s.pending;
 if(!p||p.live||p.drawn.length!==p.slots.filter(n=>!n).length||!Array.isArray(cards)||p.drawn.length!==cards.length)throw Error('请先抽取，并逐一提交原编号及对应介绍');
 const expired=outsideWindow(p,date);
 if(expired.length)throw Error('订阅题 '+expired.map(x=>x.number).join('、')+' 已超出时间范围，请先用 refreshWindow 原位补题');
 const {names:known,links:prior}=exclusions(s);
 const introductions=new Set();
 const material=new Set(p.slots.filter(Boolean).flatMap(id=>s.shown[id-1]?.workKeys||[]));
 for(const r of p.drawn){
  const c=cards.find(x=>x.number===r.number);
  if(!c||c.ref!==r.id||![c.title,c.why].every(x=>typeof x==='string'&&x.trim())||
   (c.aliases!=null&&(!Array.isArray(c.aliases)||c.aliases.some(x=>typeof x!=='string'||!key(x))))||
   !Array.isArray(c.sources)||!c.sources.length||!c.sources.every(safeReference))throw Error('编号、对象或资料不符，请检查分享短链与参数：'+r.number);
  if(r.from==='subjects'){
   if(c.title.trim()!==r.topic)throw Error('直接使用原专题名称，材料细节放入讲解 '+r.number);
   if(!c.sources.includes(r.url)&&!c.review?.sourceChange?.trim())throw Error('复核专题底本，若版本失效须记录替换理由 '+r.number);
   if(key(c.why)===key(r.detail)||key(c.why)===key(r.significance))throw Error('结合具体材料说明本讲内容，勿复述目录 '+r.number)
  }
  const labels=[r.topic,c.title,...(c.aliases||[])].map(key).filter(Boolean).map(name=>historyName(r,name));
  if(p.audit.review){
   const review=c.review;
   if(!review||![review.question,review.anchor].every(v=>typeof v==='string'&&key(v))||
    key(review.question)===key(review.anchor)||!c.sources.includes(review.source))throw Error('请核实本题能讲清的问题、具体材料和它的出处：'+r.number);
   if(c.sources.some(v=>{try{const u=new URL(v);return !u.hostname||u.username||u.password}catch{return true}}))throw Error('来源无效');
   const intro=key(c.why);
   if(!intro||intro===key(c.title)||intro===key(r.topic)||introductions.has(intro)||
    new Set(intro).size<10||new Set(key(review.anchor)).size<4||new Set(key(review.question)).size<4)
    throw Error('每题需给出具体的问题、材料和独立解释，不能重复题名或套用同一段话 '+r.number);
   introductions.add(intro);
   if(!c.sources.some(u=>!/(^|\.)(wikipedia|wikidata)\.org$/i.test(new URL(u).hostname)))
    throw Error('百科索引只能用于定位，请另核一份能讲解具体内容的原作或研究 '+r.number);
   if(r.published){
    if(review.checked!==localDate(date))throw Error('订阅题需在展示当天复核首发和后续 '+r.number);
    if(r.detail?.includes('RSS dc:date')&&!review.published)throw Error('订阅只提供标注日，请核原文首发并填写 review.published '+r.number);
    if(review.published!=null){
     const stamp=review.published;
     if(typeof stamp!=='string'||!/^\d{4}-\d\d-\d\d$/.test(stamp)||!Number.isFinite(Date.parse(stamp))||new Date(stamp).toISOString().slice(0,10)!==stamp||stamp>localDate(date))throw Error('原始发表日期不正确 '+r.number);
     if(outsideWindow({...p,drawn:[{...r,published:stamp}]},date).length)throw Error('原文首发已在窗口之外，请用 invalid 的 date-mismatch 原位补题 '+r.number)
    }
   }
  }
  if(labels.some(x=>known.has(x)))throw Error('与已展示或已学对象重名，请核实异名与版本：'+r.number);
  if(r.creatorId){
   if(prior.has(r.identity)||prior.has(r.workId)||r.theme&&prior.has('theme:'+key(r.theme)))throw Error('原作或同题材料已在其他学习中出现：'+r.number);
   if(r.theme)prior.add('theme:'+key(r.theme));
   const day=localDate(date),proof=r.evidence;
   if(!timely(proof,day,p.audit.filters.days)||proof.checked!==day||!proof.method||!r.verifiedAt||Date.parse(date)-Date.parse(r.verifiedAt)>=2*3600000)
    throw Error('请重新核实本轮投稿，实时审核已过期 '+r.number);
   if(c.review?.checked!==day||!pairedSources(r.url,c.sources)||!c.sources.includes(proof.source)||!c.sources.includes(proof.content)||
    !c.review?.limit?.trim())throw Error('自媒体请当日复核原作、实读材料、另一核对来源与证据边界 '+r.number)
  }
  for(const x of labels)known.add(x);
  if(!r.creatorId&&c.review?.theme!=null){
   insist(typeof c.review.theme==='string'&&key(c.review.theme).length>=2,'同一事件请写明稳定名称和时地');
   const theme='theme:'+key(c.review.theme);
   insist(!prior.has(theme),'该事件或问题已展示或已学，请核查有无实质进展 '+r.number);
   prior.add(theme)
  }
  const media=c.media?newWork(c.media,localDate(date)):undefined;
  const workKeys=[...new Set([r.identity,r.workId,...(media?.links||[]).flatMap(x=>[x.identity,evidenceKey(x.url)])].filter(Boolean))];
  for(const k of workKeys){
   if(material.has(k))throw Error('同一原作不能用于同批两个题目：'+r.number);
   material.add(k)
  }
  const id=s.shown.length+1;
  s.shown.push({id,ref:r.id,date,topic:r.topic,field:r.field,group:r.group,url:r.url,title:c.title,why:c.why,
   from:r.from,lane:r.lane,angle:r.angle,detail:r.detail,published:r.published&&c.review?.published||r.published,outlet:r.outlet,lang:r.lang,edition:r.edition,bridge:r.bridge,review:c.review,
   ...(r.from==='subjects'?{kind:r.kind,section:r.section,film:r.film,terms:r.terms,significance:r.significance,locator:r.locator,observation:r.observation}:{}),
   ...(r.from==='moma'?{workScope:workScope(r)}:{}),...(!r.creatorId&&c.review?.theme?{theme:c.review.theme}:{}),
   ...(r.creatorId?{creatorId:r.creatorId,platform:r.platform,creator:r.creator,account:r.account,author:r.author,theme:r.theme,
    identity:r.identity,workId:r.workId,form:r.form,discovery:r.discovery,channel:r.channel,evidence:r.evidence}:{}),
   ...(media?{media}:{}),...(workKeys.length?{workKeys}:{}),
   aliases:c.aliases||[],sources:[...new Set([r.from==='subjects'?null:r.url,...c.sources].filter(Boolean))]});
  p.slots[r.number-1]=id
 }
 s.current=p.slots;s.lastBatch={mode:p.audit.mode,external:!!p.audit.externalSample,filters:p.audit.filters,layout:p.audit.layout};delete s.pending;
}
export function disqualify(s,e,date){
 const p=s.pending;
 const idx=p?.drawn.findIndex(x=>x.id===e.ref);
 if(p?.live)throw Error('请先完成本轮自媒体审核');
 if(!p||idx<0||!['duplicate','unverifiable','excluded','bad-data','thin','date-mismatch'].includes(e.reason)||!e.detail?.trim())throw Error('只可凭具体原因补抽无效对象');
 const x=p.drawn[idx];
 if(e.reason==='date-mismatch'){
  insist(x.published&&e.source===x.url&&typeof e.published==='string'&&/^\d{4}-\d\d-\d\d$/.test(e.published)&&Number.isFinite(Date.parse(e.published))&&new Date(e.published).toISOString().slice(0,10)===e.published&&e.published<=localDate(date)&&
   outsideWindow({...p,drawn:[{...x,published:e.published}]},date).length,'请给出原报道网址和超出当前范围的真实首发日');
  p.audit.filters.omit=[...(p.audit.filters.omit||[]),x.id]
 }
 let pause=false;
 if(e.reason==='thin'){
  if(!['promotion','rolling','duplicate-angle','no-substance'].includes(e.kind)||!safeReference(e.source)||!e.source.startsWith('https://'))throw Error('初筛需注明原因类别和实际核查的网页');
  const count=p.audit.qualityReplacements??={};
  pause=(count[x.number]||0)>=2;
  if(!pause)count[x.number]=(count[x.number]||0)+1
 }
 (s.invalid??=[]).push(x.creatorId?{ref:x.id,date,reason:e.reason,creator:true}:
  {ref:x.id,topic:x.topic,url:x.url,date,reason:e.reason,detail:e.detail,from:x.from,workScope:workScope(x),version:x.from==='subjects'?subjects().version:news().version,
   ...(e.reason==='date-mismatch'?{published:e.published}:{}),
   ...(e.reason==='thin'?{kind:e.kind,source:e.source,number:x.number}:{})});
 if(e.reason==='excluded')p.audit.filters.omit=[...(p.audit.filters.omit||[]),x.id];
 p.drawn.splice(idx,1);
 p.audit.items=p.drawn.map(r=>[r.number,r.id,r.lane]);
 if(pause){
  p.audit.notices.push('同一位置连续三题都缺少实质材料，保留其他题，等待调整范围');
  s.shortage=p;delete s.pending;return
 }
 if(p.audit.externalSample){
  p.audit.notices.push('原批次来自外部抽样。用 pool 取得剩余范围，以新外部序号补原位置。');
  s.shortage=p;delete s.pending;return
 }
 retry(s,{},date)
}
export function retry(s,e,date){
 const p=s.pending||s.shortage;
 if(!p||!p.slots.includes(null))throw Error('没有待补的抽签');
 if(p.audit.externalSample&&!e.sample)throw Error('补位需要新的外部抽样');
 if(s.shortage){
  p.audit.filters={...p.audit.filters,fields:e.fields??p.audit.filters.fields,groups:e.groups??p.audit.filters.groups,forms:e.forms??p.audit.filters.forms,platforms:e.platforms??p.audit.filters.platforms,langs:e.langs??p.audit.filters.langs,days:e.days??p.audit.filters.days,daysExplicit:e.days!=null||p.audit.filters.daysExplicit===true};
  if(p.audit.mode==='mix'&&p.audit.filters.daysExplicit){
   p.audit.mode='recent';p.audit.layout=Array(p.slots.length).fill('近期')
  }
 }
 const expired=new Set(outsideWindow(p,date));
 if(expired.size){
  p.audit.notices.push('原位更新已超出时间范围的订阅题 '+[...expired].map(r=>r.number).join('、'));
  p.drawn=p.drawn.filter(r=>!expired.has(r))
 }
 p.audit.items=p.drawn.map(x=>[x.number,x.id,x.lane]);
 const copy={...s,pending:null,shortage:null,lastBatch:null,draws:[],shown:s.shown.slice(),current:p.slots.slice()};
 for(const r of p.drawn)copy.current[r.number-1]=copy.shown.push({...r,ref:r.id});
 const filters={...p.audit.filters};
 if(!filters.daysExplicit&&!['recent','creator'].includes(p.audit.mode))delete filters.days;
 try{draw(copy,{...filters,sample:e.sample,mode:p.audit.mode,layout:p.audit.layout,fill:true,usedChannels:s.shortage?[]:p.audit.usedChannels},date)}
 catch(err){
  if(!/余量不足|没有足够/.test(err.message))throw err;
  s.shortage=p;delete s.pending;return
 }
 if(copy.shortage){s.shortage=p;delete s.pending;return}
 if(copy.pending.live){p.live=copy.pending.live;p.audit.channels=copy.pending.audit.channels}
 if(copy.pending.audit.externalSample)(p.audit.replacements??=[]).push({sample:copy.pending.audit.externalSample,items:copy.pending.audit.items});
 s.draws.push(...copy.draws);p.audit.notices=[...new Set([...(p.audit.notices||[]),...(copy.pending.audit.notices||[])])];p.drawn.push(...copy.pending.drawn);p.drawn.sort((a,b)=>a.number-b.number);
 p.audit.items=p.drawn.map(x=>[x.number,x.id,x.lane]);s.pending=p;delete s.shortage
}
