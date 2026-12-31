# @konata9/dsh-mint

[![npm version](https://img.shields.io/npm/v/@konata9/dsh-mint)](https://www.npmjs.com/package/@konata9/dsh-mint)
[![npm downloads](https://img.shields.io/npm/dm/@konata9/dsh-mint)](https://www.npmjs.com/package/@konata9/dsh-mint)
[![license](https://img.shields.io/npm/l/@konata9/dsh-mint)](./LICENSE)

按 **Opt/Alt + M** 打开一个精简的 Spotlight 风格面板，在 DeepSeek Harness 的 **Workspace** 之间切换。输入即可过滤，方向键移动，回车进入 Workspace 并挑选会话。

[English](README.md) · [npm](https://www.npmjs.com/package/@konata9/dsh-mint) · [GitHub](https://github.com/Konata9/dsh-mint) · MIT · DSH `0.4.x`

本项目授权 [DSH Plugin](https://dsh-plugin.org/) 收录本仓库，并在该站展示插件信息。

本插件优先适配 Desktop 应用，`Opt/Alt + M` 默认键位只在 Desktop 生效。

## 演示

![打开 Workspace 切换面板、筛选 Workspace、进入 Session 列表、筛选会话并新建 Session 的 GIF 演示](docs/screenshots/demo.gif)

录屏先用 **Opt/Alt + M** 打开面板，输入 `tech` 过滤 Workspace；清空查询后选中 `my-github`，按 `Enter` 进入它的 Session 列表。随后输入 `dsh` 过滤会话，再按 **⌘/Ctrl + Enter** 在该 Workspace 新建 Session。

## 截图

![切换 Workspace 面板的 Workspace 列表](docs/screenshots/workspace-list-light.png)

_Workspace 列表：每行显示标题、路径与列出的会话数量，当前会话所在的 Workspace 带 **当前** 徽标。_

![按查询词 tech 过滤后的 Workspace 列表](docs/screenshots/workspace-filter-light.png)

_输入即过滤；命中的字符会高亮，底部显示页码与命中数量。_

![所选 Workspace 的 Session 列表](docs/screenshots/session-list-light.png)

_Session 列表：输入即可按标题过滤会话，`Enter` 打开所选会话，`⌘/Ctrl + Enter` 或 **新建 Session** 新建会话，方向键翻页。_

## 功能

插件只注册一个命令 **切换 Workspace**（默认 `⌥M` / `Alt+M`），以及浮层里的一个小面板。

- **输入即过滤。** Workspace 与 Session 列表都有搜索输入框。Workspace 按标题与路径匹配，Session 按标题匹配（均不区分大小写）；以空白分隔的每个 token 都必须作为子串命中，分散的字母不会匹配。Workspace 每个 token 计分：标题前缀 100 分、标题子串 80 分、路径子串 60 分；Session 沿用标题前缀 / 子串计分。多个 token 的分数相加，分数相同则最近更新的排在前面。命中的字符会在行内高亮。
- **最近优先。** 查询为空时按各 Workspace 最近更新的会话排序；没有会话的 Workspace 退回到它的创建时间。
- **每页 9 条。** Workspace 与 Session 列表每页最多显示 9 行，底部显示分页信息，例如 `1 / 3 (共 24 条)`（English: `1 / 3 (Total 24)`）。按 `←` / `→` 切到上一页 / 下一页；到头不循环，翻页后选中新页第一条。修改任一列表的查询词会回到第 1 页；从 Session 列表按 `Esc` 返回时仍停留在原 Workspace 所在的那一页。
- **回车或点击进入该 Workspace。**
  - **没有 Session** 的 Workspace：直接进入并打开一个**新 Session**——即 DSH 自己的“新会话”。
  - **有 Session** 的 Workspace：切换为 **Session 列表**，每个会话一行、最近的在前；顶部带 **Session 搜索输入框**、**「新建 Session」按钮** 和 `⌘/Ctrl + Enter` 提示。输入即按 Session 标题过滤；`Enter` 或点击打开所选会话；`⌘/Ctrl + Enter`（或点按钮）在该 Workspace 新建会话；`Esc` 返回 Workspace 列表，Workspace 的查询词与选中项保留，Session 搜索在下次进入 Workspace 时从空开始。
- **“新建 Session”即 DSH 的“新会话”**：优先复用该 Workspace 可复用的空白会话（保留未发送草稿），没有时才新建。
- **按 DSH 的可见性规则**：Workspace 下列出的是 DSH 自己会显示在那里的会话——未归档、不是 `subagent` 或 `side` 会话、也不是临时的空白会话；Workspace 行右侧的数字就是同一口径的数量。会话全部归档、只有空白或 side 会话的 Workspace 视为“没有 Session”。
- **键盘优先。** `↑` / `↓` 在当前页内移动选中项（不循环），`←` / `→` 翻页，回车或点击激活选中项。`Esc` 在 Workspace 列表关闭面板、在 Session 列表返回上一级；面板打开时再按一次 `Opt/Alt + M` 也会关闭。键盘移动后 200ms 内，鼠标划过列表不会抢走选中项。
- **每次打开都是新列表。** 打开面板时回到 Workspace 列表，查询词为空、选中第一行；查询词、页码与选中项不会保留到下一次打开。
- **没有遮罩层。** 面板只是窗口上方的一张卡片，窗口其余部分保持可见可用；点击卡片外部即可关闭。

**当前** 徽标标记当前会话所属的 Workspace，在 Session 列表里标记当前会话。会话行显示沿用 DSH 状态配色的状态标记：运行中为蓝色旋转 loading 圆环，等待用户确认或回答为橙色圆点，有未读完成提醒时为绿色圆点，最新一轮失败时为红色圆点。状态优先级从高到低为：等待用户确认或回答、运行中、最新一轮失败、未读完成提醒；失败标记在完成提醒已读后仍然保留，直到之后有新的一轮结束。

## 快捷键

| 操作           | macOS | Windows | Linux Desktop | Web        |
| -------------- | ----- | ------- | ------------- | ---------- |
| 切换 Workspace | `⌥M`  | `Alt+M` | `Alt+M`       | 默认不绑定 |

DSH 的快捷键框架在所有 Web 端都不接受仅 Alt 的组合，因此命令在 Web 端存在但默认不绑定，在浏览器里也无法绑定到 `Alt+M`。在 macOS 与 Windows 桌面端，该按键由应用在页面之前拦截，因此 `Opt+M` 不会往输入框里写入 `µ`。Linux 桌面端经由页面派发，命令触发时由 DSH 自身的派发逻辑抑制字符。

### 不会触发的情况

- 输入法正在组字，或有死键待定：DSH 会放行该按键，面板不打开，按键交给应用本身。
- Linux 桌面端焦点在终端里。
- `Opt/Alt + M` 已被其它插件的默认键占用：命令会注册为“无默认键”并打印告警，需要手动改键。
- DSH 正在显示强制更新浮层。

## 安装

本插件优先适配 Desktop 应用。浏览器（`dsh web`）下可以正常安装使用，但 DSH 在 Web 端不接受仅 Alt 的组合，所以命令默认无绑定，在浏览器里也无法绑定到 `Alt+M`，需要在 **设置 → 通用 → 编辑快捷键** 中换一个组合键。

从 npm 安装（Desktop 应用，推荐）：

```sh
dsh plugin --profile desktop add @konata9/dsh-mint
```

从 GitHub 安装（无构建步骤，无需构建授权）：

```sh
dsh plugin --profile desktop add github:Konata9/dsh-mint
```

从本地目录安装：

```sh
dsh plugin --profile desktop add /path/to/dsh-mint
```

从 npm 安装到浏览器（`dsh web`）：

```sh
dsh plugin --profile web add @konata9/dsh-mint
```

也可以在桌面端的 **Plugins → Add plugin** 里粘贴包名、Git 地址或本地目录。版本信息见 [npm 包页面](https://www.npmjs.com/package/@konata9/dsh-mint)。

## 修改快捷键

打开 **设置 → 通用 → 编辑快捷键**（或 `⌘/Ctrl+/`），找到 **切换 Workspace**，录制新的组合键。

## 权限与数据

- 不联网、无遥测、不依赖外部服务：插件只读取 DSH 自身的客户端服务（`ctx.workspaces`、`ctx.sessions`、`ctx.uiWorkspace`、`ctx.shortcuts`、`ctx.locale`、`ctx.slots`、`ctx.uiSession.sessionStatus`），并在 `shell.overlay` 槽位里渲染一个面板。
- 不保存任何数据：不使用 localStorage、sessionStorage，也没有插件配置项。
- 进入 Workspace 或会话、以及「新建 Session」都调用 DSH 自身的 Workspace 与会话接口，因此会切换当前会话，或在该 Workspace 启动 DSH 自己的“新会话”。
- 需要 DeepSeek Harness 0.4.x（`engines.dsh: ^0.4.0-rc.1`）。

## 已知限制

- “该 Workspace 有没有 Session”由客户端快照按 DSH 的可见性规则判定；尚未出现在快照中的会话不计入。
- 每页固定 9 条；页面内的行放不下时列表可滚动。Session 搜索只匹配 Session 标题，不匹配正文。面板打开期间某 Workspace 失去最后一个列出的会话时，会退回 Workspace 列表。
- 即使搜索输入框有焦点，`←` / `→` 也由面板处理为翻页，不会移动输入光标。
- 面板内的 `⌘/Ctrl + Enter` 与 `Enter` 由面板自己处理，不会传到后面的会话输入框，因此不会发送或排队任何内容。
- “新建 Session”调用 `ctx.uiWorkspace.startSession`，即 DSH 自己的“新会话”；是否出现全新会话取决于该 Workspace 有没有可复用的空白会话。
- 红色失败标记跟随 DSH 该 Session 最新一轮完成记录：完成提醒已读后仍保留，之后有新的一轮结束或 Host 重启后清除。
- 插件使用 DSH 客户端服务（`ctx.workspaces`、`ctx.sessions`、`ctx.uiWorkspace`、`ctx.shortcuts`、`ctx.locale`、`ctx.slots`，以及注入键为 `uiSession:sessionStatus` 的 `ctx.uiSession.sessionStatus`）与 `shell.overlay` 槽位，这些都是内部 API。`engines.dsh` 固定为 `^0.4.0-rc.1`；DSH 更新若改动这些 API，插件需要同步调整。
- 插件不添加常驻 UI，也不保存任何数据。

## 兼容性

面向 DeepSeek Harness `0.4.x`。API 用法对照 DeepSeek Harness Desktop `0.4.0-rc.1` 源码核对；测试使用桩实现，不驱动真实桌面窗口。截图取自 Desktop 应用。

## 开发

纯 JavaScript，无构建步骤。

```sh
node --test          # 单元测试
npm run lint         # ESLint（flat config）
npm run format:check # Prettier 检查
npm run format       # 用 Prettier 重写
npm run check        # lint + 格式检查 + 测试
npm run setup        # 安装 Husky 钩子（npm install 后执行一次）
```

Prettier（`.prettierrc.json`）负责格式，ESLint（`eslint.config.js`，含 `eslint-config-prettier`）负责正确性规则，`.editorconfig` 保持编辑器一致。

包内不含安装脚本，安装时不会执行项目脚本，也不需要构建授权。`npm install` 后执行一次 `npm run setup` 安装 Husky 钩子；`.husky/pre-commit` 通过 `lint-staged` 只对本次暂存的文件执行格式化与自动修复。GitHub Actions（`.github/workflows/ci.yml`）在推送到 `main` 和每个 Pull Request 上，用 Node 20 与 22 运行 `npm run check`。

## 许可

MIT © Konata9
