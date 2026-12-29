# Rondino

[**下载 4.0.0 · Download**](https://github.com/Ezra-Wan/obsidian-rondino/releases/download/4.0.0/obsidian-rondino-4.0.0.zip) · [简体中文](README.zh-CN.md) · [English](#english) · [更新日志 · Changelog](CHANGELOG.md) · Obsidian 1.7.2+

在 Obsidian 里练选择题、复习错题，在原笔记旁给大题打卡。选择题组和背诵组共用一个面板，点左侧圆形 R 或在命令面板搜 `Learn` 即可打开。

- **选择题**支持单选、多选、图片、公式和答案解析。顺序、随机和混合练习分别记录进度，错题可单独重练。
- **背诵**支持三次打卡、分组抽背和收藏。题旁备注和答案修改会写回 Markdown 原文。
- **题库**可直接使用库内笔记，也可导入 Markdown 并核对识别出的题目与答案。
- **外观**内置 15 套皮肤，支持从 JSON 或 ZIP 导入自定义样式。

## 安装与升级

将 `obsidian-rondino-4.0.0.zip` 解压到当前库的 `.obsidian/plugins/`，保留文件夹名 `xigai-mirror`。重新加载 Obsidian，在第三方插件中启用 **Rondino**。

**升级前，先停用旧插件并备份其目录。** 从 Recall Rounds 升级时，只替换 `main.js`、`manifest.json`、`styles.css` 和 `SKILL.md`，保留 `data.json` 与所有子目录。

从 Quiz Rounds 迁移时，保留 `yiji-practice/` 目录。Rondino 首次加载选择题时会复制同一库中的旧记录。已有 `xigai-mirror/quiz/` 时会继续使用其中的记录。核对分组、错题和进度后再处理旧目录。

支持平板触控，iPad 真机体验仍待验证。

## English

Practice multiple-choice questions, revisit mistakes and track review passes beside written answers in your Obsidian notes. Both question types share one panel. Open it from the round R icon or search for `Learn` in the command palette.

- **Quizzes** support single and multiple answers, images, formulas and explanations. Sequential, random and mixed practice each remember your place. You can review mistakes separately.
- **Written review** includes three checkmarks per question, random review by group and favorites. Remarks and answer edits are saved to the original Markdown.
- **Question banks** can use notes already in your vault. Import Markdown and check the detected questions and answers before saving.
- **Appearance** includes 15 built-in skins. You can also import custom styles from JSON or ZIP files.

### Install or update

Extract `obsidian-rondino-4.0.0.zip` into your vault’s `.obsidian/plugins/` directory. Keep the folder name `xigai-mirror`. Reload Obsidian and enable **Rondino** under Community plugins.

**Disable and back up existing plugins before upgrading.** For Recall Rounds, replace only `main.js`, `manifest.json`, `styles.css` and `SKILL.md`. Keep `data.json` and all subfolders.

For Quiz Rounds, keep `yiji-practice/` in the same vault. Rondino copies its records when quizzes first load. If `xigai-mirror/quiz/` already exists, Rondino keeps using that copy. Check your groups, mistakes and progress before removing the old folder.

Touch controls are available on tablets. Testing on a physical iPad is still pending.

[MIT License](LICENSE)
