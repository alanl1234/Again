# Again

**一次把一个问题讲透。** Again 让 Agent 负责选材、查证和讲解。选定对象后，你可以在一条回复里读完理解它需要的背景、关键过程、证据和结论。作品、数据图示和资料对读放到相应段落和本地阅读页。

说「带我学点东西」，Agent 从有底本的专题中选一个问题，查过资料就讲。说「随机」，默认给你十个未展示专题，也可指定更少。想沿着自己的方向学，可以直接带来一句话、一件作品或一个问题。

**语言**从真实场景讲到语义、语域和换种说法的差异。**音乐**从具体版本讲到声音怎样组织起来。**审美**通过构图、材质、色彩和作品对照解释判断。**其他知识**可以追到技术、历史、行业和自然科学，沿关键细节把机制讲清。

## 什么值得占一讲

先看它对理解自然环境、人类社会、文化传统或一门学科有什么分量。独立专题可以是一部重要作品、一段历史进程、一种思想传统，或可以反复用来理解其他问题的学科知识。少有人知道的传统也可以有分量。重要作品本身可以直接学。单凭一个馆藏编号、一项尺寸或一次新闻更新无法获得一个题位。

[专题目录](.agents/skills/again/subjects)的每项都标明所属脉络、入选理由、本讲范围和可以回到原件的位置。默认抽签从专题中不放回地取样。底本与题目一起固定，讲到局部还要回到主线。章节和材料的增加不会给同一个专题增加抽签机会。没有自动订课或进度考核。

