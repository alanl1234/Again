// Private editorial brief. These are questions for the agent to settle before speaking.
import {argumentMap} from './depth.mjs';
import {checkLesson} from './folio.mjs';
import {key} from './draw.mjs';
import {evidenceKey} from './media.mjs';
const approaches=[
 ['everyday',/日常与体育/,'从日常现象或一段完整动作入手，把规则、环境和身体条件里真正影响结果的环节讲清。','用对照观察、动作分解、规则原文或可复算的量级核验。区分比赛约定、物理规律和个体差异。'],
 ['craft',/世界文化与手艺/,'从有年代、产地和使用场合的实物或表演入手，解释材料、技法、分工与使用方式的关系。','比较另一件有出处的作品或另一地的实践。查制作者和使用者自己的解释，辨别外来分类或后来的想象。'],
 ['language',/语言学习|外语|口语|语法|会话练习/,'给完整场景、自然说法和含义，解释一个决定语气或意义的具体形式。','换说话人、关系或语境，实际写出变化后的表达。解释旧说法哪里仍然自然、哪里会造成误解。'],
 ['music',/音乐|声乐|作曲|听辨/,'确定可核版本，从可听的具体变化讲到声音、结构和表现效果的关系。','找另一处相似材料或另一版本实证比较。区分听得见的事实、谱面依据、作者自述和听者的解释。'],
 ['taste',/视觉艺术|设计|美术|建筑|摄影|审美|工艺/,'把作品、制作条件和局部安排放到一起。跟踪视线从哪里到哪里，是什么改变了空间、触感或轻重。','用处理同一问题的另一件实物或明确标注的自制对照，检验最初的形式判断。说明另一种看法为何成立。'],
 ['screen',/影视|电影|剧集|游戏|表演/,'锁定版本与具体场面，交代前后关系。指出镜头、声音、表演或操作怎样调度观看者知道的信息。','对照另一个场面、制作资料或可比处理，区分可见效果与创作者的意图。保留未看剧情。'],
 ['economy',/经济|商业|产业|行业|金融/,'从一笔交易、一个指标或生产环节出发，沿成本、约束、收入分配和激励逐步解释结果。','用同口径数据或可复算的小算例核对量级。分清恒等式和因果，换掉一个关键假设再看结果。'],
 ['history',/历史|政治|制度|社会|世界文化|人类学|地理/,'把事件放回具体时间地点和参与者当时的选择。交代前因、中间变化、后果与利益分歧。','用当地材料和独立研究校对一处关键分歧。检验其他成因，区分史料能证明什么与事后推断。'],
 ['text',/文学|哲学|思想|宗教|戏剧|语言与书写/,'回到原文和语境，解释关键词、形式、论证前提和中间推理。','对读另一段原文、译本、注释或有分量的异议，说明分歧会怎样改变整段理解。'],
 ['science',/科学|工程|生命|自然|计算|数学|理工|技术/,'由观察或装置入手，补齐必要概念，把机制分解到能解释原始现象。符号、量级和单位要能复算。','改变一项条件，追踪可观察的结果。用数据、极端情形或反例说明模型失效的范围。']
];
function method(field,mode){
 const found=approaches.find(([k])=>k===mode&&mode==='language')||approaches.find(([,pattern])=>pattern.test(field||''))||approaches.find(([k])=>k===mode);
 const [, ,explain,test]=found||[null,null,'从可查的具体材料追到起作用的中间环节。','对照另一份独立材料，检验结论会在哪里失效。'];
 return {explain,test}
}
const diplomaticHistory=links=>links?.some(x=>/^https:\/\/history\.state\.gov\//i.test(x?.url||x));
const archiveCheck='美国国务院的外交史回顾有特定观察位置。用当事地的档案、原语文献或当地研究核对一项影响结论的判断，说明哪些能相互印证，哪些仍属单方解释。找不到时限定结论。';
export function assignment({field,group,kind,significance,locator,observation,mode,question,topic,anchor,detail,sources,url,needsReview,published}){
 return {question:question||topic,startingPoint:anchor||detail,field,
  ...(significance?{subject:{topic,kind,lineage:group,significance,scope:detail,locator,observation},
   scopeCheck:'交代专题在这条脉络里的来由及地位。底本中的局部承担举证作用，讲完必须回到完整专题，解释跨作品、时代或条件仍成立的部分。'}:{}),
  material:sources||[url].filter(Boolean),
  ...(diplomaticHistory([url,...(sources||[])])?{archiveCheck}:{}),
  ...method(field,mode),...(needsReview||published?{dateCheck:'重新核实首发、实际发生时间、目前进展和更正。'}:{}),
  delivery:'自己补足读懂这件事所需的背景。把解释、验证和有边界的答案放在同一条回复里。关键依据跟着具体说法出现。不要把结论留到下一轮。'}
}
// Match the original assignment, not the public-facing headline. A new edition
// can supersede the old one, but the change has to be explained.
export function assignmentGaps(d,subject,depth){
 if(!subject)return [];
 const gaps=[],focus=d.focus||{};
 if(subject.question&&![focus.question,focus.originalQuestion].some(q=>key(q)===key(subject.question)))
  gaps.push('缺原选题问题。请核对答案与原问题，在 focus.question 或 focus.originalQuestion 保留原题。');
 const input=new Set((subject.originalSources||[]).map(evidenceKey));
 const keys=Object.values(depth.passages).flatMap(p=>p.refs).flatMap(n=>{
  const r=d.sources[n-1];return [r.url,r.upstream].filter(Boolean).map(evidenceKey)
 });
 if(input.size&&!keys.some(k=>input.has(k))&&!(typeof focus.sourceChange==='string'&&key(focus.sourceChange)))
  gaps.push('核心论证未用到选题时核实的材料。若原件失效或找到更直接的证据，在 focus.sourceChange 说明替换依据和新出处。');
 if(subject.published&&!d.current)gaps.push('订阅对象需复核日期并标记 current');
 return gaps
}
export function reviewDraft(d,subject){
 const report=checkLesson(d);
 const map=argumentMap(d,report.depth);
 const gaps=[...report.depth.gaps],checks=[...report.warnings.filter(w=>!gaps.includes(w))];
 if(diplomaticHistory(d.sources)||diplomaticHistory(subject?.originalSources))checks.push(archiveCheck);
 if(subject?.question&&key(subject.question)!==key(d.focus?.question))checks.push('核对实际回答是否覆盖抽题承诺。不要悄悄缩小或换掉问题。');
 gaps.push(...assignmentGaps(d,subject,report.depth));
 const observed=new Set(map.excerpts.material?.refs);
 if(observed.size&&map.excerpts.test?.refs?.every(n=>observed.has(n)))
  checks.push('检验和原观察使用相同材料，检查它是否真的区分了两种解释。');
 return {structureReady:!gaps.length,gaps,checks,
  commission:assignment({...subject,question:subject?.question||d.focus?.question,field:subject?.field||d.field,mode:d.mode}),
  argument:map,
  review:'对照原始出处复查关键事实。逐处追问前一句为什么能推出后一句，检验材料是否足以支持最后的答案。若有跳步就补进正文。结构通过不证明内容正确。'}
}
