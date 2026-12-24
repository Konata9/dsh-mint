# @konata9/dsh-mint

Press **Opt/Alt + M** to open a small Spotlight-style panel and switch between DeepSeek Harness
**workspaces**. Type to filter, move with the arrow keys, press Enter to enter a workspace and pick
a session.

[中文](README.zh.md) · MIT · DSH `0.3.x`

本项目授权 [DSH Plugin](https://dsh-plugin.org/) 收录本仓库，并在该站展示插件信息。

This project authorizes [DSH Plugin](https://dsh-plugin.org/) to index this repository and show its plugin information on that site.

The Desktop app is the primary target: the default `Opt/Alt + M` binding only applies there.

## Features

The plugin registers one command, **Switch workspace** (`⌥M` / `Alt+M` by default), and one small
panel in DSH's floating overlay layer.

- **Filter as you type.** Workspaces are matched against their title and their path, case
  insensitively. Every whitespace-separated token has to match as a substring, so scattered letters
  never match. A title prefix beats a title substring, which beats a path substring; matched
  characters are highlighted in the row.
- **Recency first.** With an empty query the workspaces are listed by their most recently updated
  session. A workspace without sessions falls back to its creation date.
- **Nine rows per page.** Both lists show at most nine rows and put pagination at the bottom, for
  example `1 / 3 (Total 24)` (Chinese: `1 / 3 (共 24 条)`). Press `←` / `→` for the previous or
  next page. The ends do not wrap, and a page change selects its first row. Editing the query
  returns to page one; `Esc` from a session list returns to the page that held the workspace.
- **Enter or a click enters the workspace.**
  - A workspace **without sessions** is entered right away with a **new session** — DSH's own New
    Session in that workspace.
  - A workspace **with sessions** shows its **session list** instead: one row per session, newest
    first, with a **New session** button and the `⌘/Ctrl + Enter` hint in the header. `Enter` or a
    click opens the selected session; `⌘/Ctrl + Enter` (or the button) starts a new session in that
    workspace; `Esc` goes back to the workspace list with the query and the selection kept.
- **New session means DSH's New Session**: it reuses the workspace's reusable blank session (keeping
  its unsent draft) and creates a new session only when there is none.
- **DSH's own visibility rules.** A workspace lists the sessions DSH itself would show there:
  unarchived, not `subagent` or `side` conversations, and not provisional blank sessions. The
  number on the right of a workspace row is that same count. A workspace whose sessions are all
  archived, blank or side conversations counts as "without sessions".
- **Keyboard first.** `↑` / `↓` move the selection within the current page without wrapping, `←` /
  `→` switch pages, `Enter` switches, `Escape` closes (or goes back from the session list). A
  pointer that sweeps over the list cannot steal the selection for 200 ms after a keyboard step.
- **No backdrop.** The panel is one card near the top of the window; the rest of the window stays
  visible and usable. Clicking outside the card closes it.

The panel shows the workspace title, its path, a **Current** badge for the workspace whose session
is on screen, and the number of listed sessions. Session rows show the session title, a **Current**
badge for the session on screen, and a status marker in DSH's state palette: a blue spinning
loader while running, an orange dot while a confirmation or answer is pending, a green dot for an
unread completion, and a red dot when the latest turn failed. The red failure marker stays visible
after the completion has been read, until a later turn ends. A pending request outranks running,
which outranks a completion reminder.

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

This plugin is built for the Desktop app first. In a browser (`dsh web`) it installs and works, but DSH
rejects an Alt-only combination there, so the command ships unbound and `Alt+M` cannot be bound in a
browser either; bind another combination in **Settings → General → Edit shortcuts**.

From npm (Desktop app, recommended):

```sh
dsh plugin --profile desktop add @konata9/dsh-mint
```

From GitHub (no build steps and no build approval needed):

```sh
dsh plugin --profile desktop add github:Konata9/dsh-mint
```

From a local directory:

```sh
dsh plugin --profile desktop add /path/to/dsh-mint
```

From npm for a browser (`dsh web`):

```sh
dsh plugin --profile web add @konata9/dsh-mint
```

You can also paste the package name, Git URL or local directory into **Plugins → Add plugin** in
Desktop.

## Rebinding

Open **Settings → General → Edit shortcuts** (or `⌘/Ctrl+/`), find **Switch workspace**, and record a
new combination.

## Permissions and data

- No network access, no telemetry, and no external services: the plugin only reads DSH's own client
  services (`ctx.workspaces`, `ctx.sessions`, `ctx.uiWorkspace`, `ctx.shortcuts`, `ctx.locale`,
  `ctx.slots`, `ctx.uiSession.sessionStatus`) and renders one panel in the `shell.overlay` slot.
- It stores nothing: no local storage, no session storage, and no plugin configuration.
- Entering a workspace or a session, and **New session**, call DSH's own workspace and session APIs, so
  they switch the session on screen or start DSH's New Session in that workspace.
- Requires DeepSeek Harness 0.3.x (`engines.dsh: ^0.3.0-rc.4`).

## Limits

- Whether a workspace "has sessions" is decided from the client snapshots with DSH's visibility
  rules; a session that is not in the snapshot yet is not counted.
- Each page is fixed at nine rows. A page scrolls if its rows do not fit the window. The session
  list has no text filter. A workspace that loses its last listed session while the panel is open
  falls back to the workspace list.
- The panel handles `←` / `→` itself even while the search input has focus, so the keys switch
  pages instead of moving the text caret.
- `⌘/Ctrl + Enter` and `Enter` in the panel are handled by the panel itself and never reach the
  session input behind it, so they cannot send or queue anything.
- "New session" calls `ctx.uiWorkspace.startSession`, which is DSH's own New Session; whether a
  fresh session appears depends on the workspace having no reusable blank session.
- The red failure marker follows DSH's latest completed-turn record for the Session. It stays
  visible after the completion reminder is read, and is cleared by a later turn or a Host restart.
- The plugin uses DSH client services (`ctx.workspaces`, `ctx.sessions`, `ctx.uiWorkspace`,
  `ctx.shortcuts`, `ctx.locale`, `ctx.slots`, `ctx.uiSession.sessionStatus`) and the
  `shell.overlay` slot. All of them are internal APIs. `engines.dsh` is pinned to
  `^0.3.0-rc.4`; if a DSH update changes these APIs, the plugin needs the same change.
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
npm run setup        # install the Husky hooks (once, after npm install)
```

Prettier (`.prettierrc.json`) owns formatting and ESLint (`eslint.config.js`, with
`eslint-config-prettier`) owns correctness rules; `.editorconfig` keeps editors consistent.

The package ships no install script, so installing it runs none of the project's scripts and
needs no build authorization. Run `npm run setup` once after `npm install` to install the Husky
hooks; `.husky/pre-commit` runs `lint-staged`, so a commit formats and fixes only the files it
stages. GitHub Actions (`.github/workflows/ci.yml`) runs `npm run check` on Node 20 and 22 for
every push to `main` and every pull request.

## License

MIT © Konata9