`node again.mjs pool` 查看按本机记录去重后可用的专题及顺序。明确随机时用 `node again.mjs physical 3` 等命令向 [RANDOM.ORG](https://www.random.org/integers/) 请求序号，数量默认 10。只发送数量和范围，信任服务方对大气噪声的说明，没有独立熵源证明。失败会停止。离线同概率抽取用 `draw uniform`，综合探索用 `draw mix`，两者使用系统随机源。近期、影视与平台作品可单独探索。普通抽签余量不足会说明缺口，维护和抽题分开。

## 一讲如何核对

Agent 备课时取回原题承诺和具体材料，独立核对来源。交付前将正文里的观察、中间推理、检验、局限和答案定位到原段落，检查是否漏讲、是否回到了原题。检查不会规定文章长度或标题。程序能发现缺项、重复段落和引用断开，事实和推论仍需 Agent 阅读原件后逐项核实。

## 开始使用

1. 克隆项目，在你使用的 Agent 中打开 **Again 目录本身**。支持项目指令的宿主可读取 AGENTS.md、CLAUDE.md 或 GEMINI.md。其他宿主按下文连接。
2. 准备 Node.js 18 或更新版本。联网更新和自媒体核查需要 Python 3.11 或更新版本。日常抽取无需安装 npm 包。
3. 直接说想学什么。首次综合抽取会尝试更新公开订阅。网络受限时可从常备索引探索。用 `AGAIN_PYTHON` 可指定本机 Python 可执行文件。

```sh
git clone https://github.com/alanl1234/Again.git
cd Again
node again.mjs stats
```

`stats` 分别报告可学专题与近期订阅时效。`catalogReview` 可检查领域、出处集中度、重复作品和共用页面。检索原文、辨别来源、撰写讲解和承接追问由会话完成。使用这些功能需要允许助手读取项目、执行本地脚本并按需联网。

## 让不同 Agent 接手

| 宿主能力 | 接入方式 |
| --- | --- |
| 能读文件并运行命令 | 让 Agent 读 [AGENTS.md](AGENTS.md) 和[带学约定](.agents/skills/again/references/guide.md)。用 `node again.mjs lead` 备课，`node again.mjs review` 复核讲稿。所有命令可从别的工作目录用脚本绝对路径调用。 |
| 能加载项目技能 | 读取 [SKILL.md](.agents/skills/again/SKILL.md)。保留整个仓库的相对目录结构。 |
| 支持本地 MCP stdio | 启动命令用 `node`，唯一参数为克隆目录内 `mcp.mjs` 的绝对路径。连接后让 Agent 调用 `again_manual` 读取 guide。 |
| 只能读文本 | 把[带学约定](.agents/skills/again/references/guide.md)作为会话指令。可以当场练习和讨论，无法直接读写本地进度、核验题库去重或生成本地页面。 |

MCP 宿主若采用 `mcpServers` 配置，可使用下面的结构，把路径替换为实际位置。只连接受信任的 Agent。工具可读写个人进度、请求预设公开来源、生成本讲页面。联网研究原文和播放媒体取决于宿主能力。

```json
{
  "mcpServers": {
    "again": {
      "command": "node",
      "args": ["/absolute/path/to/Again/mcp.mjs"]
    }
  }
}
```

命令行与 MCP 读写同一份本机记忆。更换 Agent 时指向同一个目录，跨设备不会自动同步。MCP 随宿主启动并在输入关闭后退出。主动带学发生在对话内，项目不在后台唤醒 Agent 或发送通知。

### 让 Agent 先开口

支持会话启动事件的宿主可以在进入 **专用学习会话** 时运行 `node again.mjs open`，或调用 `again_read` 的 `open`。让宿主把返回结果交给 Agent 生成第一条消息。它会查找可继续的动作、原题材料或旧讲的证据位置。没有进度时从专题目录找一个新方向，有待选题时保留选择权。这个入口本身只读、不联网、不自动选课。普通工作会话不要启用。宿主若只能在用户发言后运行，就由首次发言触发带学。

## 学习如何衔接

- **随机探索**会避开已展示的对象。可以只换其中几项，没选的题目不会被当成负面偏好。
- **作品与自媒体**采用不同顺序。电影、书和音乐先确定作品，再找可用版本。平台创作先抽渠道，再核对当下的投稿、日期和内容。未通过审核的投稿不进入候选。
- **深入一讲**时可以随时插问、暂停或回看证据。后续可重建旧讲，或者按当前日期重新核查变化。
- **系列**由学习者主动发起。确认目标和大纲后才推进，穿插随机探索不会改变系列进度。

## 本地数据与隐私

个人进度、选题历史、反馈和讲义保存在 `学习记忆.json`。临时阅读页为 `本讲.html`。两者及写入临时文件均已被 Git 忽略。请单独备份个人数据，分享时避免直接打包整个工作目录。使用在线助手、访问作品平台和更新数据源会产生相应的网络请求。

## 一套可以直接学习的目录

作品、问题、历史进程和思想传统都能直接查找、抽取和开讲。未通过内容审查的条目退出常备目录。直接说出题名，或使用 `find` 查看相符条目、范围和来源，再用 `lead topic` 接题名或编号。明确点题不受随机去重限制。目录里没有的内容也可以点题研究。

维护时用 `node again.mjs catalogReview` 检查同一作品被拆成多题、相同解释重复出现、某一机构过于集中的情况。查阅[入库与维护约定](.agents/skills/again/references/catalog.md)了解审题和可选本机扩展。扩展和公开目录走同一套抽取规则。新增文件默认不会进入 Git，备份时请单独检查本机扩展和学习记忆。

近期进展和自媒体保留独立的时效核查。下列更新只影响当期订阅或渠道，不会自动扩充常备目录。

```sh
# 更新近期报道和文章目录
python -B -X utf8 .agents/skills/again/scripts/refresh.py --force
# 发现更多创作者渠道
python -B -X utf8 .agents/skills/again/scripts/discover.py
```

上游网站和网络环境会影响可用范围。未生成扩展渠道清单时会使用随附的公开渠道。可用 `node .agents/skills/again/scripts/again.mjs inventory` 查看本机渠道。

## 来源与署名

各专题的底本字段指向原作、馆藏、教材、论文或研究文章，保留具体定位与可查细节。没有捆绑音乐、电影、图片或整篇文章。旧版压缩目录已停用，旧标识仅在同一学习对象可确认时映射到新专题，历史记录原样保留。以下保留旧版来源与署名。

| 文件 | 来源与处理 |
| --- | --- |
| `world.json.gz`、`arts.json.gz` | 维基百科中、日、英文各条目和目录的贡献者。根据[分科目录](https://en.wikipedia.org/wiki/Wikipedia:Vital_articles/Level_5)及分类与奖项页筛选、去重和重新分组。各页历史列出贡献者。这两份重组索引按 [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) 共享。 |
| `moma.json.gz` | 从纽约现代艺术博物馆 [MoMA Collection](https://github.com/MuseumofModernArt/collection) 的 [CC0](https://creativecommons.org/publicdomain/zero/1.0/) 馆藏元数据中筛选作品记录。 |
| `wals.json.gz` | Dryer 与 Haspelmath 主编，2013 年，Max Planck Institute for Evolutionary Anthropology，[WALS Online](https://wals.info/)。合并并重组 [CLDF](https://github.com/cldf-datasets/wals) 的章节与特征元数据，按 [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) 署名。 |

以上许可适用于对应数据。项目代码和原创文档暂未指定开源许可证。

[使用说明](AGENTS.md) · [抽取和来源](.agents/skills/again/references/catalog.md) · [单次学习](.agents/skills/again/references/lesson.md) · [内容来源调研](内容来源与开源项目调研.md)
