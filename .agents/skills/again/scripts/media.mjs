// Public work pages only. No players, cookies or automatic network requests.
import {readFileSync} from 'node:fs';
import {fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
const valid=(test,why)=>{if(!test)throw Error(why)};
const text=s=>typeof s==='string'&&s.trim().length>0;
const shortHost=h=>/(^|\.)(?:b23\.tv|xhslink\.com|bili2233\.cn)$/i.test(h);
export function safeReference(url){
 try{
  const u=new URL(url);
  return text(url)&&/^https?:\/\/[^\s\\]+$/i.test(url)&&!u.username&&!u.password&&!shortHost(u.hostname)&&
   ![...u.searchParams.keys()].some(k=>/^(?:xsec_|access_token|token$|sessionid$|auth_token|signature$|password$|share_from_user_hidden|share_id$)/i.test(k))&&
   !/[?&#](?:xsec_token|access_token|token|auth_token|password|sessionid)=/i.test(decodeURIComponent(u.hash))
 }catch{return false}
}
export function stale(link,today){
 return (Date.parse(today)-Date.parse(link.checked))/86400000>=30
}
export const ended=(link,today)=>!!link.availableThrough&&link.availableThrough<today;
// A timestamp or part number is not a new source.
export function evidenceKey(raw){
 const u=new URL(raw);
 if(/(^|\.)(?:youtube\.com|youtu\.be|bilibili\.com|vimeo\.com|xiaohongshu\.com)$/.test(u.hostname)){
  u.hash='';
  for(const k of [...u.searchParams.keys()])if(k!=='v')u.searchParams.delete(k)
 }
 return sourceIdentity(u.href)
}
export function pairedSources(primary,urls){
 if(!safeReference(primary)||!Array.isArray(urls)||!urls.includes(primary))return false;
 const id=evidenceKey(primary);
 return urls.some(u=>safeReference(u)&&u.startsWith('https://')&&evidenceKey(u)!==id)
}
// NetEase uses both hash routes and ordinary paths for the same recording.
function neteaseRoute(url){
 const route=url.hash.startsWith('#/')?new URL(url.hash.slice(1),url.origin):url;
 if(route.origin!==url.origin||route.searchParams.getAll('id').length!==1)return null;
 const part=route.pathname.replace(/^\/(?:m\/)?/,'').replace(/\/$/,'');
 const id=route.searchParams.get('id');
 if(!['song','album','program','mv','video'].includes(part)||!/^[1-9]\d*$/.test(id))return null;
 return {part,href:'https://music.163.com/'+part+'?id='+id}
}
export function sourceIdentity(raw){
 const url=new URL(raw);
 const h=url.hostname;
 if(/(^|\.)music\.163\.com$/.test(h)){
  const route=neteaseRoute(url);
  if(route)return route.href
 }
 url.hash='';
 if(/(^|\.)(?:youtu\.be|youtube\.com|xiaohongshu\.com|bilibili\.com|vimeo\.com)$/.test(h)){
  try{return cleanLink({url:raw,access:'平台页',checked:'2000-01-01'},'watch','2000-01-01').identity}catch{}
 }
 for(const k of [...url.searchParams.keys()])if(/^(?:utm_|si$|spm|feature$|share_|gclid$|fbclid$)/i.test(k))url.searchParams.delete(k);
 return url.href
}
const labels=new Map(Object.entries({
 'music.163.com':'网易云音乐','y.qq.com':'QQ 音乐','music.apple.com':'Apple Music',
 'open.spotify.com':'Spotify','music.youtube.com':'YouTube Music','youtu.be':'YouTube',
 'youtube.com':'YouTube','bilibili.com':'哔哩哔哩','vimeo.com':'Vimeo',
 'soundcloud.com':'SoundCloud','bandcamp.com':'Bandcamp','iqiyi.com':'爱奇艺',
 'v.qq.com':'腾讯视频','youku.com':'优酷','1905.com':'1905 电影网','mubi.com':'MUBI',
 'mgtv.com':'芒果TV','netflix.com':'Netflix','xiaohongshu.com':'小红书',
 'tv.cctv.com':'央视网','tv.apple.com':'Apple TV','ixigua.com':'西瓜视频'
}));
const accesses=['平台页','免费','会员','租购','片段','预告','试听','试看','需登录','地区限制'];
const partial=x=>['片段','预告','试听'].includes(x.access);
const types=new Set(['正片','单集','剧集目录','片段','预告','访谈','幕后','讲座','现场记录','原创视频','解说','二创','图文笔记','视频笔记','作品页']);
const origins=['片方','授权平台','主创','机构','原创作者','评论者','转载'];
const episodes=['season','episode','year'];
const allowedHosts={
 'youtube.com':['youtube.com','m.youtube.com'],'music.youtube.com':['music.youtube.com'],'youtu.be':['youtu.be'],
 'bilibili.com':['bilibili.com','m.bilibili.com'],'xiaohongshu.com':['xiaohongshu.com','m.xiaohongshu.com'],
 'iqiyi.com':['iqiyi.com','m.iqiyi.com'],'youku.com':['v.youku.com'],'v.qq.com':['v.qq.com'],
 'netflix.com':['netflix.com'],'tv.apple.com':['tv.apple.com'],'mgtv.com':['mgtv.com','m.mgtv.com'],
 '1905.com':['1905.com','www.1905.com','vip.1905.com'],'mubi.com':['mubi.com'],'ixigua.com':['ixigua.com']
};
function seconds(v){
 if(v==null)return null;
 valid(/^(?:\d{1,7}|(?=\d)(?:\d{1,3}h)?(?:\d{1,3}m)?(?:\d{1,6}s)?)$/.test(v),'时间点格式不正确');
 return /^\d+$/.test(v)?Number(v):[...v.matchAll(/(\d+)([hms])/g)].reduce((n,[,num,s])=>n+Number(num)*({h:3600,m:60,s:1})[s],0)
}
function locate(u,site,role){
 const host=u.hostname.replace(/^www\./,'');
 if(allowedHosts[site])valid(allowedHosts[site].includes(host),'需要正式的作品页域名');
 const path=decodeURIComponent(u.pathname);
 const one=k=>{valid(u.searchParams.getAll(k).length<=1,'链接含有重复的定位参数');return u.searchParams.get(k)};
 const time=()=>seconds(one('t')??one('start')??(u.hash.startsWith('#t=')?u.hash.slice(3):null));
 if(['youtube.com','music.youtube.com','youtu.be'].includes(site)){
  const id=site==='youtu.be'?path.match(/^\/([\w-]{11})\/?$/)?.[1]:path==='/watch'?one('v'):path.match(/^\/(?:shorts|live)\/([\w-]{11})\/?$/)?.[1];
  valid(id&&/^[\w-]{11}$/.test(id),'需要 YouTube 单条视频，不能使用列表或频道');
  const t=time();u.href='https://'+(site==='music.youtube.com'?site:'www.youtube.com')+'/watch?v='+id;
  if(t!=null)u.searchParams.set('t',t);
  return {identity:'yt:'+id,start:t}
 }
 if(site==='bilibili.com'){
  const result=path.match(/^\/(video|bangumi\/play|cheese\/play)\/(BV[0-9A-Za-z]{10}|av[1-9]\d*|(?:ss|ep)[1-9]\d*)\/?$/);
  valid(result&&((result[1]==='video')===/^(?:BV|av)/.test(result[2])),'请使用 B 站具体视频、单集或剧集目录');
  const [,section,id]=result;
  valid(!id.startsWith('ss')||!role||['剧集目录','作品页'].includes(role),'整季地址不能当作单集或正片');
  const p=one('p'),t=time();
  valid(!p||section==='video'&&/^[1-9]\d{0,4}$/.test(p),'分 P 编号不正确');
  u.href='https://www.bilibili.com/'+section+'/'+id;
  if(p&&p!=='1')u.searchParams.set('p',p);
  if(t!=null)u.searchParams.set('t',t);
  return {identity:'bili:'+section+':'+id+':'+(p||1),part:p?Number(p):null,start:t}
 }
 if(site==='xiaohongshu.com'){
  const m=path.match(/^\/(?:explore|discovery\/item)\/([0-9a-f]{24})\/?$/i);
  valid(m,'请定位到小红书的具体笔记，不接受主页或搜索页');
  valid(!['正片','单集','剧集目录'].includes(role),'社区笔记不能标为正片或单集');
  u.search='';u.hash='';
  return {identity:'xhs:'+m[1].toLowerCase()}
 }
 const patterns={
  'iqiyi.com':/^\/(?:v|w|a)_[\w-]+\.html$/,
  'v.qq.com':/^\/x\/(?:cover\/\w+(?:\/\w+)?|page\/\w+)\.html$/,
  'youku.com':/^\/v_show\/id_[\w=-]+(?:\.html)?$/,
  'mgtv.com':/^\/[bh]\/\d+(?:\/\d+)?\.html$/,
  '1905.com':/^\/(?:vod\/play|play)\/\d+(?:\.shtml|\.html)?\/?$/,
  'tv.cctv.com':/^\/\d{4}\/\d{2}\/\d{2}\/VIDE[\w-]+\.shtml$/,
  'tv.apple.com':/^\/(?:[\w-]+\/)?(?:episode|movie|show)\/[^/]+\/umc\.[\w.]+\/?$/,
  'mubi.com':/^\/(?:[\w-]+\/){0,2}films\/[\w-]+\/?$/,
  'netflix.com':/^\/(?:[\w-]+\/)?(?:title|watch)\/\d+\/?$/,
  'ixigua.com':/^\/\d{8,}\/?$/
 };
 if(patterns[site]){
  valid(patterns[site].test(path),'请核对具体节目、单集或影片页地址');
  if(role==='单集')valid(!/\/(?:a_|show\/|title\/|x\/cover\/\w+\.html$|[bh]\/\d+\.html$)/.test(path),'剧集目录缺少具体集数');
  u.search='';u.hash='';
  return {identity:site+':'+path.replace(/\/$/,'')}
 }
 return {}
}
function cleanLink(entry,kind,today){
 const {url,checked,access}=entry;
 valid(text(url)&&/^https:\/\/[^\s\\]+$/i.test(url),'请使用平台的 HTTPS 作品详情页');
 const u=new URL(url);
 valid(!u.username&&!u.password&&!u.port,'作品网址含身份或端口信息');
 const host=u.hostname.replace(/^www\./,'');
 valid(!shortHost(host),'请先解析公开分享短链并核对最终页面');
 const site=[...labels.keys()].find(k=>host===k||host.endsWith('.'+k));
 valid(site||entry.official===true&&text(entry.provider)&&host.includes('.')&&!/^[\d.]+$|\.(?:local|localhost|internal)$/.test(host),'请核实独立发行方并标明名称');
 valid(kind!=='listen'||!['xiaohongshu.com','bilibili.com','netflix.com','iqiyi.com','v.qq.com','youku.com','mgtv.com','tv.cctv.com','tv.apple.com','mubi.com','1905.com','ixigua.com','vimeo.com'].includes(site),'视频和笔记应标为 watch');
 valid(kind!=='watch'||!['soundcloud.com','bandcamp.com','open.spotify.com'].includes(site),'音频入口不能作为观看页');
 valid(accesses.includes(access),'请标注平台页、免费、会员、租购、片段、预告或试听');
 valid(/^\d{4}-\d\d-\d\d$/.test(checked)&&checked<=today&&new Date(checked).toISOString().slice(0,10)===checked,'缺少有效的作品页核对日期');
 let locator={};
 if(site==='music.163.com'){
  const route=neteaseRoute(u);
  valid(route&&(kind==='listen'?['song','album','program']:['mv','video']).includes(route.part),'请使用网易云的具体单曲、专辑、节目或视频页');
  u.href=route.href;
 }else{
  const path=decodeURIComponent(u.pathname);
  valid(path.length>1&&(site==='xiaohongshu.com'||!/\/(?:search|results|discover|explore|api|download|login|redirect|embed)(?:\/|$)|\.(?:mp3|m4a|flac|aac|wav|ogg|mp4|m3u8|webm|mkv|mov|m4s)$/i.test(path)),'需要直达具体作品的公开页面');
  locator=locate(u,site,entry.role);
  if(site==='vimeo.com')valid(/^\/(?:(?:channels\/[\w-]+|groups\/[\w-]+\/videos|showcase\/\d+\/video)\/)?[1-9]\d*\/?$/.test(path),'Vimeo 需要具体视频页');
  if(site==='soundcloud.com')valid(/^\/[\w-]+\/(?:sets\/)?[\w-]+\/?$/i.test(path)&&!/^\/(?:discover|charts|search|pages|you|stations|stream)\/|\/(?:tracks|likes|popular-tracks|albums|sets|reposts|followers|following)\/?$/i.test(path),'SoundCloud 需要具体录音或专辑');
  if(site==='bandcamp.com')valid(/^\/(?:track|album)\/[^/]+\/?$/.test(path),'Bandcamp 需要单曲或专辑详情页');
  if(site==='open.spotify.com')valid(/^\/(?:intl-[^/]+\/)?(?:track|album|episode)\/[\da-z]+\/?$/i.test(path),'需要具体歌曲、专辑或节目');
  if(site==='music.apple.com')valid(/\/(?:album|song|music-video)\//.test(path),'请使用作品详情页');
  if(site==='y.qq.com')valid(/\/(?:songDetail|albumDetail|song|album|mv)\//i.test(path),'请使用歌曲或专辑详情页');
  for(const key of [...u.searchParams.keys()]){
   valid(!/(token|signature|session|auth|password|expires|^key$|^sig$|^url$|^redirect)/i.test(key),'链接包含临时凭据或跳转参数');
   if(/^(?:utm_|spm|share_|share$|si$|fbclid|gclid|from$|userid$|uid$|wts$|timestamp$|feature$)/i.test(key))u.searchParams.delete(key)
  }
  const stamp=u.hash.match(/^#t=((?:\d+h)?(?:\d+m)?(?:\d+s?)?)$/i)?.[1];
  u.hash=stamp&&site==='vimeo.com'?'#t='+stamp:'';
  if(site==='vimeo.com')locator={identity:'vimeo:'+path.split('/').filter(Boolean).at(-1),start:stamp?seconds(stamp):null}
 }
 return {url:u.href,provider:labels.get(site)||entry.provider.trim(),access,checked,...(!site?{official:true}:{}),
  ...locator,identity:locator.identity||u.href.split('#')[0]}
}
export function originalPage(url,platform,today){
 const l=cleanLink({url,role:'原创视频',checked:today,access:'平台页'},'watch',today);
 const known={'小红书':'小红书','B站':'哔哩哔哩',YouTube:'YouTube'};
 valid(l.provider===known[platform],'平台与原作链接不符');
 valid(platform!=='B站'||l.identity.startsWith('bili:video:'),'UP 主投稿须定位到具体视频');
 valid(!l.start,'原作登记使用完整作品，讲解时再加时间点');
 return l
}
function base(b){
 valid(['listen','watch'].includes(b?.type)&&[b.title,b.creator,b.edition,b.cue].every(text),'作品须有名称、创作者、具体版本与导赏提示');
 const target={type:b.type,title:b.title,creator:b.creator,edition:b.edition,cue:b.cue};
 if(b.spoiler)target.spoiler=true;
 if(text(b.lookup)){
  valid(!/https?:|xsec_|token=/i.test(b.lookup),'检索线索只保留题名、平台与作者');
  target.lookup=b.lookup.trim()
 }
 if(b.type==='watch'&&b.role){
  valid(types.has(b.role),'未知材料用途');
  target.role=b.role;
  for(const k of ['original','cut','language'])if(text(b[k]))target[k]=b[k].trim();
  for(const k of episodes)if(b[k]!=null){
   valid(Number.isInteger(b[k])&&b[k]>=(k==='year'?1800:0)&&b[k]<=(k==='year'?2200:99999),'年份、季和集须用有效整数');
   target[k]=b[k]
  }
  valid(b.role!=='单集'||b.episode!=null,'单集请写清集序');
  valid(!['正片','单集'].includes(b.role)||target.year,'请用发行年份区分不同版本');
  valid(!['剧集目录','正片'].includes(b.role)||b.episode==null,'请将具体剧集标为单集');
 }
 valid(!Object.values(target).some(v=>typeof v==='string'&&/(xsec_token|access_token|sessionid)=/i.test(v)),'作品信息中含分享参数');
 return target
}
function episodeConflict(t,title){
 const norm=title.normalize('NFKC');
 const digits='〇一二三四五六七八九';
 const num=word=>{
  if(/^\d+$/.test(word))return Number(word);
  const s=word.replaceAll('零','〇').replaceAll('两','二');
  if(/^[一二三四五六七八九]?十[一二三四五六七八九]?$/.test(s)){
   const [a,b]=s.split('十');return (a?digits.indexOf(a):1)*10+(b?digits.indexOf(b):0)
  }
  return s.includes('十')?NaN:Number(Array.from(s,c=>digits.indexOf(c)).join(''))
 };
 const seasons=new Set(),episodes=new Set();
 for(const hit of norm.matchAll(/第\s*(\d+|[〇零一二两三四五六七八九十]+)\s*([季集话話])/g)){
  const n=num(hit[1]);if(Number.isFinite(n))(hit[2]==='季'?seasons:episodes).add(n)
 }
 for(const hit of norm.matchAll(/\bS(?:eason)?\s*(\d+)\s*[-:.,· ]*\s*E(?:p(?:isode)?)?\.?\s*(\d+)\b/ig)){
  seasons.add(Number(hit[1]));episodes.add(Number(hit[2]))
 }
 for(const hit of norm.matchAll(/\b(?:Ep(?:isode)?\.?|E)\s*(\d+)\b/ig))episodes.add(Number(hit[1]));
 return episodes.size>1||episodes.size===1&&!episodes.has(t.episode)||
  seasons.size>1||seasons.size===1&&(t.season==null||!seasons.has(t.season))||
  /第\s*\d+\s*[-~至]\s*\d+\s*集|全集合辑|\bepisodes\s+\d+\s*[-–]/i.test(norm)
}
function review(t,e,today){
 const l=cleanLink(e,t.type,today);
 valid(!e.spoiler||t.spoiler,'含剧透的材料请折叠展示');
 if(t.type==='listen')return l;
 if(!t.role){
  valid(!e.role&&l.provider!=='小红书','请为作品块指定材料用途');
  return l
 }
 valid(e.role===t.role,'材料用途与目标不同，不能当作同版备用');
 valid(e.status==='已核页'||e.status==='需登录','未核实、下架、错版或失效的链接不参与选择');
 if(e.availableThrough!=null){
  const end=e.availableThrough;
  valid(/^\d{4}-\d\d-\d\d$/.test(end)&&new Date(end).toISOString().slice(0,10)===end&&end>=l.checked,'请核实放映窗口的最后有效日期');
  l.availableThrough=end
 }
 valid((e.status==='需登录')===(l.access==='需登录'),'登录限制须如实标明');
 valid(text(e.pageTitle)&&text(e.by)&&text(e.basis)&&origins.includes(e.origin),'请核对页面标题、发布者、身份和版本依据');
 valid(e.origin!=='转载','请追到原始发布或授权页面');
 valid(!['正片','单集'].includes(t.role)||['片方','授权平台','主创','机构'].includes(e.origin),'正片或单集需要发行方、授权平台或机构来源');
 valid(!['片段','预告','试听'].includes(e.access),'请将片段或预告写在用途字段，访问限制单列');
 valid(e.access!=='试看'||!['正片','单集'].includes(t.role),'试看内容不能作为完整入口');
 if(['单集','正片'].includes(t.role)){
  valid(!/(?:预告|預告|预覽|预览|解说|混剪|花絮|速看|片段|先导片|精华剪辑|予告編|예고편|\b(?:trailer|teaser|recap|reaction|clip|behind the scenes)\b)/i.test(e.pageTitle),'标题提示可能是预告或解说，请重新核对');
 }
 for(const k of [...episodes,'cut'])if(t[k]!=null||e[k]!=null)valid(t[k]===e[k],'题名相同但版本、季集或年份不匹配');
 if(t.role==='单集'&&episodeConflict(t,e.pageTitle)){
  valid(text(e.episodeMapping)&&!/(xsec_token|access_token|sessionid)=/i.test(e.episodeMapping),'页面标题与目标季集不一致。分季或拆集差异须说明两个版本的对应关系并写明依据');
  l.episodeMapping=e.episodeMapping
 }
 if(l.provider==='小红书'){
  valid(e.format==='图文'||e.format==='视频','请区分小红书图文和视频');
  valid(e.format==='图文'?t.role==='图文笔记':t.role!=='图文笔记','笔记类型不一致');
  valid(e.cleanVerified===true,'必须检查移除分享参数后的笔记地址。无法打开时只保留作者和标题线索')
 }
 if(['视频笔记','图文笔记'].includes(t.role))valid(l.provider==='小红书'||e.format===(t.role==='图文笔记'?'图文':'视频'),'笔记格式不明确');
 if(e.duration!=null)valid(Number.isInteger(e.duration)&&e.duration>0&&(l.start??0)<e.duration,'定位时间超出影片时长');
 if(l.start>0)valid(e.timeVerified===true,'时间点必须基于这一版实际核对，未知时请去掉时间参数');
 for(const k of ['role','origin','status','by','basis','pageTitle','language','subtitles','region','format','cut','year','season','episode','duration','cleanVerified','timeVerified','spoiler']){
  if(e[k]!=null){
   if(['by','basis','pageTitle','language','subtitles','region','format'].includes(k))valid(text(e[k])&&!/(xsec_token|access_token|sessionid)=/i.test(e[k]),'文字字段为空或含私密参数');
   l[k]=e[k]
  }
 }
 return l
}
function rank(l,t,today){
 if(t.type==='listen'){
  // Prefer a current, usable full recording. Platform preference breaks ties only.
  const access=l.access==='地区限制'?64:partial(l)||l.access==='试看'?32:l.access==='需登录'?16:l.access==='平台页'?4:0;
  return access+(stale(l,today)?8:0)+Number(l.provider!=='网易云音乐')
 }
 if(!t.role)return Number(partial(l));
 return (l.status==='需登录'?60:0)+(l.access==='地区限制'?40:0)
  +(['片方','授权平台','主创','机构','原创作者'].includes(l.origin)?0:10)
  +(t.language&&l.language!==t.language?5:0)+(['免费','平台页','会员','租购','需登录','地区限制','试看'].indexOf(l.access))
}
export function choose(b,today){
 const t=base(b),accepted=[],rejected=[];
 valid(t.type!=='watch'||t.role,'筛选影像时须指定用途');
 valid(Array.isArray(b.links)&&b.links.length&&b.links.length<=30,'一次请核查一至三十个候选入口');
 for(const [i,e] of b.links.entries()){
  try{
   const l=review(t,e,today);
   valid(l.checked===today&&!ended(l,today),'候选链接请当日复核并检查放映窗口');
   accepted.push({number:i+1,link:l})
  }catch(err){rejected.push({number:i+1,reason:err.message})}
 }
 accepted.sort((a,b)=>rank(a.link,t,today)-rank(b.link,t,today));
 const keep=[];
 for(const {number,link} of accepted){
  const reason=keep.some(l=>l.identity===link.identity)?'同一材料的不同网址或时间点':
   keep.some(l=>l.provider===link.provider)?'同平台已有首选':keep.length>=2?'已有两个合适的入口':null;
  if(reason)rejected.push({number,reason});else keep.push(link)
 }
 return {selected:keep.length?{...t,...(Array.isArray(b.refs)?{refs:b.refs}:{}),links:keep}:null,rejected}
}
export function work(b,today){
 const target=base(b);
 if(b.unavailable){
  valid((target.role||target.type==='listen')&&target.lookup&&Array.isArray(b.links)&&b.links.length===0,'无直达入口时须注明可检索的作品名与发布者，并清空链接');
  valid(['已下架','缺少稳定直链','暂无法核实','地区不可用'].includes(b.unavailable),'需注明没有直达入口的原因');
  return {...target,unavailable:b.unavailable,links:[]}
 }
 valid(Array.isArray(b.links)&&b.links.length>=1&&b.links.length<=2,'一件作品只保留一个首选和至多一个备用入口');
 const links=b.links.map(e=>review(target,e,today));
 valid(new Set(links.map(x=>x.identity)).size===links.length,'同一作品或分 P 的链接重复');
 if(target.role)valid(new Set(links.map(x=>x.provider)).size===links.length,'同平台请只保留最合适的入口');
 links.sort((a,b)=>rank(a,target,today)-rank(b,target,today));
 return {...target,links}
}
export function newWork(b,today){
 const item=work(b,today);
 if(item.type==='watch')valid(item.role,'新影像材料须注明用途、发布者与版本依据');
 valid(item.links.every(l=>l.checked===today&&!ended(l,today)),'新影音链接须在交付当天复核');
 return item
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
 try{
  const d=new Date(),today=[d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');
  const input=JSON.parse(readFileSync(0,'utf8').replace(/^\uFEFF/,''));
  const action=process.argv[2];
  valid(['choose','normalize'].includes(action),'请选择 choose 或 normalize');
  const value=action==='choose'?choose(input,today):cleanLink({url:input.url,access:'平台页',checked:today,role:input.role},input.type||'watch',today);
  if(action==='normalize'){delete value.checked;delete value.access}
  console.log(JSON.stringify(value,null,2))
 }catch(err){console.error(err.message);process.exitCode=1}
}
