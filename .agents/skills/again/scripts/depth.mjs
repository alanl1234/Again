// Check the evidence actually cited by the argument, not article length or chapter count.
const clean=v=>typeof v==='string'?v.normalize('NFKC').replace(/[\p{P}\p{S}\s]/gu,'').toLowerCase():'';
const meaningful=v=>clean(v).length>=6&&new Set(clean(v)).size>=4;
const roles={material:'可以复查的观察',explanation:'关键解释',test:'检验该解释的另一份材料、反例、推算或对照',limit:'适用范围或尚未解决的问题',answer:'直接回答起初问题的结论'};
function passage(b,role){
 if(!b.type||b.type==='text')return b.text;
 if(role==='answer')return;
 if(b.type==='practice')return role==='material'?b.cue+' '+b.pair.map(x=>x.material).join(' '):role==='test'?b.variation:role==='explanation'?b.finding:undefined;
 if(b.type==='contrast')return role==='limit'?b.limit:role==='explanation'?b.finding:b.sides.map(s=>s.observation).join(' ');
 if(b.type==='process')return role==='test'?undefined:b.stages.map(x=>role==='limit'?x.constraint:role==='explanation'?x.mechanism:x.effect).join(' ');
 if(role==='material'||role==='test')return b.cue||b.caption;
}
const at=(d,pos)=>Array.isArray(pos)&&pos.length===2&&pos.every(n=>Number.isInteger(n)&&n>=0)&&d.sections[pos[0]]?.blocks[pos[1]];
export function depthReport(d){
 const focus=d.focus||{},gaps=[],passages={},seen=new Set();
 if(!meaningful(focus.question))gaps.push('明确本讲实际回答的 focus.question');
 const notes=new Set();
 for(const [i,s] of d.sources.entries()){
  const n=clean(s.note);
  if(!meaningful(s.note)||n===clean(s.title)||notes.has(n))gaps.push('资料 '+(i+1)+' 缺具体细节及可复查位置，勿重复题名或另一条注释');
  notes.add(n)
 }
 function locate(role,pos,label=role){
  const b=at(d,pos),detail=b&&passage(b,role);
  if(!meaningful(detail)||seen.has(clean(detail))||clean(detail)===clean(focus.question)){
   gaps.push('focus.'+label+' 需要独立的'+roles[role]);return
  }
  seen.add(clean(detail));
  passages[label]={section:pos[0],block:pos[1],passage:'#part'+pos[0]+'-block'+pos[1],refs:b.refs,
   excerpt:b.spoiler?'含剧透，按需展开':detail.slice(0,320)}
 }
 for(const role of Object.keys(roles))locate(role,focus[role]);
 // Prose can span sections. A process diagram already supplies linked stages.
 const chain=focus.steps??[];
 if(!Array.isArray(chain))gaps.push('focus.steps 须为解释中间环节的段落坐标数组');
 else{
  chain.forEach((pos,i)=>locate('explanation',pos,'steps['+i+']'));
  if(!chain.length&&at(d,focus.explanation)?.type!=='process')
   gaps.push('缺从材料到结论的中间推理。在 focus.steps 标明解释中间环节的段落，或用有实际机制的过程图解释。')
 }
 const core=Object.entries(passages).filter(([k])=>!['answer','limit'].includes(k));
 const refs=new Set(core.flatMap(([,p])=>p.refs));
 if(refs.size<2)gaps.push('材料、推理和检验须实际使用至少两份不同底稿，不能只在结尾补引');
 if(passages.answer?.refs.some(n=>!refs.has(n)&&!passages.limit?.refs.includes(n)))
  gaps.push('结论引用了正文尚未解释的材料，请把它带入推理或检验');
 return {question:focus.question,passages,gaps}
}
export function requireDepth(d){
 const result=depthReport(d);
 if(result.gaps.length)throw Error(result.gaps.join('。'));
 return result
}
export function argumentMap(d,report=depthReport(d)){
 const refs=new Set();
 const excerpts={};
 for(const [role,p] of Object.entries(report.passages)){
  const b=d.sections[p.section].blocks[p.block];
  if(b.spoiler){excerpts[role]={spoiler:true,passage:p.passage};continue}
  p.refs.forEach(n=>refs.add(n));
  const {text,type,caption,cue,links,pair,tones,colors,stages,rows,sides,question,finding,limit,variation,title,edition,creator}=b;
  excerpts[role]={passage:p.passage,refs:p.refs,text,type,caption,cue,pair,tones,colors,stages,rows:rows?.slice(0,8),sides,question,finding,limit,variation,title,edition,creator,
   links:links?.map(({url,access,checked})=>({url,access,checked}))}
 }
 return {question:report.question,excerpts,sources:[...refs].map(n=>({ref:n,...d.sources[n-1]}))}
}
