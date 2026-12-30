// Long-lived data describes public routes only. Work samples exist for one draw.
import {existsSync,readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash,randomInt} from 'node:crypto';
import {safeReference,originalPage,pairedSources,evidenceKey} from './media.mjs';
const file=n=>new URL('../creators/'+n,import.meta.url);
export const platforms=['B站','小红书','YouTube'];
const fields='音乐 影视与表演 游戏与互动 设计与建筑 文学与戏剧 科学与数学 经济与商业 视觉艺术 政治与制度 生命与自然 计算与传播 当代文化与事件 社会与人类学 思想与宗教 工程与技术 历史 世界文化与手艺 日常与体育 城市与地理'.split(' ');
const valid=(ok,why)=>{if(!ok)throw Error(why)};
const sha=s=>createHash('sha256').update(s).digest('hex').slice(0,16);
const url=u=>safeReference(u)&&u.startsWith('https://')&&u.length<=1800;
const pick=a=>a[randomInt(a.length)];
const tally=a=>{const out=new Map();for(const k of a)out.set(k,(out.get(k)||0)+1);return Object.fromEntries(out)};
const isDate=s=>typeof s==='string'&&/^\d{4}-\d\d-\d\d$/.test(s)&&Number.isFinite(Date.parse(s))&&new Date(s).toISOString().slice(0,10)===s;
const age=(now,when)=>(Date.parse(now)-Date.parse(when))/86400000;
const text=(s,n=1)=>typeof s==='string'&&s.trim().length>=n&&s.length<=800&&!/(?:xsec_token|access_token|sessionid|auth_token|password)=/i.test(s);
const prefer=(a,fn)=>{const subset=a.filter(fn);return subset.length?subset:a};
const accountOK=(platform,id)=>text(id)&&({'B站':/^[1-9]\d{1,19}$/,YouTube:/^UC[\w-]{22}$/,小红书:/^[0-9a-f]{24}$/i})[platform].test(id);
export function directory(){
 // A fresh checkout has the curated routes before the first directory refresh.
 const snapshot=file('leads.json.gz');
 const data=existsSync(snapshot)?JSON.parse(gunzipSync(readFileSync(snapshot))):{rows:[],sources:[],updated:null};
 const manual=['bili.json','youtube.json','xhs.json'].flatMap(n=>JSON.parse(readFileSync(file(n),'utf8').replace(/^\uFEFF/,'')));
 const routes=new Map();
 for(const x of [...data.rows,...manual]){
  const {platform,account,profile,via,category,hint,handle,langHint,route='author'}=x;
  valid(platforms.includes(platform)&&url(profile)&&url(via)&&!x.title&&!x.url&&!x.published,'请只登记可核查的渠道');
  valid(['author','popular','section','collection'].includes(route),'未知的发现路径');
  if(route==='author')valid(accountOK(platform,account)&&profile.endsWith('/'+account),'作者渠道与账号不符');
  const id=sha(platform+'/'+(account||profile));
  routes.set(id,{...routes.get(id),id,platform,route,profile,account,category,hint,handle,langHint,via})
 }
 const rows=[...routes.values()];
 return {rows,version:sha(JSON.stringify(rows)),updated:data.updated,sources:data.sources}
}
export function report(){
 const {rows,version,updated,sources}=directory();
 return {version,updated,channels:rows.length,byPlatform:Object.fromEntries(platforms.map(p=>[p,tally(rows.filter(x=>x.platform===p).map(x=>x.route))])),
  sources,note:'统计的是渠道，不预存单件投稿。实际可用数量取决于本轮实时核查。'}
}
// Sample platforms first, then discovery paths and categories. Lists have no rank advantage.
export function planChannels(filters,history,count,blocked,omit=[]){
 const {rows,version}=directory();
 const lang=filters.langs||[],platform=filters.platforms||[],prior=history.filter(x=>x.creatorId).slice(-20);
 const seen=new Set(prior.map(x=>x.platform+':'+x.account)),last=prior.at(-1)?.platform;
 let a=rows.filter(x=>(!platform.length||platform.includes(x.platform))&&!omit.includes(x.id)&&!blocked(x));
 const order=[];
 for(let i=0;a.length&&i<Math.min(24,Math.max(6,count*3));i++){
  let options=prefer(a,x=>!seen.has(x.platform+':'+x.account));
  if(lang.length)options=prefer(options,x=>lang.includes(x.langHint));
  if(filters.fields.length)options=prefer(options,x=>filters.fields.includes(x.category));
  const counts=tally(order.map(x=>x.platform));
  const min=Math.min(...options.map(x=>counts[x.platform]||0));
  options=options.filter(x=>(counts[x.platform]||0)===min);
  if(!i&&randomInt(4))options=prefer(options,x=>x.platform!==last);
  options=groupChoice(options,x=>x.platform);
  options=groupChoice(options,x=>x.route);
  options=groupChoice(options,x=>x.category);
  const x=pick(options);
  // Re-reading the same chart in this draw must give the same sample.
  order.push(x.route==='author'?x:{...x,sample:randomInt(2**32)});
  a=a.filter(y=>y.id!==x.id)
 }
 return {version,order}
}
export function channelBatch(live){
 if(!live||live.candidates?.length)return [];
 const n=Math.min(8,Math.max(2,live.goal-live.passed.length+1));
 return live.order.slice(0,n)
}
// A feed is an observation at draw time. It grants no editorial approval.
export function nominations(channel,response,day,days){
 valid(response?.channel===channel.id&&Array.isArray(response.items)&&response.items.length<=8,'按已锁定的渠道依序提供至多八条公开投稿');
 if(!response.items.length)valid(response.checked===true&&text(response.problem,2),'请先回原渠道核查，无法取得列表时记录 checked 和原因');
 const results=[];
 for(const x of response.items){
  valid(text(x?.title)&&text(x.creator)&&url(x.url)&&accountOK(channel.platform,x.account),'投稿缺题名、原作、账号或作者');
  valid(!channel.account||channel.account===x.account,'投稿作者与锁定账号不一致');
  valid(channel.platform!=='小红书'||!new URL(x.url).search,'请先核实无参数的笔记原址');
  const page=originalPage(x.url,channel.platform,day),workId=evidenceKey(page.url);
  if(x.published!=null){
   valid(isDate(x.published),'平台发表日格式无效');
   if(x.published>day||age(day,x.published)>=days)continue
  }
  if(results.some(r=>r.workId===workId))continue;
  const creatorId=sha(workId);
  results.push({id:sha('creator/'+creatorId),creatorId,from:'creators',channel:channel.id,platform:channel.platform,
   discovery:channel.route,via:channel.profile,account:x.account,creator:x.creator,author:channel.platform+':'+x.account,
   topic:x.title,url:page.url,identity:page.identity,workId,listed:x.published})
 }
 return results
}
export function timely(e,day,days){
 if(!e||!isDate(e.published)||!isDate(e.checked)||e.published>e.checked||e.checked>day||age(day,e.published)>=days)return false;
 if(e.until&&(!isDate(e.until)||day>e.until))return false;
 if(!['即时','进展','常青','回顾'].includes(e.timing))return false;
 if(e.asOf!=null&&(!isDate(e.asOf)||e.asOf>e.published))return false;
 if(e.timing==='常青')return true;
 if(!isDate(e.asOf))return false;
 return e.timing==='回顾'||age(day,e.asOf)<Math.min(days,e.timing==='即时'?7:30)
}
export function reviewPost(post,review,day,days){
 const r=review||{};
 const {field,lang,form,published,dateBasis,asOf,timing,until,checked,method,locator,anchor,question,source,limit,update,disclosure,theme,content}=r;
 valid(checked===day&&timely(r,day,days)&&text(dateBasis,4)&&(!post.listed||published===post.listed),'请复核平台公开日、资料截至日、时效类别与本轮日期范围');
 valid(fields.includes(field)&&text(lang)&&/^[a-z]{2,3}(-[A-Za-z0-9]{2,8})*$/.test(lang),'请核实领域和原语');
 valid(['原创视频','影像评论','现场记录','访谈','图文笔记','视频笔记','文章','播客'].includes(form),'缺作品类型');
 valid(['原片','片段','字幕','作者讲稿','原文','原图文','原音频'].includes(method)&&text(locator,3)&&url(content||post.url),'只看页头、简介、榜单或章节名不能通过，请提供实读或观看位置');
 valid(!['原文','原图文'].includes(method)||['图文笔记','文章'].includes(form),'不能用外部介绍替代核看视频');
 valid(post.platform==='小红书'||!['图文笔记','文章','视频笔记'].includes(form),'视频原件与类型不符');
 valid(url(source)&&pairedSources(post.url,[post.url,source])&&(!content||evidenceKey(content)!==evidenceKey(source)),'请另给一份核实细节的材料');
 valid([anchor,question,limit,update].every(x=>text(x,6))&&new Set([anchor,question,limit,update]).size===4&&text(disclosure,2),'请区分原作观察、问题、证据边界、后续变化与利益关系');
 valid(['original','content','interest','evidence','current'].every(k=>r.checks?.[k]===true),'先核作者、内容、推广关系、证据与后续变化');
 valid(theme==null||text(theme,2),'同题标记无效');
 const evidence={via:post.via,content:content||post.url,method,locator,source,anchor,question,limit,disclosure,update,checked,published,dateBasis,timing,asOf,until,days};
 return {...post,field,lang,form,theme,group:post.platform+' · '+form,detail:[post.creator,lang,form].join(' · '),evidence}
}
// Sample distinct groups, not arbitrary numbers of works per prolific account.
function groupChoice(pool,fn){
 const groups=new Map();
 for(const x of pool){const key=fn(x);if(!groups.has(key))groups.set(key,[]);groups.get(key).push(x)}
 return pick([...groups.values()])
}
export function creatorPick(rows,batch,history){
 const prior=batch.filter(x=>x.author),recent=history.filter(x=>x.author).slice(-20);
 const seen=new Set(prior.map(x=>x.author)),old=new Set(recent.slice(-10).map(x=>x.author));
 const pool=prefer(rows,x=>!seen.has(x.author));
 const authors=new Map();
 for(const row of pool){
  if(!authors.has(row.author))authors.set(row.author,[]);
  authors.get(row.author).push(row)
 }
 // Every eligible author has exactly one ticket before balancing. A one-item
 // language is never entitled to a mandatory slot.
 const items=[...authors.values()].map(pick);
 if(randomInt(4)===0)return pick(items);
 const counts=(a,fn)=>new Map(Object.entries(tally(a.map(fn))));
 const languages=counts(prior,x=>x.lang),platformCounts=counts(prior,x=>x.platform);
 const fields=counts(batch,x=>x.field),past=counts(recent,x=>x.platform);
 const paths=counts(prior,x=>x.discovery),refs=counts(prior,x=>x.evidence?.source);
 const weights=items.map(x=>{
  const supply=(1+(platformCounts.get(x.platform)||0))*(1+(languages.get(x.lang)||0)*.65);
  const penalty=(fields.has(x.field)?2:1)*(old.has(x.author)?2:1)*(refs.has(x.evidence?.source)?3:1);
  const boost=(paths.has(x.discovery)?1:1.35)/(1+(past.get(x.platform)||0)*.09);
  return Math.max(1,Math.round(1000*boost/(supply*penalty)))
 });
 let roll=randomInt(weights.reduce((a,b)=>a+b,0));
 for(const [i,w] of weights.entries()){roll-=w;if(roll<0)return items[i]}
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 try{
  const [cmd='report',platform]=process.argv.slice(2);
  valid(!platform||platforms.includes(platform),'未知平台');
  valid(['report','channels'].includes(cmd),'可用 report 或 channels [平台]，不再维护单件投稿库');
  console.log(JSON.stringify(cmd==='report'?report():directory().rows.filter(x=>!platform||x.platform===platform),null,2))
 }catch(e){console.error(e.message);process.exitCode=1}
}
