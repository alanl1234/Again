# Again

在 Codex 会话里探索陌生领域，也能沿着自己定下的方向持续学习。

说一句「随机抽十个」，Again 会从本地索引里抽题，查过具体材料后，给出十段可以直接选择的介绍。选中一道，讲解就从一件作品、一段原文、一次实验或一组真实数据开始。需要并排看材料时，会话会配一张本地阅读页。

## 开始使用

1. 克隆项目，在 Codex 中打开 **Again 目录本身**。
2. 准备 Node.js 18 或更新版本。联网更新和自媒体核查需要 Python 3.11 或更新版本。日常抽取无需安装 npm 包。
3. 直接说想学什么，或输入 `$again`。首次综合抽取会尝试更新公开订阅。网络受限时可以从常备索引探索，近期内容以实际核查结果为准。

```sh
git clone https://github.com/alanl1234/Again.git
cd Again
node .agents/skills/again/scripts/again.mjs stats
```

`stats` 只检查本地索引。检索原文、辨别来源、撰写讲解和承接追问由会话完成。使用这些功能需要允许助手读取项目、执行本地脚本并按需联网。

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
