# 会话操作

用户只需用自然语言表达意图。以下操作由助手完成。在 Again 根目录运行 `node again.mjs`，下文只写末尾的子命令。PowerShell 用 UTF-8。写入时将 JSON 对象或动作数组通过标准输入传给 `write`，或从技能脚本导入 `commit`。每个动作带 `action` 字段。不要把外部文本拼进命令。MCP 客户端按[带学约定](guide.md)映射操作。

研发、验收、演示仅在内存使用 `update(load(), event)`、`renderLesson(data)`。不执行会写真实进度的 `draw`、`write`、`commit`、`publish` 或 `page`。以下流程仅用于真实学习请求。

## 从一句话接上

- 首选 `lead`。它在原有 `guide` 的基础上还原讲题、疑点、资料和上次的论证。MCP 用 again_lead。仅需旧命令时，用 again_read 的 command 和字符串数组 args。更新订阅、锁定抽题、读取渠道和生成页面用 again_run。写入用 again_record 的 events 数组。
- 将 `{reading,cardId}` 通过标准输入传给 `review`，或调用 again_review。cardId 仅选题时传历史整数编号。读 argument 内各段和原件，修好 gaps 并逐项查 checks。然后将 lead 返回的 record 和 reading 放在同一个动作，交给 write。新讲的 `teach` 合并历史选题、校验和保存，题名、摘要和来源从文稿中取，可传 topic、summary 覆盖。带剧透的答案须另写无剧透摘要。抽到自媒体时仍要提供核验依据和 boundary。讲完用 page 生成阅读页。未讲完时记 finished 为 false 和准确的 next。只有明确要求随机才先抽十题。
- 讲过具体技巧时，session、teach 或 followup 可附 practice。mode 为 language、music、taste 或 knowledge，focus 记录细节，demo 记录已做的示范，variation 记录变式，source 必须属于本讲来源。语言另写 target。response 仅记录实际尝试中的具体差异，不推断情绪或掌握程度。用完传 null。纯自拟练习用独立动作 rehearse，同级传上述字段，省略 source，不用于知识断言。按 mode 和目标语各留一个接续点，共至多十二个。该方向传 clear 为 true 即清除。练习不计入系列或正式讲次。

- `brief` 恢复当前十题、待处理批次、已选项、以后看、系列进度、停留处与反馈。只呈现和用户此刻有关的信息。命令不加参数能查完整历史，默认省略长文。旧题和旧讲可用 `recall 关键词` 查，也能从 `load()` 筛选。
- 要求续读时优先看上下文中的具体对象，再查未完成记录和 `progress`。多个方向确实难分时，只问一句消除歧义。当天时间少就缩小切口，保留关键材料，记录尚未讲到哪一段。不做学习任务清单。
- 只问上次之后有什么变化时，查旧讲的时间、来源和争议，重新打开关键原文并检索后续。分清新事实、更正、仍未解决的分歧。没有可核实的新增就直说。在同一讲用 `followup` 追记。
- 直接点题可跳过抽签。用户要的是当前事实就查实时资料。追问不强求生成整篇新讲义。

## 抽签与展示

