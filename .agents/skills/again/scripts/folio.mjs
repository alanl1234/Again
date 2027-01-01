// Only the currently selected lesson is published. Text and URLs are always treated as data.
import {readFileSync,writeFileSync,existsSync,renameSync,unlinkSync} from 'node:fs';
import {resolve} from 'node:path';
import {fileURLToPath} from 'node:url';
import {localDate} from './draw.mjs';
import {depthReport,requireDepth} from './depth.mjs';
import {work,stale,ended,safeReference,sourceIdentity,evidenceKey} from './media.mjs';
const target=new URL('../../../../本讲.html',import.meta.url);
const marker='<!doctype html>\n<!-- Again | current reading -->';
const esc=x=>String(x).replace(/[&<>"']/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[ch]));
const nonempty=t=>typeof t==='string'&&t.trim().length>0;
const valid=(v,m)=>{if(!v)throw Error(m)};
const number=i=>String(i+1).padStart(2,'0');
function address(s){
 valid(nonempty(s)&&/^https:\/\/\S+$/.test(s),'外部资料应为 HTTPS 原始网址');
 const u=new URL(s);
 valid(safeReference(s)&&u.hostname,'资料网址无效或含分享短链、私密参数');
 return u.href
}
function medium(b,archive=false){
 valid(nonempty(b.caption)&&nonempty(b.credit)&&nonempty(b.src),'缺作品说明、署名或文件');
 valid(['授权','自制','开放','用户提供'].includes(b.rights),'请核对使用权限');
 if(b.type==='image'&&b.src.startsWith('https:'))return address(b.src);
 if(b.type==='image'&&/^data:image\/(?:png|webp|jpeg);base64,[\w+/=]+$/.test(b.src))return b.src;
 valid(/^file:\/\/\/[A-Za-z]:\//.test(b.src)||/^file:\/\/\/[^/]/.test(b.src),'影音请用已获授权的本地文件');
 const f=new URL(b.src);
 valid(!f.hostname,'请使用本地作品文件');
 if(b.type==='audio')valid(['用户提供','授权','自制'].includes(b.rights),'仅可使用已获授权的本地音频');
 if(!existsSync(f)){
  valid(archive,'本地作品不可用');
  return null
 }
 return f.href
}
export function checkLesson(d,{archive=false}={}){
 valid([d?.title,d?.field,d?.lead,d?.checked].every(nonempty),'缺标题、领域、导言或核对日期');
 valid(/^\d{4}-\d\d-\d\d$/.test(d.checked)&&new Date(d.checked).toISOString().slice(0,10)===d.checked&&d.checked<=localDate(),'核对日期无效');
 valid(Array.isArray(d.sources)&&d.sources.length>=2,'请提供可交叉核对的资料');
 const urls=new Set(),hosts=new Set(),refs=new Set(),warnings=[],origins=new Set();
 for(const s of d.sources){
  valid([s.title,s.by,s.kind,s.note,s.published].every(nonempty),'每份资料须标注作者或机构、题名、性质、日期与具体内容');
  const u=new URL(address(s.url));
  const id=sourceIdentity(u.href);
  const origin=evidenceKey(s.upstream?address(s.upstream):u.href);
  valid(!origins.has(origin),'同一原始材料的转载、翻译或节选只计一次');origins.add(origin);
  valid(!urls.has(id),'同一份资料不重复计入');urls.add(id);hosts.add(u.hostname.replace(/^www\./,''))
 }
 if(hosts.size===1)warnings.push('资料来自同一站点，请查明是否独立取证');
 if(d.current&&d.checked!==localDate()){
  valid(archive,'近期主题须在交付当日复核进展。仅重看原稿可用 archive');
  warnings.push('此为原核对日的历史记录，近期进展尚未复核')
 }
 valid(Array.isArray(d.sections)&&d.sections.length,'缺正文');
 let length=0,works=0,comparisons=0;
 const destinations=new Set();
 for(const part of d.sections){
  valid(nonempty(part.heading)&&Array.isArray(part.blocks)&&part.blocks.some(b=>nonempty(b.text)&&(!b.type||b.type==='text')),'每节需要标题和原创讲解');
  for(const b of part.blocks){
   valid(Array.isArray(b.refs)&&b.refs.length&&b.refs.every(n=>Number.isInteger(n)&&n>0&&n<=d.sources.length),'缺少对应出处或编号越界');
   b.refs.forEach(n=>refs.add(n));
   switch(b.type||'text'){
    case 'text':valid(nonempty(b.text),'空白段落');length+=[...b.text].length;break;
    case 'image':case 'audio':case 'video':
     if(!medium(b,archive))warnings.push('本地附件已不可用，仅保留说明与出处');
     works++;break;
    case 'listen':case 'watch':{
     const x=work(b,localDate());
     valid(x.links.filter(l=>urls.has(l.identity)||origins.has(evidenceKey(l.url))).length<2,'同一作品的备用平台不能算第二份证据');
     for(const l of x.links){
      valid(!destinations.has(l.identity),'同一材料的不同时间点或别名只需保留一次');
      destinations.add(l.identity);
      if(l.checked<d.checked||stale(l,localDate()))warnings.push('请复核较早的作品链接 '+x.title)
      if(ended(l,localDate()))warnings.push('放映窗口已过 '+x.title+' · '+l.provider)
     }
     if(x.unavailable)warnings.push(x.title+' · '+x.unavailable);
     if(x.type==='watch'&&!x.role)warnings.push('旧影像链接待核对用途和版本 '+x.title);
     works++;break
    }
    case 'practice':{
     valid(['language','music','taste','knowledge'].includes(b.mode)&&[b.cue,b.finding,b.variation].every(nonempty),'需要具体观察、示范解释及变化后的新情境');
     valid(Array.isArray(b.pair)&&b.pair.length===2&&b.pair.every(x=>nonempty(x?.label)&&nonempty(x?.material)),'对照需要两份可观察材料');
     if(b.lang!=null)valid(/^[a-z]{2,3}(-[a-z0-9]{2,8})*$/i.test(b.lang),'请标明材料的语言代码');
     if(b.mode==='language')valid(nonempty(b.lang),'请标明目标语');
     if(b.tones!=null)valid(b.mode==='music'&&Array.isArray(b.tones)&&b.tones.length===2&&b.tones.every(t=>Number.isInteger(t)&&t>=0&&t<=12)&&b.tones[0]!==b.tones[1],'听辨只比较两个不同的同时发声音程');
     if(b.colors!=null)valid(b.mode==='taste'&&Array.isArray(b.colors)&&b.colors.length===3&&b.colors.every(v=>/^#[0-9a-f]{6}$/i.test(v))&&b.colors[1].toLowerCase()!==b.colors[2].toLowerCase(),'色彩对照需一个中心色和两个不同的背景色');
     valid(b.tones||b.colors||b.pair[0].material.trim()!==b.pair[1].material.trim()||b.pair[0].label.trim()!==b.pair[1].label.trim(),'对照内容不能完全相同');
     length+=Array.from(b.cue+b.finding+b.variation).length;comparisons++;break
    }
    case 'contrast':{
     valid([b.question,b.finding,b.limit].every(nonempty),'对读请交代问题、综合判断及证据边界');
     valid(Array.isArray(b.sides)&&b.sides.length===2&&b.sides.every(x=>x&&b.refs.includes(x.ref)&&nonempty(x.observation)),'每份材料分别指出观察和来源');
     valid(new Set(b.sides.map(x=>x.ref)).size===2&&b.refs.length===2,'对读需要两份可分别回查的资料');
     valid(new Set([b.finding,b.limit,...b.sides.map(x=>x.observation)].map(x=>x.trim())).size===4,'材料观察、判断和边界不能重复');
     length+=Array.from(b.finding+b.limit+b.sides.map(x=>x.observation).join('')).length;
     comparisons++;break
    }
    case 'process':{
     valid(nonempty(b.caption)&&nonempty(b.scope)&&Array.isArray(b.stages)&&b.stages.length>=2,'请写清过程、时间或适用范围，并列出至少两个环节');
     const cited=new Set();
     for(const p of b.stages){
      valid([p.name,p.mechanism,p.constraint,p.effect].every(nonempty),'每个环节需有名称、原理、约束与影响');
      valid(Array.isArray(p.refs)&&p.refs.length&&p.refs.every(n=>b.refs.includes(n)),'请标明环节的对应来源');
      p.refs.forEach(n=>cited.add(n))
     }
     valid(b.refs.every(n=>cited.has(n)),'过程图有未对应到环节的资料');break
    }
    case 'table':
     valid(nonempty(b.caption)&&Array.isArray(b.columns)&&b.columns.length>1&&b.columns.every(nonempty)&&Array.isArray(b.rows)&&b.rows.length&&b.rows.every(row=>Array.isArray(row)&&row.length===b.columns.length&&row.every(v=>nonempty(v)||Number.isFinite(v))),'对照表请核实列名、行列数与说明');break;
    case 'bars':
     valid(nonempty(b.caption)&&nonempty(b.unit)&&Array.isArray(b.rows)&&b.rows.length>1&&b.rows.every(v=>Array.isArray(v)&&nonempty(v[0])&&Number.isFinite(v[1])&&v[1]>=0),'条形图需同口径的非负数据、单位和说明');break;
    default:throw Error('不支持的段落类型')
   }
  }
 }
 valid(refs.size===d.sources.length,'存在未引用资料，请移除或对应到正文');
 const depth=depthReport(d);warnings.push(...depth.gaps);
 return {characters:length,sources:urls.size,works,comparisons,externalLinks:destinations.size,sections:d.sections.length,depth,warnings}
}
function citation(d,refs){
 return [...new Set(refs)].map(n=>'<a class="ref" aria-label="查阅资料 '+n+'" title="'+esc(d.sources[n-1].title)+'" href="#ref'+n+'">'+n+'</a>').join('')
}
const line=vals=>vals.filter(v=>v!=null&&v!=='').map(esc).join(' · ');
const clock=n=>[...(n>=3600?[Math.floor(n/3600)]:[]),Math.floor(n/60)%60,n%60].map(x=>String(x).padStart(2,'0')).join(':');
function screening(x,c){
 const main=['正片','单集','剧集目录','作品页','原创视频','现场记录'].includes(x.role);
 const label=line([x.role,x.year,x.season!=null?'第 '+x.season+' 季':'',x.episode!=null?'第 '+x.episode+' 集':'']);
 const edition=line([x.original!==x.title?x.original:'',x.creator,x.edition,x.cut,x.language]);
 const links=x.links.slice().sort((a,b)=>Number(ended(a,localDate()))-Number(ended(b,localDate()))).map((l,i)=>{
  const position=line([l.part?'第 '+l.part+' P':'',l.start?clock(l.start)+' 起':'']);
  const terms=line([l.provider,l.access==='平台页'?'查看页面':l.access]);
  const info=line([l.by,l.region,l.language,l.subtitles,l.duration?clock(l.duration):'']);
  const date=line([l.checked,l.status==='需登录'?'登录后确认':'已核页面']);
  const expires=l.availableThrough?' data-end="'+esc(l.availableThrough)+'"':'';
  const button=ended(l,localDate())?'<b>'+esc(l.provider)+' · 放映期已过</b>':
   '<a target="_blank" rel="noopener noreferrer"'+expires+' href="'+esc(l.url)+'">'+(i?'备用 · ':'')+terms+' ↗</a>';
  const timing=line([l.availableThrough?'放映至 '+l.availableThrough:'',stale(l,localDate())?'核页已满 30 天，建议复核':'']);
  return '<div class="entry"><div class="platforms">'+button+'</div><div class="meta">'+(position?'<b>'+position+'</b><br>':'')+info+(timing?'<br><b>'+timing+'</b>':'')+
   (l.episodeMapping?'<div><b>分集对应</b>　'+esc(l.episodeMapping)+'</div>':'')+
   '<details><summary>版本依据 · '+date+'</summary><div>'+line([l.origin,l.pageTitle])+'</div><div>'+esc(l.basis)+'</div></details></div></div>'
 }).join('');
 const lookup=x.lookup||[x.original||x.title,x.year,x.creator,x.season!=null?'S'+x.season:'',x.episode!=null?'E'+x.episode:'',x.cut].filter(Boolean).join(' ');
 const help=x.unavailable?'<b>'+esc(x.unavailable)+'</b> · 可在站内查找':'链接失效时可查找';
 const inner='<h3>'+esc(x.title)+'</h3><div class="meta">'+edition+'</div><div class="cue">'+esc(x.cue)+c+'</div>'+links+
  '<div class="meta lookup">'+help+'「'+esc(lookup)+'」</div>';
 return '<aside class="work screening'+(main?'':' extra')+'">'+(x.spoiler?'<details class="spoiler"><summary>含剧透 · '+label+'　展开查看</summary>'+inner+'</details>':'<small>'+label+'</small>'+inner)+'</aside>'
}
function block(d,b,archive){
 const html=content(d,b,archive);
 if(!b.spoiler||b.type==='watch'&&b.role)return html;
 return '<details class="spoiler"><summary>含剧透 · 展开查看</summary>'+html+'</details>'
}
function content(d,b,archive){
 const c=citation(d,b.refs);
 if(!b.type||b.type==='text')return '<p>'+esc(b.text)+c+'</p>';
 if(b.type==='practice'){
  const cards=b.pair.map(({label,material},i)=>{
   const swatch=b.colors?'<div aria-label="中心色 '+esc(b.colors[0])+'，背景 '+esc(b.colors[i+1])+'" role="img" class="surround" style="background:'+esc(b.colors[i+1])+'"><span style="background:'+esc(b.colors[0])+'"></span></div>':'';
   const sound=b.tones?'<button type="button" data-interval="'+b.tones[i]+'">▷ 听 '+(i?'B':'A')+'</button>':
    b.mode==='language'?'<button type="button" data-speak>▷ 本机朗读</button>':'';
   const lang=b.lang?' lang="'+esc(b.lang)+'"':'';
   return '<div><small>'+esc(label)+'</small>'+swatch+sound+'<div class="sample" dir="auto"'+lang+'>'+esc(material)+'</div></div>'
  }).join('');
  const meta=b.tones?'<div class="meta" role="status">本地合成的两个同时发声的纯音，点击试听。</div>':
   b.mode==='language'?'<div class="meta" role="status">仅用设备本地合成语音辅助跟读，口音和语调以原声为准。</div>':'';
  return '<aside class="practice"><h3>'+esc(b.cue)+c+'</h3><div class="pair">'+cards+'</div>'+meta+
   '<details><summary>展开看其中的区别</summary><p>'+esc(b.finding)+'</p><div class="variation">'+esc(b.variation)+'</div></details></aside>'
 }
 if(b.type==='contrast'){
  const evidence=b.sides.map(({ref,observation})=>{
   const x=d.sources[ref-1];
   return '<div><small>'+line([x.kind,x.lang])+'</small><h4>'+esc(x.by)+citation(d,[ref])+'</h4><div>'+esc(observation)+'</div>'+
    '<a class="original" target="_blank" rel="noreferrer noopener" href="'+esc(address(x.url))+'">'+esc(x.title)+' ↗</a></div>'
  }).join('');
  return '<figure class="contrast"><small>材料对读</small><h3>'+esc(b.question)+'</h3><div class="sides">'+evidence+'</div><div class="finding">'+esc(b.finding)+'</div>'+
   '<details open><summary>证据的边界</summary>'+esc(b.limit)+'</details></figure>'
 }
 if(b.type==='process'){
  const steps=b.stages.map((p,i)=>'<li><small>'+number(i)+'</small><div><h3>'+esc(p.name)+citation(d,p.refs)+'</h3><div>'+esc(p.mechanism)+'</div><details open><summary>约束与影响</summary><div>'+esc(p.constraint)+'</div><div class="impact">'+esc(p.effect)+'</div></details></div></li>').join('');
  return '<figure class="process"><figcaption><b>'+esc(b.caption)+'</b><br>'+esc(b.scope)+'</figcaption><ol>'+steps+'</ol></figure>'
 }
 if(b.type==='listen'||b.type==='watch'){
  const x=work(b,localDate()),listen=x.type==='listen';
  if(x.role)return screening(x,c);
  const title='<small>'+(listen?'听这段':'旧影像链接 · 版本与用途待复核')+'</small><h3>'+esc(x.title)+'</h3><div class="meta">'+esc(x.creator)+' · '+esc(x.edition)+'</div><div class="cue">'+esc(x.cue)+c+'</div>';
  if(x.unavailable)return '<aside class="work">'+title+'<div class="meta"><b>'+esc(x.unavailable)+'</b> · 可在站内查找「'+esc(x.lookup)+'」</div></aside>';
  const buttons=x.links.map((l,i)=>{
   const label=l.access==='平台页'?'':(' · '+esc(l.access));
   return '<a target="_blank" rel="noopener noreferrer" href="'+esc(l.url)+'">'+(i?'备用 · ':'')+esc(l.provider)+label+' ↗</a>'
  }).join('');
  const dates=x.links.map(l=>line([l.provider,'核页于 '+l.checked,stale(l,localDate())?'已满 30 天，需复核':''])).join('<br>');
  return '<aside class="work">'+title+'<div class="platforms">'+buttons+'</div><div class="meta">'+dates+'<br>播放权限以平台为准</div></aside>'
 }
 let body;
 if(b.type==='table'){
  const cells=(a,tag)=>'<tr>'+a.map(v=>'<'+tag+'>'+esc(v)+'</'+tag+'>').join('')+'</tr>';
  body='<div class="scroll" tabindex="0"><table><thead>'+cells(b.columns,'th')+'</thead><tbody>'+b.rows.map(r=>cells(r,'td')).join('')+'</tbody></table></div>';
 }else if(b.type==='bars'){
  const max=Math.max(1e-300,...b.rows.map(x=>x[1]));
  body='<div class="bars">'+b.rows.map(([k,v])=>'<div><span>'+esc(k)+'</span><b>'+esc(v)+' '+esc(b.unit)+'</b><i style="width:'+(v/max*100)+'%"></i></div>').join('')+'</div>';
 }else{
  const raw=medium(b,archive);
  if(!raw)return '<figure><div class="missing">本地附件已不可用。可查看原始出处。</div><figcaption>'+line([b.caption,b.credit])+c+'</figcaption></figure>';
  const src=esc(raw);
  body=b.type==='image'?'<button class="zoom" aria-label="放大作品"><img loading="lazy" src="'+src+'" alt="'+esc(b.caption)+'"></button>':
   '<'+b.type+' controls preload="metadata" src="'+src+'"></'+b.type+'>';
  body+='<div class="missing" hidden>这份材料无法直接显示，请查看下方原始出处。</div>'
 }
 return '<figure>'+body+'<figcaption>'+esc(b.caption)+(b.credit?'　'+esc(b.credit):'')+c+'</figcaption></figure>'
}
const css=String.raw`
:root{--paper:#faf9f5;--ink:#182a28;--muted:#526560;--line:#cdd4cd;--red:#ac422a;--serif:Georgia,'Source Han Serif SC','Songti SC','SimSun',serif}
*{box-sizing:border-box}html{scroll-padding-top:5rem}body{margin:0;background:var(--paper);color:var(--ink);font:16px/1.7 'Segoe UI','Microsoft YaHei',sans-serif;overflow-wrap:anywhere}
a{color:inherit;text-underline-offset:.25em}a:hover,nav a.active,nav a:focus{color:var(--red)}
button{color:inherit;font:inherit;background:none;cursor:pointer;border:0}a:focus-visible,button:focus-visible{outline:2px solid var(--red)}
header{position:sticky;z-index:3;top:0;background:var(--paper);border-bottom:1px solid var(--line)}
header div,.wrap{width:min(1160px,90%);margin:auto}
header div{display:flex;align-items:center;justify-content:space-between;gap:20px;min-height:60px;font-size:14px}
.logo{font:italic bold 31px/1 Georgia;letter-spacing:-1.6px;text-decoration:none}.logo span,.eyebrow,section small,.ref,.tag{color:var(--red)}
header a:last-child{margin-left:auto}#meter{position:absolute;pointer-events:none;bottom:-1px;left:0;min-height:0;height:3px;background:var(--red);width:0}
.intro{display:grid;grid-template-columns:21% 1fr;gap:4%;align-items:baseline;padding:clamp(36px,6vw,88px) 0 44px;margin-bottom:38px;border-bottom:2px solid var(--ink)}
.eyebrow{font-size:15px;letter-spacing:.14em;font-weight:600}.eyebrow time{display:block;font:13px/2 'Segoe UI',sans-serif;letter-spacing:.02em;color:var(--muted);margin-top:8px}
h1,h2,h3,p{margin:0}h1,h2,h3,.lead,article p{font-family:var(--serif)}
h1{font-size:clamp(34px,4.5vw,68px);line-height:1.24;letter-spacing:-.02em;text-wrap:balance}
.lead{max-width:39em;font-size:clamp(18px,1.6vw,22px);line-height:1.8;margin-top:22px;color:var(--muted)}
main{display:grid;grid-template-columns:21% minmax(0,760px);gap:4%;align-items:start;padding-bottom:80px}
nav{position:sticky;top:90px;max-height:75vh;overflow:auto;color:var(--muted);font-size:14px;padding-right:12px}
nav a{display:flex;text-decoration:none;padding:.68em 0;border-top:1px solid var(--line);gap:16px}
small,nav i,.tag{letter-spacing:.08em;font:600 13px/1.75 'Segoe UI','Microsoft YaHei',sans-serif}
article{min-width:0}section+section{border-top:1px solid var(--line);margin-top:52px;padding-top:32px}
.archive{border-left:4px solid var(--red);padding:14px 18px;margin-top:18px;background:#f3eee6}
article .spoiler>summary{cursor:pointer;color:var(--red);font-size:16px;padding:.5em 0}
[id*="-block"]:target{outline:2px solid var(--line);outline-offset:5px}
h2{font-size:clamp(25px,2.2vw,36px);line-height:1.4;margin:.3em 0 .75em}
article p{font-size:clamp(18px,1.5vw,21px);line-height:1.95;letter-spacing:.018em;margin:1.15em 0}
.ref{display:inline-block;padding:0 4px;min-width:20px;text-align:center;vertical-align:super;font:600 13px/1.4 'Segoe UI';text-decoration:none;border-bottom:1px solid;margin:0 2px}
figure{margin:32px 0}figure img,video,audio,.zoom{display:block;width:100%;padding:0}.zoom{cursor:zoom-in}figure img,video{max-height:75vh;object-fit:contain;background:#eceee8}
figcaption,.missing{font:15px/1.8 'Segoe UI','Microsoft YaHei',sans-serif;color:var(--muted);padding:12px 0;border-bottom:1px solid var(--line)}
.scroll{overflow-x:auto}table{border-collapse:collapse;width:100%;font-size:16px}td,th{padding:12px;min-width:8em;border-bottom:1px solid var(--line);text-align:left;vertical-align:top}th{background:#e6ebe4}
.bars div{display:grid;grid-template-columns:1fr auto;gap:8px;padding:.55em 0}.bars i{grid-column:1/3;height:10px;background:#28645b}
#sources{border-top:2px solid var(--ink)}.source{padding:24px 0;border-top:1px solid var(--line)}.source:target{background:#eeeadd}
h3{font-size:21px;line-height:1.5;margin:8px 0}article .source p{font:16px/1.8 'Segoe UI','Microsoft YaHei',sans-serif;margin:.55em 0}
.meta,.back{font-size:14px;color:var(--muted)}.back{display:inline-block;margin-right:14px}
.process ol{list-style:none;padding:0;margin:0}.process li{display:grid;grid-template-columns:2.5em minmax(0,1fr);padding:20px 0;border-bottom:1px solid var(--line)}.process h3{margin-top:0}.process b{font-size:18px;color:var(--ink)}.process summary{cursor:pointer;font-weight:600;color:#225950;margin-top:12px;padding:5px 0}.impact{padding:8px 12px;border-left:2px solid #28645b;margin-top:10px;background:#eaf0eb}
dialog{padding:0;border:0;max-width:96vw;max-height:94vh;background:#f6f5ef}dialog img{display:block;max-width:94vw;max-height:84vh;object-fit:contain}dialog::backdrop{background:#0e1b1bd9}dialog button{float:right;padding:9px 22px}
@media(max-width:780px){.intro,main{display:block}.intro{margin-bottom:16px;padding-bottom:24px}.eyebrow time{display:inline;margin-left:14px}.eyebrow{margin-bottom:12px}
nav{position:static;display:flex;gap:22px;overflow-x:auto;max-height:none;margin-bottom:22px}nav a{flex:none;gap:6px;border:0}header div{min-height:52px}.logo{font-size:27px}section+section{margin-top:35px;padding-top:22px}article p{line-height:1.88}}
@media print{header,nav,dialog,.back{display:none}main,.intro{display:block}.wrap{width:100%}figure{break-inside:avoid}article p{font-size:12pt}h2,h3{break-after:avoid}.source h3 a:after{content:'  (' attr(href) ')';font:10pt sans-serif}}
`;
const workStyles='.work{border-left:4px solid #246159;background:#eaf0eb;padding:22px clamp(16px,3vw,30px);margin:32px 0}.work h3{margin:.25em 0;font-size:24px}.cue{margin:16px 0;font-size:17px;line-height:1.85}.platforms{display:flex;flex-wrap:wrap;gap:.6em;margin-bottom:12px}.platforms a{display:inline-block;border:1px solid #214e47;color:#214e47;padding:.52em 1em;text-decoration:none;font-size:15px}.platforms a:first-child{background:#214e47;color:white}.platforms a:hover{background:#143b35;color:white}';
const screenStyles=`
.practice{margin:32px 0;padding:20px 0;border-block:1px solid var(--line)}.practice h3{font-size:22px}
.pair{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;margin:18px 0}
.pair>div{padding:18px;background:#eeeee7;border-radius:6px}.sample{white-space:pre-line;font:22px/1.6 var(--serif);margin-top:8px}
.surround{display:grid;place-items:center;aspect-ratio:1.45;margin:10px 0}.surround span{width:32%;aspect-ratio:1}
.practice button{display:block;background:#21574e;color:white;border-radius:24px;padding:.4em 1.1em;margin:12px auto}
.practice summary{color:#913822;cursor:pointer;padding-top:12px}.variation{padding:12px 18px;border-left:3px solid #21574e;background:#eaf0eb}
@media(max-width:540px){.pair{grid-template-columns:1fr}.pair>div{padding:14px}.sample{font-size:20px}}
.contrast{border-block:2px solid var(--ink);padding:20px 0 24px}.contrast h3{font-size:24px;text-wrap:balance}.sides{margin:20px 0;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}.sides>div{display:flex;flex-direction:column;padding:18px;background:#eaf0eb}.sides>div+div{background:#f3eee6}.sides h4{font:600 19px/1.65 var(--serif);margin:4px 0 10px}.original{display:block;font-size:14px;color:#264b47;margin-top:auto;padding-top:15px}.finding{font:600 18px/1.85 var(--serif);margin:1em 0}.contrast details{font-size:15px;color:var(--muted);padding-top:12px;border-top:1px solid var(--line)}.contrast summary{cursor:pointer;font-weight:600;margin-bottom:6px}
@media(max-width:640px){.sides{grid-template-columns:1fr}.contrast h3{font-size:21px}}
.screening.extra{background:#f3eee6;border-color:#a04b2b}.screening summary{cursor:pointer;padding:.3em 0}.screening .spoiler>summary{font-size:15px;color:#933c24;font-weight:600}.screening .entry{display:grid;grid-template-columns:minmax(150px,auto) 1fr;align-items:start;gap:1.2em;border-top:1px solid #c3d0c8;padding:16px 0}.screening .platforms{margin:0}.screening .entry+.entry a{background:none;color:#214e47}.entry .meta b,.lookup b{color:var(--ink)}.entry details div{margin:.4em auto}.lookup{padding-top:10px;border-top:1px solid #c3d0c8}.entry summary:focus-visible,.spoiler summary:focus-visible{outline:2px solid var(--red)}
@media(max-width:640px){.screening .entry{display:block}.entry .platforms{margin-bottom:8px}.screening h3{font-size:21px}}
`;
const behavior=String.raw`
const one=q=>document.querySelector(q),all=q=>[...document.querySelectorAll(q)];
const sections=all('section'),links=all('nav a'),meter=one('#meter');
let audioContext,playing;
for(const button of all('[data-speak]'))button.onclick=()=>{
 const sample=button.parentElement.querySelector('.sample'),lang=sample.lang.toLowerCase();
 const status=button.closest('.practice').querySelector('[role=status]');
 try{
  const local=speechSynthesis.getVoices().filter(v=>v.localService);
  const voice=local.find(v=>v.lang.toLowerCase()===lang)||(!lang.includes('-')&&local.find(v=>v.lang.toLowerCase().split('-')[0]===lang));
  if(!voice)throw Error();
  const line=new SpeechSynthesisUtterance(sample.textContent);line.lang=voice.lang;line.voice=voice;
  line.onerror=()=>{status.textContent='本机朗读不可用，请参考原声材料。'};
  status.textContent='本机合成语音 · '+voice.lang;speechSynthesis.speak(line)
 }catch{status.textContent='没有可用的本地匹配语音。可直接看原文或听原声。'}
};
for(const button of all('[data-interval]'))button.onclick=async()=>{
 const status=button.closest('.practice').querySelector('[role=status]');
 try{
  audioContext??=new AudioContext();
  await audioContext.resume();
  const ctx=audioContext,t=ctx.currentTime;
  if(playing)playing.disconnect();
  const gain=ctx.createGain();playing=gain;gain.connect(ctx.destination);
  gain.gain.setValueAtTime(0,t);gain.gain.linearRampToValueAtTime(.065,t+.035);
  gain.gain.setValueAtTime(.065,t+.92);gain.gain.linearRampToValueAtTime(0,t+1.12);
  const halfSteps=Number(button.dataset.interval);
  for(const hz of [220,220*2**(halfSteps/12)]){
   const o=ctx.createOscillator();o.frequency.value=hz;o.connect(gain);o.start(t);o.stop(t+1.13)
  }
  status.textContent=button.textContent.slice(-1)+' · 220 Hz 与 '+(220*2**(halfSteps/12)).toFixed(2)+' Hz 同时发声';
 }catch{status.textContent='此环境无法播放示范，可展开下方的听辨说明。'}
};
function track(){
 const y=document.documentElement.scrollHeight-innerHeight;
 meter.style.width=(y<=0?100:Math.min(100,100*scrollY/y))+'%';
 let i=sections.findLastIndex(x=>x.getBoundingClientRect().top<innerHeight*.38);
 if(y-scrollY<4)i=links.length-1;
 links.forEach((l,j)=>l.classList.toggle('active',j===Math.max(i,0)))
}
const dialog=one('dialog');
const now=new Date(),today=[now.getFullYear(),String(now.getMonth()+1).padStart(2,'0'),String(now.getDate()).padStart(2,'0')].join('-');
for(const a of all('a[data-end]'))if(a.dataset.end<today)a.replaceWith(document.createTextNode('放映期已过，请重新核对'));
for(const btn of all('.zoom'))btn.onclick=()=>{
 const img=btn.querySelector('img').cloneNode();img.loading='eager';dialog.querySelector('div').replaceChildren(img);dialog.showModal()
};
dialog.onclick=()=>dialog.close();
for(const item of all('figure img,audio,video')){
 const fail=()=>{const f=item.closest('figure');f.querySelector('.missing').hidden=false;(item.closest('.zoom')||item).style.display='none'};
 item.addEventListener('error',fail);
 if(item.error||item.tagName==='IMG'&&item.complete&&!item.naturalWidth)fail()
}
document.addEventListener('toggle',track,true);
addEventListener('scroll',track,{passive:true});addEventListener('resize',track);addEventListener('load',track);track()
`;
export function renderLesson(d,{archive=false}={}){
 checkLesson(d,{archive});
 const notice=archive?'<aside class="archive" role="note"><b>历史原稿 · '+esc(d.checked)+'</b>　按当时的材料重读。此后进展和访问条件未重新核对。</aside>':'';
 const nav=d.sections.map((s,i)=>`<a href="#part${i}"><i>${number(i)}</i>${esc(s.heading)}</a>`).join('');
 const body=d.sections.map((s,i)=>`<section id="part${i}"><small>${number(i)} / ${number(d.sections.length-1)}</small><h2>${esc(s.heading)}</h2>${s.blocks.map((b,j)=>block(d,b,archive).replace(/^<(\w+)/,'<$1 id="part'+i+'-block'+j+'"')).join('\n')}</section>`).join('\n');
 const sources=d.sources.map((s,i)=>{
  const back=d.sections.flatMap((p,k)=>p.blocks.flatMap((b,j)=>b.refs.includes(i+1)?
   ['<a class="back" href="#part'+k+'-block'+j+'">回到 '+number(k)+' · '+number(j)+(b.spoiler?'（含剧透）':'')+' ↑</a>']:[])).join('');
  const origin=s.upstream?'<a target="_blank" rel="noopener noreferrer" href="'+esc(address(s.upstream))+'">追溯原件 ↗</a>　':'';
  return `<div class="source" id="ref${i+1}"><span class="tag">${number(i)}　${esc(s.kind)}</span><h3><a rel="noreferrer noopener" target="_blank" href="${esc(address(s.url))}">${esc(s.title)} ↗</a></h3><div class="meta">${line([s.by,s.published,s.lang])}</div><p>${esc(s.note)}</p>${origin}${back}</div>`
 }).join('\n');
 return `${marker}
<html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="referrer" content="no-referrer"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; base-uri 'none'; form-action 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; media-src file:; img-src https: data: file:">
<title>${esc(d.title)} · Again</title><style>${css+workStyles+screenStyles}</style></head>
<body id="top"><header><div><a class="logo" href="#top">Again<span>.</span></a><a href="#sources">资料对读　${d.sources.length} ↘</a></div><div id="meter"></div></header>
<div class="wrap">${notice}<div class="intro"><div class="eyebrow">${esc(d.field)}<time>核对至 ${esc(d.checked)}</time></div><div><h1>${esc(d.title)}</h1><p class="lead">${esc(d.lead)}</p></div></div>
<main><nav aria-label="本讲目录">${nav}<a href="#sources">资料对读</a></nav><article>${body}
<section id="sources"><small>AGAIN / SOURCES</small><h2>资料对读</h2>${sources}<a class="back" href="#top">回到篇首 ↑</a></section></article></main></div>
<dialog aria-label="查看作品"><div></div><button type="button">关闭 ×</button></dialog><script>${behavior}</script></body></html>`
}
export function publish(d,options){
 const html=renderLesson(d,options);
 if(existsSync(target))valid(readFileSync(target,'utf8').startsWith(marker),'本讲.html 不是 Again 生成的，请保留原文件');
 const stage=new URL('.Again排版中',target);
 writeFileSync(stage,html,{flag:'wx'});
 try{renameSync(stage,target)}catch(e){unlinkSync(stage);throw e}
 return fileURLToPath(target)
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 try{
  const cmd=process.argv[2];
  valid(['check','publish'].includes(cmd),'请选择 check 或 publish');
  const d=JSON.parse(readFileSync(0,'utf8').replace(/^\uFEFF/,''));
  const report=checkLesson(d);
  if(cmd==='publish'){requireDepth(d);report.file=publish(d)}
  console.log(JSON.stringify(report))
 }catch(err){console.error(err.message);process.exitCode=1}
}
