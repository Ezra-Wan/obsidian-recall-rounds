# Rondino 开发说明

## 构建和测试

使用 Node.js 24。构建、测试和打包只依赖 Node 内置模块，无需安装第三方依赖。

| 在仓库根目录运行 | 结果 |
| --- | --- |
| `npm run build` | 从 `src/` 生成安装目录 |
| `npm test` | 构建并执行本仓库测试 |
| `npm run check` | 只读比较源码与已生成文件。先构建一次 |
| `npm run package` | 生成 `dist/obsidian-rondino-<版本>.zip` 并逐字节核对 |

安装包只含插件目录下的 `main.js`、`manifest.json`、`styles.css` 和 `SKILL.md`。覆盖更新时，保留库内的设置和练习记录。改动源码后重新构建。构建脚本会检查循环依赖、找不到的模块和未接入的源码。

生成目录为 `dist/xigai-mirror/`。仓库根目录也保留生成的 `main.js`，用于兼容直接安装和命令行检查。修改 `src/` 后请把重新生成的 `main.js` 一起提交。

## 一个插件，两类记录

`src/plugin.js` 导出唯一的 Obsidian 插件。保留原 ID `xigai-mirror`。选择题模块 `src/quiz-plugin.js` 借用宿主注册命令和事件。学习面板、图标、设置和导入页由 `src/study-area.js` 创建，两类组使用 `src/group-controls.js` 的同一套控件。

- 背诵题识别和笔记编辑见 `parser.js`、`index-notes.js`、`edit.js`。打卡和同名同步见 `progress.js`、`title-sync.js`。题旁操作由 `recall-presenter.js` 校验。
- 选择题解析、来源和分组见 `markdown.js`、`library.js`、`collections.js`。题序、错题和答题状态见 `engine.js`、`session.js`。答题框通过 `quiz-presenter.js` 读取显示内容和提交操作。
- 外观入口由 `src/skin-picker.js` 共用。`src/skin-theme.js` 给各窗口应用预定义属性和 CSS 变量，切回默认或卸载时清理。选项字母与五键快捷键、答题顺序、错题本、打卡、收藏、备注和题目内容仍由原控件处理。

### 皮肤导入与复测

最小示例可直接存为 UTF-8 JSON。`version` 表示本分支的文件格式版本。

```json
{
  "version": 1,
  "groups": [
    {"name": "试色", "styles": [{"name": "海蓝", "look": {"colors": {"quiz": "#5a8ae6"}}}]}
  ]
}
```

- ZIP 根目录放 `skin.json`，PNG 可放在多层子目录。贴图使用相对路径，例如 `look.textures.panel.file` 可填 `素材/面板/底纹.png`。单文件 JSON 可用顶层 `images` 把相同路径映射到 PNG 的 Base64 内容。字段和限额见 `src/skin-input.js` 和 `src/skin-file.js`。不载入外部链接、脚本或自定义 CSS。
- 界面只显示组名和样式名。组名全局判重，样式名在各组内判重。空名用「组1」「样式1」起编，重名从 1 起找空缺后缀。作者和图片目录不参与分组。
- `src/skin-store.js` 通过知识库文件接口把样式和引用的图片存进插件的 `skins/group-<id>.json`，再更新 `skins/index.json`。重启只读库内副本。选择和删除均按内部编号处理。
- 在空库导入 [blank-skins.zip](tests/fixtures/blank-skins.zip)，应新增 6 组共 12 套。首组依次显示「空白」「空白1」「空白3」「空白2」「空白4」。再次导入应保留原组和当前选择。选中一套后移走原包，重启检查选中项，再移除该组检查默认外观。运行 `node --test tests/skins.test.cjs` 可单独复测。

### 升级与重试

根目录 `data.json` 继续保存背诵记录和设置。选择题使用子目录 `quiz/`，包含 `data.json`、`study-groups.json`、`study-scope.json`、`question-index.json` 中实际存在的文件。前两者分别记录作答进度及题组偏好，后两者保存范围规则和题目索引。题目索引可包含题文和答案。

`src/quiz-store.js` 使用当前知识库的配置目录和 Obsidian 的文件接口。仅当目标目录尚未建立、旧插件已停用时，才从同库的 `yiji-practice` 导入。先检查旧文件格式，再写入临时目录并逐个回读，复查来源未变后将临时目录改名为 `quiz`。失败时保留原件，下次加载可重试。若目标目录已存在，则以它为准。不要提前创建空的 `quiz` 文件夹，也不要把旧 Quiz 的 `data.json` 放到 `xigai-mirror` 根目录。

客户端原有的 Recall 命令 ID 保持不变。旧版选择题的 Obsidian 自定义热键如需沿用，请在快捷键设置中重新绑定到 Rondino 的「开始刷题」。答题框内的选项键位随选择题记录保留。

## 检查导入文件

在根目录或安装目录执行。第一条检查选择题，第二条检查大题，混合笔记分别执行。

```sh
node main.js --check-quiz "题库.md" --summary
node main.js --check "题库.md" --summary
```

省略 `--summary` 可看题干、选项、答案和原行号。`--expect N` 核对原始题数，`--find` 和 `--line` 筛选返回的题目。背诵使用自定义规则时传入 `--marker`。两条命令只读取指定文件或标准输入，不访问学习记录。完整说明见 [SKILL.md](SKILL.md)。

## 合并版回归检查

- 在空库只装 `xigai-mirror`，确认仅有一个 Rondino 面板和设置页。命令面板仍可搜 `Learn`。将同一份混合笔记分别加入选择题组、背诵组，检查答题、打卡、收藏和重启恢复。
- 在临时库先用独立版生成错题、草稿、打卡和收藏，记录旧目录校验值。停用旧插件，按 README 升级，确认恢复时不新增第二个面板，继续答题后原目录仍未改变。
- 用 `tests/quiz-store.test.cjs` 覆盖导入中断、存储权限、文件变化和重复启动。用 `tests/plugin.test.js` 检查合并入口、命令、窗口、旧版并存及卸载时序。
