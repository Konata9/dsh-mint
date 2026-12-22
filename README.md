# @konata9/dsh-mint

Press **Opt/Alt + M** to open a small Spotlight-style panel and switch between DeepSeek Harness
**workspaces**. Type to filter, move with the arrow keys, press Enter to jump.

[中文](README.zh.md) · MIT · DSH `0.3.x`

## Features

The plugin registers one command, **Switch workspace** (`⌥M` / `Alt+M` by default), and one small
panel in DSH's floating overlay layer.

- **Filter as you type.** Workspaces are matched against their title and their path, case
  insensitively. Every whitespace-separated token has to match as a substring, so scattered letters
  never match. A title prefix beats a title substring, which beats a path substring; matched
  characters are highlighted in the row.
- **Recency first.** With an empty query the workspaces are listed by their most recently updated
  session. A workspace without sessions falls back to its creation date.
- **Enter opens the most recent session** of the selected workspace — the unarchived session with
  the newest `updatedAt`, which is what a tab switcher would land on. A workspace with no usable
  session falls back to DSH's own "open this workspace" navigation, which opens its blank session.
- **Keyboard first.** `↑` / `↓` move the selection without wrapping, `Enter` switches, `Escape`
  closes. A pointer that sweeps over the list cannot steal the selection for 200 ms after a
  keyboard step.
- **No backdrop.** The panel is one card near the top of the window; the rest of the window stays
  visible and usable. Clicking outside the card closes it.

The panel shows the workspace title, its path, a **Current** badge for the workspace whose session
is on screen, and the number of unarchived sessions.

## Shortcut

| Action           | macOS | Windows | Linux Desktop | Web                |
| ---------------- | ----- | ------- | ------------- | ------------------ |
| Switch workspace | `⌥M`  | `Alt+M` | `Alt+M`       | unbound by default |

DSH's shortcut framework rejects an Alt-only combination in every Web profile, so the command ships
unbound there and cannot be bound to `Alt+M` in a browser either. On macOS and Windows Desktop the
key is intercepted by the application before the page sees it, so `Opt+M` never types `µ` into the
composer. On Linux Desktop the key is delivered through the page, and DSH's own dispatch suppresses
the character when the command runs.

## When it does not fire

- An input method is composing, or a dead key is pending. DSH lets the key through, so the panel
  does not open and the key reaches the application.
- The terminal has focus on Linux Desktop.
- `Opt/Alt + M` is already taken by another plugin's default. The command is then registered without
  a default key and the plugin logs a warning; rebind it.
- DSH is showing a blocking update overlay.

## Install

From a local directory:

```sh
dsh plugin --profile desktop add /path/to/dsh-mint
```

You can also paste the package name, Git URL or local directory into **Plugins → Add plugin** in
Desktop.

## Rebinding

Open **Settings → General → Edit shortcuts** (or `⌘/Ctrl+/`), find **Switch workspace**, and record a
new combination.

## Limits

- DSH has no "switch to this workspace's last session" action. The plugin picks the unarchived
  session with the newest `updatedAt` from the client snapshots; a session that is not in the
  snapshot yet is treated as unavailable.
- A workspace whose sessions are all archived opens its blank session through DSH's own navigation.
- The panel does not page: the list scrolls, and a very long workspace list is scrolled with the
  keyboard.
- The plugin uses DSH client services (`ctx.workspaces`, `ctx.sessions`, `ctx.uiWorkspace`,
  `ctx.shortcuts`, `ctx.locale`, `ctx.slots`) and the `shell.overlay` slot. All of them are internal
  APIs. `engines.dsh` is pinned to `^0.3.0-rc.4`; if a DSH update changes these APIs, the plugin
  needs the same change.
- The plugin adds no permanent UI and stores nothing.

## Compatibility

Built for DeepSeek Harness `0.3.x`. The API usage was checked against the DeepSeek Harness Desktop
`0.3.0-rc.4` sources; the tests use stubs and do not drive a real desktop window.

## Development

Plain JavaScript, no build step.

```sh
node --test          # unit tests
npm run lint         # ESLint (flat config)
npm run format:check # Prettier check
npm run format       # rewrite with Prettier
npm run check        # lint + format check + tests
```

Prettier (`.prettierrc.json`) owns formatting and ESLint (`eslint.config.js`, with
`eslint-config-prettier`) owns correctness rules; `.editorconfig` keeps editors consistent.

## License

MIT © Konata9
