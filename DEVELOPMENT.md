# Recall Rounds 开发说明

## 构建和测试

使用 Node.js 24。构建、测试和打包只依赖 Node 内置模块，无需安装第三方依赖。

| 在仓库根目录运行 | 结果 |
| --- | --- |
| `npm run build` | 从 `src/` 生成安装目录 |
| `npm test` | 构建并执行本仓库测试 |
| `npm run check` | 只读比较源码与已生成文件。先构建一次 |
| `npm run package` | 生成 ZIP，随后重新计算并逐字节核对 |

安装包只含插件目录下的 `main.js`、`manifest.json`、`styles.css` 和 `SKILL.md`。覆盖更新时，保留库内的设置和练习记录。改动源码后重新构建。构建脚本会检查循环依赖、找不到的模块和未接入的源码。

生成目录为 `dist/xigai-mirror/`。仓库根目录也保留生成的 `main.js`，用于兼容直接安装和命令行检查。修改 `src/` 后请把重新生成的 `main.js` 一起提交。

- 识题和笔记变动在 `src/parser.js`、`src/index-notes.js`、`src/edit.js`。记录和同步在 `src/progress.js`、`src/title-sync.js`。
- `src/recall-presenter.js` 验证题旁操作。`src/inline-controls.js`、`src/reading.js` 和 `src/editor-decorations.js` 负责显示。
- `src/plugin.js` 组合各模块，检查是否有同名方法。`src/recall-check.js` 用于导入检查，运行 `node main.js --check "题库.md" --summary` 即可核对识题数量。

## 皮肤接口 v1

一份皮肤可以只换配色，也可以自己画 Learn、答题框或题旁控件。Quiz 和 Recall 独立安装。在同一个库里，两边共用一次注册和一次选择。

### 先试一份配色

下面是一个独立 Obsidian 插件的 `main.js`。把它和该插件自己的 `manifest.json` 一起安装。启用后，到 Learn 的「个性化 → 皮肤」里选择「松墨」。只有默认皮肤时，这一行会隐藏。

```js
const { Plugin } = require('obsidian')

module.exports = class Pine extends Plugin {
  onload() {
    const workspace = this.app.workspace
    let attached
    let remove
    const connect = api => {
      if (api.version !== 1 || api === attached) return
      remove?.()
      remove = api.registerSkin({
        api: 1, id: 'example.pine', name: '松墨',
        variables: {
          '--rr-quiz': '#7766cd', '--rr-recall': '#22896f',
          '--rr-warning': '#cb7e31', '--rr-mark1': '#22896f',
          '--rr-solid': '#5945aa', '--rr-radius': '6px'
        }
      })
      attached = api
    }
    this.register(() => remove?.())
    this.registerEvent(workspace.on('rounds:skins-ready:v1', connect))
    workspace.trigger('rounds:skins:v1', connect)
  }
}
```

主动请求覆盖 Rounds 先启动的情况，监听就绪事件覆盖皮肤先启动和 Rounds 重载的情况。作者只需要注册，由使用者选择。停用皮肤时回到默认，重新加载同一 ID 会恢复原选择。手动选回默认会取消记忆。

| 方法 | 返回值或用途 |
| --- | --- |
| `registerSkin(definition)` | 返回注销函数。重复 ID、保留名 `default` 和不兼容版本会报错 |
| `list()` / `active()` | 返回可选的 `{id, name}` 列表和当前 ID |
| `select(id)` / `reset()` | 切换或恢复默认。找不到的 ID 返回 `false` |
| `subscribe(fn)` | 列表或选择变化时收到当前 ID，返回取消订阅函数 |

ID 使用字母、数字、点、连字符或下划线，以字母或数字开头，最长 96 个字符。建议用作者名加皮肤名，例如 `example.pine`。仅在信任皮肤提供方时启用它。提供方拥有普通 Obsidian 插件权限。Rounds 不会执行笔记中夹带的脚本，也不会自动加载库里的 HTML 或 JSON。

### 用自己的界面

在上面 `registerSkin` 的参数里加入以下字段即可替换答题框。这个例子只放了题目、选项、反馈和主按钮，刻意省去了翻页等操作。按钮可直接写 `data-action`，也可以在 `bindings` 里把现有元素的选择器映射到动作。

