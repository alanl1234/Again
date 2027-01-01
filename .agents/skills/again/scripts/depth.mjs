// Validate navigable evidence, not an arbitrary article length. Never judge truth from a score.
const clean=v=>typeof v==='string'?v.normalize('NFKC').replace(/[\p{P}\p{S}\s]/gu,'').toLowerCase():'';
const meaningful=(s,n=6)=>clean(s).length>=n&&new Set(clean(s)).size>=4;
const roles=['material','explanation','limit'];
function passage(b,role){
 if(b.text)return b.text;
 if(b.type==='practice')return role==='material'?b.cue+' '+b.pair.map(x=>x.material).join(' '):role==='explanation'?b.finding:undefined;
 if(b.type==='contrast')return role==='limit'?b.limit:role==='explanation'?b.finding:b.sides.map(s=>s.observation).join(' ');
 if(b.type==='process')return b.stages.map(x=>role==='limit'?x.constraint:role==='explanation'?x.mechanism:x.effect).join(' ');
 if(role==='material')return b.cue||b.caption;
}
// All positions are zero-based, like trace and relink. No hidden spoiler text in the report.
export function depthReport(d){
 const focus=d.focus||{},gaps=[],passages={},refs=new Set(),seen=new Set();
 if(!meaningful(focus.question))gaps.push('明确本讲要解释的问题 focus.question');
 const notes=new Set();
 for(const [i,s] of d.sources.entries()){
  const n=clean(s.note);
  if(!meaningful(s.note)||n===clean(s.title)||notes.has(n))gaps.push('明确资料 '+(i+1)+' 实际提供的细节及位置，勿重复题名或另一条注释');
  notes.add(n)
 }
 for(const role of roles){
  const pos=focus[role];
  const block=Array.isArray(pos)&&pos.length===2&&pos.every(n=>Number.isInteger(n)&&n>=0)&&d.sections[pos[0]]?.blocks[pos[1]];
  const detail=block&&passage(block,role);
  if(!meaningful(detail)||seen.has(clean(detail))||clean(detail)===clean(focus.question)){
   gaps.push('请把 focus.'+role+' 定位到具体'+({material:'材料',explanation:'解释',limit:'适用范围或尚未解决的问题'})[role]+'所在段落');
   continue
  }
  seen.add(clean(detail));
  block.refs.forEach(n=>refs.add(n));
  passages[role]={section:pos[0],block:pos[1],passage:'#part'+pos[0]+'-block'+pos[1],refs:block.refs,
   excerpt:block.spoiler?'含剧透，按需展开':detail.slice(0,220)}
 }
 if(refs.size<2)gaps.push('核心段落至少要用到两份不同底稿，材料不足时在会话里说明可证范围');
 return {question:focus.question,passages,gaps}
}
export function requireDepth(d){
 const result=depthReport(d);
 if(result.gaps.length)throw Error(result.gaps.join('。'));
 return result
}
