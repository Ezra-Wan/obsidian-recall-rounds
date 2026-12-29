# Rondino 更新日志

## 4.0.0 · Rondino

### 合并选择题与背诵

- Recall Rounds 与 Quiz Rounds 合并为 **Rondino**，沿用 `xigai-mirror`。只需安装一个插件，选择题和背诵在同一面板分别建组。
- 保留圆点 R 图标，命令面板仍可搜 `Learn`。修复恢复工作区时可能重复新建面板的问题。
- 旧版 Quiz 停用后首次加载会复制选择题进度、分组、范围和索引，保留旧文件。背诵继续使用原存档。升级前请阅读[安装与升级](README.zh-CN.md#安装与升级)。
- 答题顺序和错题本分别切换。顺序、随机、混合各自保存普通练习和错题重练的进度。已移出错题本的题，距上次作答满 24 小时后才可能在混合模式中额外出现。
- 选项键最多支持前五项，其余可点选。按住空格时可以改选，松开时提交。平板保留触控翻题与历史错题手势。
- 统一 AI 导入提示词和检查工具。`--check` 继续检查背诵题，新加 `--check-quiz` 检查选择题。
- 合并离线构建与测试，打包后核对 ZIP 内的四个安装文件。

### 皮肤

- 新增 15 套内置皮肤。点学习面板或答题窗口的调色板即可切换，也可以从「个性化 → 皮肤」进入。点「默认」恢复原有外观。
- 单个 JSON 或 ZIP 可导入多组皮肤。展开和导入时保持当前外观，同名项自动编号，旧项不被覆盖。
- 样式与 PNG 图片保存在当前库的 `xigai-mirror/skins/`。导入后可以移走原件。移除当前皮肤所在的导入组会恢复默认。
- 修复长名称加编号后无法选用，以及窗口刷新失败时可能误删已保存副本的问题。

### 平板试用

- 学习面板使用 Obsidian 左侧栏。左右轻扫切换收藏，长按组名管理分组。普通模式用圆环表示首遍进度，极简模式只显示数字。
- 三格打卡默认显示为 20 像素，每格可点击区域为 44 × 44 像素。保留用户设置的方格大小，处理触屏点错相邻方格的问题。
- 抽背在正文定位，打开新笔记时进入阅读模式。点题旁的「…」可修改答案、插题或免背。

### English

Rondino 4.0.0 brings quizzes and written review into one plugin. Quiz order and mistake practice have separate controls and saved positions. Tablet users can switch modes with a swipe and manage groups with a long press. The same skin applies to the study panel and quiz window, with 15 built-in choices and JSON or ZIP imports.

**Upgrading from Quiz Rounds** requires the old `yiji-practice/` folder. Disable the plugin and keep the folder in place until you verify the copied records. Recall Rounds users keep the existing `xigai-mirror` folder. [Installation and upgrade notes](README.md#install-or-update)

## 3.4.0

### Learn 和背诵组

- 暂时移除「操作速查」、内置示例和笔记内教程。已创建的笔记留在原处。
- 在命令面板搜 `Learn`，或点左侧的 R。面板首次打开时停靠在文件列表下方，随机抽背在主文档区打开原笔记。与 Quiz Rounds 同时启用时共用入口和设置。
- 所有背诵组都列在首页。点「＋」建组，用铅笔调整笔记。可以跨文件夹勾选，一篇笔记也能加入多个组。只有入组的笔记才显示题旁打卡。
- 在「个性化」中新增极简模式。进度条缩到数字下方，右侧只留抽背按钮。右键或长按组名仍可管理分组。
- 双击组名或右键选「重命名」，直接在原处改名。按 Enter 或移开焦点保存，Esc 取消。原来的勾、收藏和笔记归属都保留。
- 点题旁的星标收藏。拨到收藏模式，组名旁显示收藏数，交叉箭头只抽该组收藏的题，三勾题也能再抽。
- 修复右键菜单缺少编辑图标、后台刷新打断输入或使下一次点击失效的问题。

### 在原笔记里背题

- 阅读时可以给单道题写备注，展开后显示在题目右侧。备注写入 Markdown，离开插件仍能阅读。
- 可直接修改答案、插入或新建题目。保存前核对题名、相邻题目和原文，只替换改动的部分。题号按原文显示，插题保留后续题名。
- 可以调整或停用标题、行首前缀识别。修改规则后可在 Learn 里保留或恢复。混合笔记会跳过成对的 `quiz` 标记中的选择题。
- 支持从 Markdown 文件或剪贴板导入，查看题干与答案的识别范围。可复制 AI 导入提示词、检查结果，也能使用 [SKILL.md](SKILL.md) 和只读检查命令。

### 打卡和恢复

- 改答案保留原题的勾。整节改名且题目能唯一对应时，可确认保留原记录。文件移走后，组内保留原路径，可以重新选择匹配的笔记。
- 可选「相同题同步打卡记录」。范围是本库所有背诵组，按完整题名匹配，取最低打卡次数。开启后可保留同步或恢复开启前的记录，重启后仍可选择。
- 默认删除组会保留进度。选择永久清除时，只清除该组独有笔记的打卡记录。

**升级**　沿用 `xigai-mirror` 目录并保留 `data.json`。[安装与升级](README.zh-CN.md#安装与升级)

### English

Version 3.4.0 adds the shared Learn panel, inline group renaming, Minimal mode, folder selection and a favorites switch. The built-in examples and walkthrough are temporarily unavailable. Existing notes stay in your vault. Grouped notes show checkmarks next to each question. You can write a note in the margin, edit an answer in Reading view, and insert a question without renumbering the rest. Learn can check an import, reconnect a missing note, or restore previous checks after you enable matching-title sync. [Installation and upgrade notes](README.md#install-or-update)

## 3.3.0 · Recall Rounds · 2026-12-25

「逐题背诵」更名为 **Recall Rounds（逐轮复习）**。沿用原来的插件 ID、数据目录和命令 ID。升级时只替换 `main.js`、`manifest.json` 和 `styles.css`，保留 `data.json`。

- 新增「随机跳题」。在组名旁点交叉箭头只抽这个组，通过命令面板或自定义快捷键可以从所有组抽题。跨组重复的笔记只计一次。
- 零勾题先抽完，再按一勾题和二勾题每题 2∶1 的权重抽取。同轮有其他题时避免连抽同一道。三勾、免背和重名冲突题不参与。跳转不会替你打勾。
- 阅读模式和实时预览会短暂标出目标。跳到已打开的笔记时复用原标签，重启后能唤醒后台标签。切走标签或题干有变动时，放弃过期的定位请求。
- 可选标题级别、行首前缀、打卡大小、样式和三遍颜色。保存新规则后可以回到笔记查看，再确认保留或恢复。旧数据沿用原识别范围。
- 中英文示例、界面语言和快捷键入口集中在背诵设置里。删除组时可以清除独有记录，其他组共用的记录保留。
- 修复独立窗口中题目右键菜单失效，以及关闭插件后仍显示打卡方格的问题。
- 修复识别规则产生重名时误清无关记录的情况。切换规则或重启后，未冲突的进度与免背设置仍在。

### English

The display name changed from 逐题背诵 to **Recall Rounds**. Keep the original folder and `data.json` when upgrading.

- Jump to a random question within one group or across all groups. Unseen questions come first. After that, each question with one check has twice the weight of one with two. A jump never records a review.
- Reuse open tabs, including tabs restored after a restart, and locate the exact question in a folded section. Skipped, completed and ambiguous questions stay out of the draw.
- Customize heading levels, prefixes and checkmarks. Try the matching rules in your notes before keeping them. Keep your settings and your progress when you restore previous rules.
- Use the question menu in pop-out windows. Disabling the plugin now removes its controls from those windows too.
- Open the English or Chinese example from Review settings. Delete a group with or without its exclusive review records. Keep progress for shared notes and unrelated questions when duplicates arise.

## 3.3.0-preview.3 · 公开试用

- 修复同一小节出现重名时，更长前缀可能导致未重名题目的打卡和免背记录丢失的问题。
- 索引尚未完成时，暂缓保存识别规则并保留草稿，避免遗漏冲突和恢复记录。
- 首次试用请先了解默认的索引和统计范围。随机跳题列入后续待办。

## 3.3.0-preview.2 · 本地预览

- 侧栏设置按钮直达 Obsidian 的插件设置页。语言、快捷键、背诵范围、题目识别和打卡外观集中在同一页。组合键由 Obsidian 管理。
- 移除首次使用提示和速查弹窗。「操作速查」按钮、命令和原快捷键直接打开示例。
- 《太空》和《Space》增加打卡、格式识别、转义、分组与免背的操作示范。英文题目使用半角 `Q:` 和 `Question:`，中文保留 `问：`。
- 再次打开示例时，已打开的标签页会成为当前操作对象。旧版示例和自行编辑过的同名笔记会保留原文。
- 删除背诵组时可选择永久清除本组独有的打卡记录。共享进度、笔记和免背设置保留。
- 保存识别规则后在窗口顶部显示题数变化。保留、恢复和关闭都需要二次确认，重新启动后仍能继续决定。

## 3.3.0-preview.1 · 本地预览

- 合并自定义识别、三遍打卡外观和双语演示，供桌面版试用。
- 升级前请备份插件目录。中文版《太空》和英文版《Space》是独立示例，切换语言后可从速查打开对应笔记。

## 3.3.0-dev.4 · 语言功能分支

- 从操作速查打开与所选语言对应的《太空》或《Space》示例。文件名、标题、五组问答和操作提示均提供中英文版本。
- 未修改的示例可重复打开。遇到同名笔记或编辑过的示例时，用带编号的新文件保留原文。

## 3.3.0-dev.3 · 语言功能分支

- 操作速查提供自动、中文和英文选项。自动模式优先使用 Obsidian 界面语言，失败时参考系统语言。
- 空的 `question-review-guide` 代码块按当前语言显示打卡、识别和转义提示。
- 背诵设置、分组和打卡操作同步切换语言。保留用户填写的组名、未保存的设置草稿和打卡记录。

## 3.3.0-dev.2 · 开发中

- 新库默认同时识别行首的 `Q:` 和 `Q：`，保留已有自定义规则。旧库已有打卡或单题免背记录且未配置规则时，沿用原范围。
- 阅读视图按笔记原文定位题目。用 `Q\:` 或行内代码展示前缀时，即使示例与真题同名，也只为真题显示打卡标记。
- 更新中英文操作速查和示例，补充展示前缀、切换识别规则和撤销打卡的方法。

## 3.3.0-dev.1

- 背诵组旁新增设置入口，操作速查移至设置窗口右上角。
- 支持自选标题级别和多个行首前缀。保存前预览题数，新增重名需要确认。
- 支持调整打卡标记的大小、形状和三遍配色，分层进度条同步使用自定义颜色。
- 按题目格式区分打卡和单题免背记录。升级时仅迁移能明确对应的旧记录，回退版本需恢复相应的数据备份。
- 修复阅读模式下连续换行导致的题目位置偏差。设置写入失败时保留原有进度，允许重试。

## 3.2.0 · 2026-12-25

首个稳定发行版，延续已有的 3.x 版本号。

### 功能

- 从三级标题和以 `Q：` 开头的普通段落行识别题目，在阅读模式和实时预览中逐题打卡。
- 支持三次打卡、分组复习、分层进度条、小节及文档计数。
- 允许在文档、整节和条目之间切换管理方式，保留未发生冲突的进度。
- 提供中英文操作速查和快捷键设置入口。

### 修复

- 不同小节的同名题独立记录，过滤、重排或折叠不会按可见顺序转移打卡状态。
- 同一范围内发生重名时显示警告，停用打卡并清除冲突题的旧记录，避免题干恢复后旧勾重新出现。
- 修复标题复用、局部渲染和文件夹改名时可能出现的按钮错位或进度丢失。

### 升级提示

保留插件 ID 和本地数据文件。旧版中无法明确归属的重名记录不会按旧序号分配。升级前建议先备份插件目录。
