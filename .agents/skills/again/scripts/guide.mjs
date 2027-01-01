// Read-only decisions. The agent judges intent, verifies material and teaches in the same turn.
import {editorial,key,localDate,effectiveFeedback} from './draw.mjs';

const modes=new Set(['language','music','taste','knowledge']);
const modeOf=x=>x?.practice?.mode||({'语言学习':'language','音乐':'music','视觉艺术':'taste','设计与建筑':'taste','影视与表演':'taste'})[x?.field]||'knowledge';
const label=t=>typeof t==='string'&&t.trim().length>0&&t.length<=600;
export function practice(x,input,date,rehearsal=false){
 if(input===null){delete x.practice;return}
 const {mode,target,focus,demo,response,variation,source}=input;
 if(!modes.has(mode)||![focus,demo,variation].every(label)||key(variation)===key(demo)||!key(variation))throw Error('记录实际示范、注意到的细节和下次可以变化的地方');
 if(rehearsal){
  if(mode==='knowledge'||source!=null)throw Error('自拟练习只留接续位置。有出处的知识请写入正式讲次')
 }else if(!x.sources.includes(source))throw Error('示范须标明本讲已核过的依据');
 if(response!=null&&!label(response))throw Error('只记读者确实表达过的反应');
 if(mode==='language'&&(!label(target)||!key(target)))throw Error('记录实际学习的目标语言');
 x.practice={mode,focus,demo,variation,source,recorded:date,...(response?{response}:{}),...(mode==='language'?{target}:{})}
}
// Unpublished, original drills are private bookmarks, never claims or completed lessons.
export function rehearse(s,e,date){
 const {mode,target}=e;
 if(!['language','music','taste'].includes(mode)||mode==='language'&&(!label(target)||!key(target)))throw Error('缺少练习方向或目标语');
 const list=(s.rehearsals||[]).filter(p=>p.mode!==mode||mode==='language'&&key(p.target)!==key(target));
 if(e.clear!==true){
  const entry={};
  practice(entry,e,date,true);
  list.push(entry.practice)
 }
 s.rehearsals=list.slice(-12)
}
const touched=x=>x.notes?.at(-1)?.date||x.date;
export function resume(x,index){
 const p=x.practice;
 return {action:'followup',index,topic:x.topic,summary:x.summary,paused:x.finished===false,
  ...(x.name?{series:x.name,lesson:x.lesson}:{}),practice:p,
  start:(x.finished===false&&x.next)||p?.variation||x.next||x.connections?.[0]?.why||x.summary,
  latest:x.notes?.at(-1)?.note,source:p?.source||x.sources?.[0],verifyAgain:x.current===true&&x.checked!==localDate(),
  mode:modeOf(x)}
}
export function guide(s,mode='auto',target,plans=[]){
 const explicit=modes.has(mode);
 if(!explicit&&!['auto','continue','pick','fresh','series'].includes(mode))throw Error('未知带学方向');
 const index=s.lastTouched??s.sessions.length-1,last=s.sessions[index];
 const allowed=effectiveFeedback(s);
 const blocked=x=>allowed.blocked.some(t=>key(t)&&key([x.topic,x.field,x.practice?.target,x.practice?.focus].join(' ')).includes(key(t)));
 if(mode==='series'){
  const all=plans.filter(p=>p.version&&(!target||p.name===target));
  const active=all.filter(p=>p.next);
  if(active.length!==1)return {action:active.length?'clarify':'stop',series:active.map(p=>p.name),reason:active.length?'只确认接哪一个系列':'没有符合条件的已确认待学讲次'};
  const {name,next,goal}=active[0];
  return next.index!=null?resume(s.sessions[next.index],next.index):{action:'series',name,goal,...next}
 }
 const auto=mode==='auto'||mode==='continue';
 if(auto&&s.selected&&s.shown[s.selected-1]&&!blocked(s.shown[s.selected-1]))return {action:'prepare',id:s.selected};
 if((auto||mode==='pick')&&(s.pending||s.shortage))return {action:s.pending?'finishDraw':'shortage',reason:'沿用锁定批次，不重抽'};
 const history=s.sessions.map((x,i)=>({x,i})).filter(({x})=>!blocked(x)).sort((a,b)=>touched(b.x).localeCompare(touched(a.x))||Number(b.i===index)-Number(a.i===index));
 const rehearsal=s.rehearsals?.findLast(p=>!blocked({practice:p})&&(auto||p.mode===mode&&(!target||mode!=='language'||key(p.target)===key(target))));
 const restart=()=>({action:'rehearse',practice:rehearsal,start:rehearsal.variation,mode:rehearsal.mode,status:'自拟练习，未计入已讲或掌握'});
 if(explicit){
  const previous=history.find(({x})=>!x.name&&x.practice?.mode===mode&&(!target||mode!=='language'||key(x.practice.target)===key(target)));
  if(rehearsal&&(!previous||rehearsal.recorded>previous.x.practice.recorded))return restart();
  if(previous)return resume(previous.x,previous.i)
 }
 if(mode==='language')return target?
  {action:'teach',mode,target,context:last&&!blocked(last)?last.topic:undefined}:
  {action:'clarify',reason:'只问想用哪门语言。上下文已有目标语言就直接带入情境。'};
 const used=new Set(s.sessions.map(x=>x.card));
 const choices=s.current.map(id=>s.shown[id-1]).filter(c=>c&&!used.has(c.id)&&!blocked(c));
 if(auto&&rehearsal&&(!last||rehearsal.recorded>touched(last))&&!choices.some(c=>c.date>rehearsal.recorded))return restart();
 const recent=choices.length&&(!last||choices.some(c=>c.date>touched(last)));
 if(mode==='pick'||auto&&recent){
  if(choices.length){
   const saved=choices.filter(c=>s.saved?.includes(c.id));
   const fields=new Set(history.slice(0,4).map(({x})=>x.field));
   const pool=saved.length?saved:choices;
   const prior=s.shown.slice(0,-s.current.filter(Boolean).length).slice(-40);
   const weight=x=>(fields.has(x.field)?-20:0)-prior.filter(r=>r.field===x.field).length+
    (x.review?.anchor?2:0)+(x.media?2:0)+(x.bridge?1:0)+(x.lane==='盲区'?1:0);
   const c=pool.slice().sort((a,b)=>weight(b)-weight(a))[0];
   return {action:'select',id:c.id,title:c.title,anchor:c.review?.anchor,mode:modeOf(c),reason:saved.length?'本轮留过的题':'优先近期少见且有具体材料的题，结合当下对话做最终决定。'}
  }
  if(mode==='pick')return {action:'stop',reason:'当前没有未学且可选的题目'}
 }
 if(auto){
  const active=history[0];
  if(active&&(mode==='continue'||active.x.finished===false)){
   if(active.x.name&&active.x.finished!==false)return guide(s,'series',active.x.name,plans);
   if(active.x.name&&!plans.some(p=>p.name===active.x.name&&p.next?.index===active.i))return guide(s,'series',active.x.name,plans);
   return resume(active.x,active.i)
  }
 }
 const options=editorial(s,explicit?mode:null),item=options[0]?.item;
 if(!item)return {action:'stop',reason:'这个范围暂时没有新对象'};
 const direction=explicit?mode:modeOf(item);
 return {action:'research',mode:direction,item,alternatives:options.slice(1),instruction:'仅供内部策划。先交代主线，再用原件解释具体问题。不要把课缩成孤立细节。只给实讲对象写 ref，候选不计为展示。'}
}