普通随机从 [专题库](catalog.md) 抽。先看 brief，已有 pending 继续原批次。否则用 `physical`，默认十项，读者指定三个就用 `physical 3`。可追加一个 JSON 对象限制 fields、groups、kinds、forms、skip、omit。MCP 在 again_run 用 physical，args 中的数量是字符串。联网只向 RANDOM.ORG 发送数量和范围。程序固定有序池，按返回顺序保留首个序号，重复时只追加缺额，登记来源、版本、序号和本轮对应对象。服务不可用时不偷换抽取方式。来源说明见 [RANDOM.ORG](https://www.random.org/integers/)，未独立验证熵源。

其他物理随机源可手工导入。用 `pool`（可同样追加 JSON 过滤对象）取 version、size、order，取得 1 到 size 的不重复序号，在 write 的 draw 事件中填 mode 为 uniform、count、同一过滤范围及 sample（version、size、ranks、实际请求 source）。不能手选序号。材料只服务于已定专题。


选中的讲稿在 focus.question 保留备课返回的 subject.question。若表述经过改写，用 focus.originalQuestion 保留原问题，正文写法自由。正式论证须回到先前核验的具体材料。换用新版本、纠错或找到更直接的一手证据时，focus.sourceChange 说明原材料的局限和新证据的出处，同时在正文里解释改动。选题、库内带学及系列不能仅凭摘要登记完成。旧稿照常可读。

1. 进入会用到订阅的随机学习会话先执行一次 `start`。只抽自媒体、影视或长期题不更新无关订阅。它按本地日期独立验收固定源，库已是当天则不联网。不得按用户口味更换数据源。只想离线时用 `freshness`。用 `pool` 查剩余专题，`stats` 分列可用专题与订阅时效，`catalogReview` 自审专题，`groups "音乐"` 查具体分支。已有 pending 先恢复，`current` 读取已展示编号，`audit` 查看批次与作废记录。
2. 指定综合模式用 `draw mix`。本地抽取可追加 `--count=3` 等参数。明确只用本地系统随机源时，同概率抽专题用 `draw uniform`，分领域用 `draw spread`，长期文艺题用 `draw art`，产业和技术用 `draw industry`，理工与生活科学用 `draw science`，近 30 天用 `draw recent`。其他时间范围用 `mode: "recent"` 和整数 `days`（1 至 365，含本地今天）。限定领域或分支用 `fields`、`groups` 数组，临时避开用 `skip` 关键词数组。现有材料不足按实说明，严格范围未经同意不能放宽。处理 `audit.notices` 的日期警示，不宣称实时。明确指定 days 后只保留该时段内的订阅，可与领域、行业、科学或文艺模式同时使用。影视作品缺少准确发行日，不按订阅日期筛影片。指定 creator 时 days 按投稿发表日和内容适用期筛选。
3. 若有 pending.live，先按[实时审核](creators.md)处理本轮渠道，完成前不提交 offer。其余位置的 `drawn` 固定对象和原编号。核对原名、译名、不同版本、相同事件和历史别名。逐题打开有效资料，专题保留正式题名，按底本查实再说明。材料索引的标题不能直接拿来冒充专题。近期文章另查事件发生时间、后续和更正。抽到流派或作者时，选有出处的代表作品进入，保留原对象。冷门不构成换题理由。
4. 用 `invalid` 原位补抽必须给 `ref`（抽签 id）、`reason` 与具体的 `detail`。实质重复、索引错误、用户排除、多源无法核实分别用 duplicate / bad-data / excluded / unverifiable。页面不能访问先找同一对象的其他出处。物理抽签作废后进入 shortage，直接用 `physical` 以新外部序号补空位，或用 pool 取剩余版本与 missing，凭新 sample 提交 resume。不得自动转用本地随机。另有内容初筛，见下文。返回 shortage 保留合格项，用户同意后给 `resume`、`consent` 与新 `fields`、`groups` 或 `days`。要求整批换新才重新抽。
5. 用 `offer` 提交 `cards`，只含新抽的位置。每项有 `number, ref, title, why, sources, aliases, review`，依次为原编号、抽签 id、正式题名、一句话范围与一小段有细节的中文解释、实际查阅的网址数组、确切异名数组和核查依据。作品可附 `media`，与单讲 listen 或 watch 格式相同，省略 refs。按原编号展示，来源紧邻解释，隐藏内部核查字段。专题 sources 要保留核实的原始底本，失效需填 review.sourceChange 并核替代版本。补题保持其他编号。提交后意外中断从 current 恢复。

## 选题的最低要求

只看自媒体用 `draw creator`，可追加一个或多个平台名。写入动作支持 platforms、langs、fields 与 days 的交集。实时读投稿、核内容和时间、随机入选的顺序见[自媒体来源](creators.md)。实时范围不足时保留已核项，按用户意愿用 resume 续抽。普通作品先锁定题目，再找对应发行渠道。用户明确放弃当前批次时记录依据。

只想逛影视时用 `draw screen`，只看电影用 `draw screen 电影`，只要剧情剧集用 `draw screen 剧情剧集 迷你剧与独立单元剧`。专抽只从标注过版本类型的正式作品中取，数量不够就报告余量。可通过 `mode` 为 `screen` 的 `forms` 数组限定类型，其他可选项为电视动画、纪录节目、电视及网络节目、录像艺术。多种类型取并集，和 `groups`、`fields` 取交集。优先分散类型与原语，具体作品仍由程序随机抽取。同一剧换季换集不当作十道新题。具体学某部剧可以直接接在旧讲上。影视版本、平台初筛、用户提到的观看进度与旧链接修复见 [选片与核对入口](screen.md)。

百科和知识索引仅作定位。sources 须另含实际读过的原件、馆藏、原语报道或研究。同名美术作品在介绍中带上作者、年代或馆藏号。重大事件有多个报道时，review.theme 写同一稳定的时地和问题标识，实质不同的新发展另核。解释段落应具体且彼此不同。

订阅题的 review.checked 写复核当天，review.published 写核到的首发本地日。RSS dc:date 只有标注日，缺原文发表依据时按 unverifiable 处理。核出的真实首发超出本轮范围，用 invalid 的 date-mismatch，另给 source（原题网址）、published、detail。程序记住这条日期纠正。跨日恢复批次时保留原编号，先用 freshness 看本日订阅是否已更新。确有过窗需要补题且索引未更新时先用 start 更新订阅，再用 refreshWindow 只补过窗的位置，不记拒绝也不重抽整批。

每个 `review` 记录 `question`（这一讲能解释的具体问题）、`anchor`（看得到、读得到或查得着的原件、数据、制作细节或论证）和 `source`（须在 sources 中）。这两个问题都能回答，才值得请用户选择。用中文还原、解释，不要原样翻译新闻标题。脆弱的延伸、同稿多译、季度数字变动要核实有无实质新意。

先尝试从原对象中找更好的材料。纯宣传、无后续价值的滚动消息、没有新意的重复角度、核查后只有空话，可用 `reason: "thin"`，写明 `kind`（promotion / rolling / duplicate-angle / no-substance）、`source`、`detail`。该对象暂缓 90 天。单个位置最多因此自动换两次，再遇问题要停并说明。小众、不熟悉、非英语、没有播放器或与用户既往兴趣无关都不构成淘汰依据。

## 自然反馈、留存和选择

- `feedback` 记录 `meaning`、涉及的 `numbers` 数组、`scope`（默认本次）。需要换掉的位置列入 `replace`，先提交该反馈，物理抽签用 `physical fill`，本地抽签可在同一数组中追加带 `fill: true` 的 `draw`。同一次补位沿用原范围和结构。用户明确长期排除或解除时才写 `ban` 或 `allow` 原名和别名数组。要换角度时重写介绍，不吞掉用户想学的题。
- 认为太泛、像广告、都来自相同地域、已听过、今天不想碰，分别按用户实际指向处理。表示不满意就自然调整，无需特定词。既选了又评价时，先记偏好和选择，直接讲选中的题，不让用户等一轮无关的新题。
- `save`、`unsave`、`select` 接受当前 `number` 或历史整数 `id`。用 `saved` 查看以后看。选中后正式讲过才移出以后看。单纯没选不等于反感。
- 用户明确表示长期要求时，写 `scope: "长期"`、事项 `subject` 和忠实概括的 `evidence`，用同一个 subject 更新，更改前先查 `preferences`。撤回该事项加 `withdraw: true`。明确排除和恢复词只在长期范围使用。禁止从一次拒绝或相似人群推断其余偏好。

## 记忆使用

- 选定后先用 `prepare`，可指定历史卡片 id。按题目检查关联依据、材料类型和限制。重选已讲过的卡片时，prepare.resume 给出原讲 index、进度 next 与当前摘要。用 followup 指定该 index，别把另一讲当成这张卡的进度。用户已否定所选题时清除该选择。独立点题无需先制造候选。已学材料用 `trace 关键词` 找当前留存的正文、图示或对读记录，空格分开多个词，亦可附 `--index=讲次索引` 限定范围。返回 passage 对应这一讲阅读页中的段落，先确认重建的是同一讲。索引搜不到时用 recall 查异名或时间范围。未展示的题、只展示过和实际讲过的内容要明确区分。

- 每次实际学习按需查 `recall 关键词`。只传关键实体或异名，多个词须同时命中，结果按匹配程度和时间排序，每类至多六项。用 `--from=YYYY-MM-DD` 和 `--to=YYYY-MM-DD` 限定本地日期。查询不到先试原文、译名和别称。仅有 cards 代表看过候选，leads 只代表有线索，只有 sessions 的已讲内容能用来承接。未讲完要核实停留处。仍无命中就明确表示没有这段记录。
- 用 `evidence 讲次索引` 读取完整文章的问题、三处核心段落及对应依据，返回 passage 可在本讲页中定位。旧稿没有这组标注时用 trace 和 read 查原文。只用现行结论回答。用户要核对变化时用 `timeline 讲次索引` 区分旧稿、追加和更正。新事实不能写进过去的时间点。用 `memory` 查保存量和压缩情况。仅展示过且超过最近 120 项的普通题目精简为身份记录，找回后重新核实。收藏和已选保留，已学正文可以从 `read` 还原。最近 80 次抽取保留完整审计，旧抽签只保留次数和题目身份。
- `coverage` 分看最近 60 个候选和最近 20 讲。领域、材料语种、刊物版本、实际讨论地区分别统计。没记录的地方不能视为用户从未接触过。一个方向很少被选中时，下一次抽中就尝试更具体的切口，禁止把抽中的对象换成喜欢的话题。

## 系列与一讲

- 用户主动开系列才用 `plan`，写入 `name, goal, outline`。outline 是有顺序的讲次说明字符串数组。先把调研后的大纲给用户。用户明确接受后再用 `approve` 写入 `name, consent`。修改需再次确认，旧版在此之前继续生效。`progress` 给出最近确认版本的下一讲和暂停位置。同一目标下完全相同的讲次保留原进度。学完就停，不自动续订。
- `session` 登记真实讲过的内容。写 `topic, summary, sources, aliases, next`。摘要保留重要结论、依据、限制，next 记停留处或一条值得继续的方向。中途停下加 `finished: false`。随机选题带 `selected: true`，系列带 `name, lesson`（从 1 计），点题确有库内同一对象可附 `ref`。完整文稿随 `reading` 保存，见 [单次学习](lesson.md)。
- 记下主领域 `field`、实际阅读的语种代码数组 `languages`、内容实际涉及的地区数组 `regions`。不适用可留空。要点 `points` 每次至多五条，每条含 `fact`、关键词数组 `terms` 和本讲 sources 中的 `source`。只记已讲清楚、可查证的内容。追记补充时同源同事实合并。纠错时重新给出现行要点和仍成立的关联，旧版本进时间线。
- `followup` 用 `note` 追记最近一讲，必要时给 `index`（从 0 计）、`sources`、`next` 和 `finished`。继续半讲时追记同一条。纠错用新 `summary` 和查过的 `sources`，保留原摘要供追溯。未完成讲的续读位置不随纠错删除，读完时清掉旧停留点，另有后续方向再填 next。已有完整文稿须同时修正 `reading`，重新发布当前页。
- 讲完后，从材料中找一两处值得继续的具体关系。用 `find 原名` 在库里定位目标，核实同名和年份。把真正成立的关系写入 `session` 或 `followup` 的 `connections` 数组，每项含 `ref`（库内目标 id）、`why`（两者具体如何关联）、`source`（支持该关系的 HTTPS 原文）。没有证据宁可只留文字线索。抽题时不能临时造关系。`trails` 或 `trails 讲次索引` 查目标、证据及是否已经展示或学过。沿线探索不推进系列。