```js
views: {
  quiz: `
    <h2 data-field="stem"></h2>
    <button data-repeat="choice" data-action="choice">
      <b data-field="letter"></b> <span data-field="text"></span>
      <span data-field="mark"></span>
    </button>
    <p data-field="summary"></p>
    <div data-part="solution" data-field="solution"></div>
    <button id="go" data-field="primary"></button>
    <button data-action="restart">再来一轮</button>
    <button data-action="close">关闭</button>`
},
bindings: { quiz: { '#go': 'confirm' } },
css: `
  [data-view="quiz"] { padding: 1rem; color: var(--rr-text) }
  [data-action="choice"] { display: block; margin-block: .5rem }
  [aria-pressed="true"] { outline: 2px solid var(--rr-accent) }
  [data-state="summary"] #go,
  [data-action="restart"]:disabled { display: none }
`
```

- 省略某个视图，沿用默认界面。指定空字符串会得到空视图。作者可以只放自己需要的按钮。未识别的动作不会执行。模板渲染抛错时，该处恢复默认。
- 字符串模板支持常用排版元素、按钮和内嵌 SVG。脚本、事件属性和不在支持范围内的标签会移除。动态内容使用 `data-field`。只读的值来自当前页面。交卷前不会向皮肤传入正确选项或解析。
- 需要其他控件时，把对应视图写成函数 `({root, state, dispatch}) => { … }`。在 `root` 内创建元素，可返回清理函数。每次重绘都会替换旧视图，旧按钮随即失效。使用 `dispatch('choice', 1)` 选择第二项，用 `dispatch('confirm')` 提交。直接打开菜单时要传锚点，如 `dispatch('mode', null, button)`。
- 模板的 `css` 仅作用于自定义视图内部。默认界面可用 `variables` 传入以 `--rr-` 开头的字符串，或用 Obsidian CSS 片段按 `[data-rounds-view="quiz"] [data-action="mode"]` 等选择器调整。根元素同时标有 `data-rounds-skin`，控件有 `data-rounds-part` 或 `data-action`。外部样式不能穿透自定义视图的 Shadow DOM。

### 视图、字段和动作

| 视图 | 可以读取的内容 | 操作 |
| --- | --- | --- |
| `quiz` 答题框 | `title`、`modeName`、`wrongOnly`、`kind`、`count`、`stem`、`progress`、`summary`、`solution`、`canConfirm` | `choice`、`unknown`、`confirm`、`prev`、`next`、`home`、`mode`、`wrong`、`keys`、`restart`、`close` |
| `learn` 分组列表 | `title`、`sections`。每类有 `kind`、`normalName`、`savedName`、`filtered`、`groups` | 类别内用 `all`、`saved`、`create`。组内用 `edit`、`details`、`start`、`remove`。面板提供 `settings`、`move`、`fold`、`import` |
| `recall` 题旁控件 | `title`、`level`、`star`、`hasNote`、`skipped`、`canSkip`、`skipName` | `mark1`、`mark2`、`mark3`、`star`、`note`、`skip` |

答题框内，`data-repeat="choice"` 为每个选项生成一份元素，字段有 `letter`、`text`、`mark`、`state`、`selected`。函数视图从 `state.choices` 取值，选项下标从 0 开始。顺序可直接传 `dispatch('mode', 'mix')`，支持 `order`、`random`、`mix`。错题范围用 `wrong` 单独切换。键位用 `keys`，可传 `1234`、`QWER` 或 `ASDF`。

Learn 里，把 `data-repeat="group"` 放在 `data-repeat="section"` 内。每组有 `id`、`name`、`numerator`、`denominator`、`total`、`progress`、`enabled`。用 `data-part="fill"` 读取进度条宽度。函数视图传 `dispatch('start', {kind: section.kind, id: group.id})`。同名组按插件类型和组 ID 区分。设置、确认、冲突处理和原文编辑由插件保留。

| 用途 | 可覆盖的变量 |
| --- | --- |
| Learn | `--rr-quiz`、`--rr-recall`、`--rr-warning`、`--rr-group-bg`、`--rr-group-line` |
| 答题 | `--rr-text`、`--rr-muted`、`--rr-bg`、`--rr-line`、`--rr-solid`、`--rr-warning`、`--rr-correct`、`--rr-wrong` |
| 字号和尺寸 | `--rr-title`、`--rr-stem`、`--rr-icon`、`--rr-hit`、`--rr-pad`、`--rr-radius` |
| 题旁三次打卡 | `--rr-mark1`、`--rr-mark2`、`--rr-mark3` |

### 两个仓库的兼容性

`src/skin-registry.js`、`src/skin-renderer.js`、`src/skin-groups.js` 分别负责注册、绘制和分组操作。两份安装包各自带齐这三个文件的代码。调整公共接口时，分别执行两个仓库的测试，并检查只启用 Quiz、只启用 Recall 和两边同时启用三种情况。
