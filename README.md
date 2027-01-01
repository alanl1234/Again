# Again

把一位能读材料、做示范、记住上次停在哪里的学习伙伴接进你的 Agent。可以随意探索陌生领域，也可以沿着自己定下的方向学习。

说「带我学点东西」，Agent 自己找一个值得看的细节，查过资料就讲。说「随机」，才会给你十个没见过的题目。想沿着自己的方向学，可以直接带来一句话、一件作品或一个问题。

**语言**可以从真实场景里的一来一回开始。**音乐**可以听同一段里两个声部如何配合，也可以在阅读页点击比较音程。**审美**可以对照构图、材质、色彩和声音。**其他知识**会沿着细节追到背后的技术、历史、经济或自然科学。哪怕只说了一句「这里我没听出来」，也足够让 Agent 换个办法带你再听。

## 开始使用

1. 克隆项目，在你使用的 Agent 中打开 **Again 目录本身**。支持项目指令的宿主可读取 AGENTS.md、CLAUDE.md 或 GEMINI.md。其他宿主按下文连接。
2. 准备 Node.js 18 或更新版本。联网更新和自媒体核查需要 Python 3.11 或更新版本。日常抽取无需安装 npm 包。
3. 直接说想学什么。首次综合抽取会尝试更新公开订阅。网络受限时可从常备索引探索。用 `AGAIN_PYTHON` 可指定本机 Python 可执行文件。

```sh
git clone https://github.com/alanl1234/Again.git
cd Again
node again.mjs stats
```

`stats` 只检查本地索引。检索原文、辨别来源、撰写讲解和承接追问由会话完成。使用这些功能需要允许助手读取项目、执行本地脚本并按需联网。

## 让不同 Agent 接手

| 宿主能力 | 接入方式 |
| --- | --- |
| 能读文件并运行命令 | 让 Agent 读 [AGENTS.md](AGENTS.md) 和[带学约定](.agents/skills/again/references/guide.md)。运行 `node again.mjs brief` 取进度，`node again.mjs guide` 取带学线索。所有命令可从别的工作目录用脚本绝对路径调用。 |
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

支持会话启动事件的宿主可以在进入 **专用学习会话** 时运行 `node again.mjs open`，或调用 `again_read` 的 `open`。让宿主把返回结果交给 Agent 生成第一条消息。它会查找可继续的动作、原题材料或旧讲的证据位置。没有进度时从常备索引找一件新对象，有待选题时保留选择权。这个入口本身只读、不联网、不自动选课。普通工作会话不要启用。宿主若只能在用户发言后运行，就由首次发言触发带学。

## 学习如何衔接

- **随机探索**会避开已展示的对象。可以只换其中几项，没选的题目不会被当成负面偏好。
- **作品与自媒体**采用不同顺序。电影、书和音乐先确定作品，再找可用版本。平台创作先抽渠道，再核对当下的投稿、日期和内容。未通过审核的投稿不进入候选。
- **深入一讲**时可以随时插问、暂停或回看证据。后续可重建旧讲，或者按当前日期重新核查变化。
- **系列**由学习者主动发起。确认目标和大纲后才推进，穿插随机探索不会改变系列进度。

## 本地数据与隐私

个人进度、选题历史、反馈和讲义保存在 `学习记忆.json`。临时阅读页为 `本讲.html`。两者及写入临时文件均已被 Git 忽略。请单独备份个人数据，分享时避免直接打包整个工作目录。使用在线助手、访问作品平台和更新数据源会产生相应的网络请求。

## 扩展索引

首次发布附带 **126,734 条**去重后的基础索引和 **55 个**人工整理的公开渠道。索引用于定位对象，具体主张要回原文查证。近期订阅、外部渠道清单和六个扩展目录由本机生成。下列命令可独立执行，在 macOS 或 Linux 上按环境将 `python` 换成 `python3`。

```sh
# 更新近期报道和文章目录
python -B -X utf8 .agents/skills/again/scripts/refresh.py --force
# 发现更多创作者渠道
python -B -X utf8 .agents/skills/again/scripts/discover.py
# 补齐文化遗产、诺奖、专门研究、行业、生活科学及影视目录
# 仅此项需要当前 Python 环境装有 lxml
python -B -X utf8 .agents/skills/again/scripts/catalog.py unesco nobel editorial industry everyday screen
```

上游网站和网络环境会影响可用范围。未生成扩展渠道清单时会使用随附的公开渠道。可用 `node .agents/skills/again/scripts/again.mjs inventory` 查看本机渠道。

## 随附数据的来源与许可

四份压缩索引位于 [catalog](.agents/skills/again/catalog)。每份的 `origins` 列出具体来源，条目保留原始地址。索引不包含馆藏图像、歌曲或视频文件。

| 文件 | 来源与处理 |
| --- | --- |
| `world.json.gz`、`arts.json.gz` | 维基百科中、日、英文各条目和目录的贡献者。根据[分科目录](https://en.wikipedia.org/wiki/Wikipedia:Vital_articles/Level_5)及分类与奖项页筛选、去重和重新分组。各页历史列出贡献者。这两份重组索引按 [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/) 共享。 |
| `moma.json.gz` | 从纽约现代艺术博物馆 [MoMA Collection](https://github.com/MuseumofModernArt/collection) 的 [CC0](https://creativecommons.org/publicdomain/zero/1.0/) 馆藏元数据中筛选作品记录。 |
| `wals.json.gz` | Dryer 与 Haspelmath 主编，2013 年，Max Planck Institute for Evolutionary Anthropology，[WALS Online](https://wals.info/)。合并并重组 [CLDF](https://github.com/cldf-datasets/wals) 的章节与特征元数据，按 [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) 署名。 |

以上许可适用于对应数据。项目代码和原创文档暂未指定开源许可证。

[使用说明](AGENTS.md) · [抽取和来源](.agents/skills/again/references/catalog.md) · [单次学习](.agents/skills/again/references/lesson.md) · [内容来源调研](内容来源与开源项目调研.md)
