# @konata9/dsh-mint

按 **Opt/Alt + M** 打开一个精简的 Spotlight 风格面板，在 DeepSeek Harness 的 **Workspace** 之间切换。
输入即可过滤，方向键移动，回车跳转。

[English](README.md) · MIT · DSH `0.3.x`

## 功能

插件只注册一个命令 **切换 Workspace**（默认 `⌥M` / `Alt+M`），以及浮层里的一个小面板。

- **输入即过滤。** 按 Workspace 的标题与路径匹配（不区分大小写），以空白分隔的每个 token 都必须作为子串命中，
  分散的字母不会匹配。标题前缀 > 标题子串 > 路径子串，命中的字符会在行内高亮。
- **最近优先。** 查询为空时按各 Workspace 最近更新的会话排序；没有会话的 Workspace 退回到它的创建时间。
- **回车打开最近会话**：所选 Workspace 中未归档、`updatedAt` 最新的会话——也就是“标签页切换”会落到的那一个。
  没有可用会话时退回 DSH 自身的“打开该 Workspace”导航（会打开它的空白会话）。
- **键盘优先。** `↑` / `↓` 移动选中项（不循环），回车切换，Esc 关闭。键盘移动后 200ms 内，鼠标划过列表不会抢走选中项。
- **没有遮罩层。** 面板只是窗口上方的一张卡片，窗口其余部分保持可见可用；点击卡片外部即可关闭。

面板会显示 Workspace 标题、路径、当前会话所属 Workspace 的 **当前** 徽标，以及未归档会话数量。

## 快捷键

| 操作           | macOS | Windows | Linux Desktop | Web        |
| -------------- | ----- | ------- | ------------- | ---------- |
| 切换 Workspace | `⌥M`  | `Alt+M` | `Alt+M`       | 默认不绑定 |

DSH 的快捷键框架在所有 Web 端都不接受仅 Alt 的组合，因此命令在 Web 端存在但默认不绑定，在浏览器里也无法绑定到
`Alt+M`。在 macOS 与 Windows 桌面端，该按键由应用在页面之前拦截，因此 `Opt+M` 不会往输入框里写入 `µ`。
Linux 桌面端经由页面派发，命令触发时由 DSH 自身的派发逻辑抑制字符。

## 不会触发的情况

- 输入法正在组字，或有死键待定：DSH 会放行该按键，面板不打开，按键交给应用本身。
- Linux 桌面端焦点在终端里。
- `Opt/Alt + M` 已被其它插件的默认键占用：命令会注册为“无默认键”并打印告警，需要手动改键。
- DSH 正在显示强制更新浮层。

## 安装

从本地目录安装：

```sh
dsh plugin --profile desktop add /path/to/dsh-mint
```

也可以在桌面端的 **Plugins → Add plugin** 里粘贴包名、Git 地址或本地目录。

## 改键

打开 **设置 → 通用 → 编辑快捷键**（或 `⌘/Ctrl+/`），找到 **切换 Workspace**，录制新的组合键。

## 限制

- DSH 没有“切换到某 Workspace 上次会话”的动作。插件从客户端快照里挑未归档且 `updatedAt` 最新的会话；
  尚未出现在快照中的会话视为不可用。
- 会话全部归档的 Workspace 会通过 DSH 自身导航打开它的空白会话。
- 面板不分页：列表滚动，很长的 Workspace 列表用键盘滚动。
- 插件使用 DSH 客户端服务（`ctx.workspaces`、`ctx.sessions`、`ctx.uiWorkspace`、`ctx.shortcuts`、`ctx.locale`、
  `ctx.slots`）与 `shell.overlay` 槽位，这些都是内部 API。`engines.dsh` 固定为 `^0.3.0-rc.4`；
  DSH 更新若改动这些 API，插件需要同步调整。
- 插件不添加常驻 UI，也不保存任何数据。

## 兼容性

面向 DeepSeek Harness `0.3.x`。API 用法对照 DeepSeek Harness Desktop `0.3.0-rc.4` 源码核对；
测试使用桩实现，不驱动真实桌面窗口。

## 开发

纯 JavaScript，无构建步骤。

```sh
node --test          # 单元测试
npm run lint         # ESLint（flat config）
npm run format:check # Prettier 检查
npm run format       # 用 Prettier 重写
npm run check        # lint + 格式检查 + 测试
```

Prettier（`.prettierrc.json`）负责格式，ESLint（`eslint.config.js`，含 `eslint-config-prettier`）负责正确性规则，
`.editorconfig` 保持编辑器一致。

## 许可

MIT © Konata9
