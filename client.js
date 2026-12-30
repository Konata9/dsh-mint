/**
 * Client half of @konata9/dsh-mint.
 *
 * Opt/Alt + M opens a small Spotlight-style panel. The first level filters
 * Workspaces and the second filters the selected Workspace's Sessions; entering
 * a Workspace that has sessions shows its session list, entering one without
 * sessions starts a new session in it right away. No Harness
 * Client package is imported as a module: React comes from the browser module
 * table and everything else goes through cordis services (`ctx.workspaces`,
 * `ctx.sessions`, `ctx.uiWorkspace`, `ctx.shortcuts`, `ctx.slots`,
 * `ctx.locale`).
 */
window.__ModuleLoader__.load({
  id: '@konata9/dsh-mint',
  factory(require) {
    const React = require('react')

    const namespace = 'konata9Mint'
    const commandId = 'konata9.mint.toggle'
    const overlayId = 'konata9-mint.palette'
    const paletteMarker = 'data-mint-palette'
    const BINDING = { code: 'KeyM', modifiers: ['alt'] }
    const NEW_SESSION_BINDING = { code: 'Enter', modifiers: ['primary'] }
    const MOUSE_ENTER_SUPPRESS_MS = 200
    const PAGE_SIZE = 9
    const SPINNER_EDGE = 14
    const SPINNER_STROKE = 2
    const MONO_FONT = 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace'
    const SESSION_TONE_COLORS = {
      running: 'var(--dsw-alias-state-business-primary, #2563eb)',
      attention: 'var(--dsw-alias-state-warn-primary)',
      completed: 'var(--dsw-alias-state-success-primary)',
      failed: 'var(--dsw-alias-state-error-primary)',
    }
    const PALETTE_CSS = `
      [data-mint-palette] {
        --mint-surface: var(--dsw-alias-bg-layer-2);
        --mint-surface-raised: var(--dsw-alias-bg-layer-3);
        --mint-ink: var(--dsw-alias-label-primary);
        --mint-muted: var(--dsw-alias-label-secondary);
        --mint-line: var(--dsw-alias-border-l1);
        --mint-line-strong: var(--dsw-alias-border-l2);
        --mint-signal: var(--dsw-alias-brand-primary-new-colorprimary-new-color, #4176e6);
        --mint-signal-active: var(--dsw-alias-state-business-primary, #2563eb);
        --mint-signal-text: #1d4ed8;
        --mint-signal-text: color-mix(in srgb, var(--mint-signal) 70%, var(--mint-ink) 30%);
        --mint-signal-wash: var(--dsw-alias-interactive-bg-hover);
        --mint-signal-wash: color-mix(in srgb, var(--mint-signal) 12%, transparent);
        --mint-signal-strong: var(--dsw-alias-interactive-bg-hover-accent);
        --mint-signal-strong: color-mix(in srgb, var(--mint-signal) 24%, transparent);
        --mint-ease-out: cubic-bezier(0.22, 1, 0.36, 1);
        --mint-fast: 120ms;
        --mint-base: 160ms;
        --mint-slow: 200ms;
        color: var(--mint-ink);
        font-family: var(--dsw-font-family);
        background: var(--mint-surface);
        background: linear-gradient(
          180deg,
          color-mix(in srgb, var(--mint-signal) 4%, var(--mint-surface)) 0%,
          var(--mint-surface) 38%
        );
        border: 1px solid var(--mint-line-strong);
        animation: mint-palette-in var(--mint-slow) var(--mint-ease-out) both;
      }
      [data-mint-palette]::before {
        content: '';
        position: absolute;
        top: 0;
        left: 16px;
        right: 16px;
        height: 1px;
        pointer-events: none;
        background: linear-gradient(90deg, transparent, var(--mint-signal), var(--mint-signal-active), transparent);
        opacity: 0.55;
        transition: opacity var(--mint-fast) ease;
      }
      [data-mint-palette]:focus-within::before { opacity: 0.95; }
      [data-mint-palette]:focus-visible {
        outline: 2px solid var(--mint-signal);
        outline-offset: -2px;
      }
      [data-mint-palette] [data-mint-search-row] { position: relative; }
      [data-mint-palette] [data-mint-focus-rail] {
        position: absolute;
        left: 12px;
        right: 12px;
        bottom: 0;
        height: 2px;
        border-radius: 2px;
        pointer-events: none;
        background: linear-gradient(90deg, transparent, var(--mint-signal), var(--mint-signal-active), transparent);
        opacity: 0.45;
        transform: scaleX(0.55);
        transform-origin: center;
        transition: transform var(--mint-fast) var(--mint-ease-out), opacity var(--mint-fast) ease;
      }
      [data-mint-palette] [data-mint-search-row]:focus-within [data-mint-focus-rail] {
        opacity: 1;
        transform: scaleX(1);
      }
      [data-mint-palette] input {
        outline: none;
        color: var(--mint-ink);
        caret-color: var(--mint-signal-active);
      }
      [data-mint-palette] input::placeholder {
        color: var(--mint-muted);
      }
      [data-mint-palette] [data-mint-search-icon] {
        color: var(--mint-muted);
        transition: color var(--mint-fast) ease;
      }
      [data-mint-palette] [data-mint-search-row]:focus-within [data-mint-search-icon] {
        color: var(--mint-signal-active);
      }
      [data-mint-palette] [data-mint-key-hint] {
        flex: 0 0 auto;
        padding: 2px 6px;
        border: 1px solid var(--mint-line-strong);
        border-radius: 6px;
        background: var(--mint-surface-raised);
        color: var(--mint-muted);
        font-family: ${MONO_FONT};
        font-size: 11px;
        line-height: 16px;
      }
      [data-mint-palette] [data-mint-view-body] {
        display: flex;
        flex-direction: column;
        flex: 1 1 auto;
        min-height: 0;
      }
      [data-mint-palette] [data-mint-list] {
        overscroll-behavior: contain;
        scrollbar-width: thin;
        scrollbar-color: var(--mint-line-strong) transparent;
      }
      [data-mint-palette] [data-mint-list]::-webkit-scrollbar { width: 6px; }
      [data-mint-palette] [data-mint-list]::-webkit-scrollbar-thumb {
        border-radius: 999px;
        background: var(--mint-line-strong);
      }
      [data-mint-palette] [data-mint-row] {
        touch-action: manipulation;
        -webkit-tap-highlight-color: transparent;
      }
      [data-mint-palette] [data-mint-row-highlight] {
        position: absolute;
        inset: 0;
        pointer-events: none;
        background: var(--mint-signal-wash);
        opacity: 0;
        transition: opacity var(--mint-fast) ease;
      }
      [data-mint-palette] [data-mint-row][aria-selected='true'] [data-mint-row-highlight] { opacity: 1; }
      [data-mint-palette] [data-mint-row]:not([aria-selected='true']):hover [data-mint-row-highlight] { opacity: 0.55; }
      [data-mint-palette] [data-mint-row-beam] {
        position: absolute;
        left: 0;
        top: 6px;
        bottom: 6px;
        width: 2px;
        border-radius: 2px;
        pointer-events: none;
        background: linear-gradient(180deg, var(--mint-signal), var(--mint-signal-active));
        opacity: 0;
        transform: scaleY(0.4);
        transform-origin: center;
        transition: opacity var(--mint-fast) ease, transform var(--mint-fast) var(--mint-ease-out);
      }
      [data-mint-palette] [data-mint-row][aria-selected='true'] [data-mint-row-beam] {
        opacity: 1;
        transform: scaleY(1);
      }
      [data-mint-palette] [data-mint-new-session] {
        flex: 0 0 auto;
        display: inline-flex;
        align-items: center;
        gap: 4px;
        padding: 4px 10px;
        border: 1px solid var(--dsw-alias-button-ghost-active-border);
        border-radius: var(--dsw-radius-xs);
        background: var(--dsw-alias-button-ghost-active-fill);
        color: var(--mint-ink);
        font-family: inherit;
        font-size: var(--dsw-font-xs-13-font-size, 12px);
        line-height: 16px;
        cursor: pointer;
        transition: transform var(--mint-fast) var(--mint-ease-out), background-color var(--mint-fast) ease,
          border-color var(--mint-fast) ease;
      }
      [data-mint-palette] [data-mint-new-session]:hover {
        transform: translateY(-1px);
        background: var(--dsw-alias-button-ghost-active-hover);
        border-color: var(--mint-signal);
      }
      [data-mint-palette] [data-mint-new-session]:active { transform: scale(0.97); }
      [data-mint-palette] [data-mint-new-session]:focus-visible {
        outline: 2px solid var(--mint-signal);
        outline-offset: 2px;
      }
      [data-mint-palette] [data-mint-level-pips] {
        display: inline-flex;
        align-items: center;
        gap: 4px;
        flex: 0 0 auto;
        margin-right: 2px;
      }
      [data-mint-palette] [data-mint-level-dot] {
        display: inline-block;
        width: 4px;
        height: 4px;
        border-radius: 50%;
        background: var(--mint-line-strong);
      }
      [data-mint-palette] [data-mint-level-dot][data-mint-level-active='true'] {
        background: var(--mint-signal-active);
      }
      [data-mint-palette] [data-mint-page-rail] {
        display: inline-block;
        position: relative;
        width: 56px;
        height: 2px;
        flex: 0 0 auto;
        border-radius: 2px;
        overflow: hidden;
        vertical-align: middle;
        background: var(--mint-line);
      }
      [data-mint-palette] [data-mint-page-thumb] {
        position: absolute;
        top: 0;
        left: 0;
        height: 2px;
        border-radius: 2px;
        background: var(--mint-signal-active);
        transition: transform var(--mint-fast) var(--mint-ease-out);
      }
      [data-mint-palette] [data-mint-loading-bars] {
        display: inline-flex;
        align-items: center;
        gap: 3px;
        height: 14px;
        margin-right: 8px;
        vertical-align: middle;
      }
      [data-mint-palette] [data-mint-loading-bar] {
        display: inline-block;
        width: 2px;
        height: 12px;
        border-radius: 2px;
        background: var(--mint-signal-active);
        transform-origin: center;
        animation: mint-loading-bar 900ms ease-in-out infinite;
      }
      [data-mint-palette] [data-mint-view-body][data-mint-direction='forward'] {
        animation: mint-view-forward var(--mint-base) var(--mint-ease-out) both;
      }
      [data-mint-palette] [data-mint-view-body][data-mint-direction='back'] {
        animation: mint-view-back var(--mint-base) var(--mint-ease-out) both;
      }
      [data-mint-palette] [data-mint-session-spinner-halo] {
        position: absolute;
        inset: -3px;
        border-radius: 50%;
        pointer-events: none;
        background: currentColor;
        opacity: 0.12;
        transform: scale(0.85);
        animation: mint-session-spinner-halo 1.8s ease-in-out infinite;
      }
      [data-mint-palette] [data-mint-session-spinner-ring],
      [data-mint-palette] [data-mint-session-spinner-arc] {
        position: absolute;
        inset: 0;
        box-sizing: border-box;
        border-radius: 50%;
      }
      [data-mint-palette] [data-mint-session-spinner-ring] {
        border: ${SPINNER_STROKE}px solid currentColor;
        opacity: 0.16;
      }
      [data-mint-palette] [data-mint-session-spinner-arc] {
        border: ${SPINNER_STROKE}px solid transparent;
        border-top-color: currentColor;
        border-right-color: currentColor;
        animation: mint-session-spinner-spin 0.8s linear infinite;
        will-change: transform;
      }
      @keyframes mint-session-spinner-spin {
        to { transform: rotate(360deg); }
      }
      @keyframes mint-session-spinner-halo {
        0%, 100% { opacity: 0.10; transform: scale(0.85); }
        50% { opacity: 0.22; transform: scale(1.12); }
      }
      @keyframes mint-palette-in {
        from { opacity: 0; transform: translateX(-50%) translateY(-6px) scale(0.985); }
        to { opacity: 1; transform: translateX(-50%) translateY(0) scale(1); }
      }
      @keyframes mint-view-forward {
        from { opacity: 0; transform: translateX(8px); }
        to { opacity: 1; transform: translateX(0); }
      }
      @keyframes mint-view-back {
        from { opacity: 0; transform: translateX(-8px); }
        to { opacity: 1; transform: translateX(0); }
      }
      @keyframes mint-loading-bar {
        0%, 100% { opacity: 0.55; transform: scaleY(0.35); }
        50% { opacity: 1; transform: scaleY(1); }
      }
      @media (prefers-reduced-motion: reduce) {
        [data-mint-palette],
        [data-mint-palette]::before,
        [data-mint-palette] [data-mint-view-body],
        [data-mint-palette] [data-mint-row-highlight],
        [data-mint-palette] [data-mint-row-beam],
        [data-mint-palette] [data-mint-focus-rail],
        [data-mint-palette] [data-mint-search-icon],
        [data-mint-palette] [data-mint-new-session],
        [data-mint-palette] [data-mint-session-spinner-arc],
        [data-mint-palette] [data-mint-session-spinner-halo],
        [data-mint-palette] [data-mint-loading-bar],
        [data-mint-palette] [data-mint-page-thumb] {
          animation: none !important;
          transition: none !important;
        }
        [data-mint-palette] [data-mint-row-beam] { transform: none !important; }
        [data-mint-palette] [data-mint-new-session]:hover,
        [data-mint-palette] [data-mint-new-session]:active { transform: none !important; }
        [data-mint-palette] [data-mint-session-spinner-halo] {
          opacity: 0.12;
          transform: none;
        }
        [data-mint-palette] [data-mint-session-spinner-arc] { will-change: auto; }
        [data-mint-palette] [data-mint-loading-bar] {
          opacity: 0.8;
          transform: none;
        }
      }
      @media (forced-colors: active) {
        [data-mint-palette] [data-mint-row][aria-selected='true'] {
          outline: 2px solid Highlight;
          outline-offset: -2px;
        }
        [data-mint-palette] [data-mint-row-beam] { background: Highlight; }
        [data-mint-palette] [data-mint-row-highlight] { background: transparent; }
        [data-mint-palette] [data-mint-focus-rail] { background: Highlight; }
        [data-mint-palette] [data-mint-page-thumb] { background: Highlight; }
        [data-mint-palette] [data-mint-loading-bar] { background: Highlight; }
        [data-mint-palette] [data-mint-search-icon],
        [data-mint-palette] input { color: CanvasText; }
        [data-mint-palette] [data-mint-session-spinner-ring] {
          border-color: CanvasText;
        }
        [data-mint-palette] [data-mint-session-spinner-arc] {
          forced-color-adjust: none;
          border-color: transparent;
          border-top-color: CanvasText;
          border-right-color: CanvasText;
        }
        [data-mint-palette] [data-mint-session-spinner-halo] { display: none; }
      }
    `

    const dictionaries = {
      en: {
        command: 'Switch workspace',
        ariaLabel: 'Switch workspace',
        placeholder: 'Switch workspace…',
        sessionAriaLabel: 'Search sessions',
        sessionPlaceholder: 'Search sessions…',
        current: 'Current',
        loading: 'Loading workspaces…',
        failed: 'Workspaces could not be loaded',
        empty: 'No workspaces yet',
        noMatch: 'No matching workspace',
        emptySessions: 'No sessions in this workspace',
        noMatchSessions: 'No matching sessions',
        newSession: 'New session',
        newSessionHint: '{keys} + Enter  New session',
        backHint: 'Esc  Back',
        running: 'Running',
        attention: 'Needs your confirmation',
        completed: 'Completed',
        statusFailed: 'Failed',
        pagination: '{current} / {total} (Total {totalItems})',
      },
      zh: {
        command: '切换 Workspace',
        ariaLabel: '切换 Workspace',
        placeholder: '切换 Workspace…',
        sessionAriaLabel: '搜索 Session',
        sessionPlaceholder: '搜索 Session…',
        current: '当前',
        loading: '正在加载 Workspace…',
        failed: '无法加载 Workspace',
        empty: '还没有 Workspace',
        noMatch: '没有匹配的 Workspace',
        emptySessions: '该 Workspace 还没有 Session',
        noMatchSessions: '没有匹配的 Session',
        newSession: '新建 Session',
        newSessionHint: '{keys} + Enter 新建 Session',
        backHint: 'Esc 返回',
        running: '运行中',
        attention: '需要你确认',
        completed: '已完成',
        statusFailed: '失败',
        pagination: '{current} / {total} (共 {totalItems} 条)',
      },
    }

    /**
     * Desktop defaults for one physical binding. Web is deliberately left
     * unbound: DSH rejects an Alt-only default in every Web profile.
     */
    function desktopDefaults(binding) {
      return {
        'desktop:macos': binding,
        'desktop:windows': binding,
        'desktop:linux': binding,
      }
    }

    /** Split a query into lowercase tokens; every token has to match. */
    function tokenize(query) {
      return String(query === undefined || query === null ? '' : query)
        .trim()
        .toLowerCase()
        .split(/\s+/u)
        .filter(token => token.length > 0)
    }

    /** Character indices of one case-insensitive substring hit, or undefined. */
    function substringHit(text, token) {
      const at = text.toLowerCase().indexOf(token)
      if (at === -1) return undefined
      const indices = []
      for (let index = at; index < at + token.length; index += 1) indices.push(index)
      return indices
    }

    /**
     * Best hit of one token across title and path.
     * @returns the matched field, its score and character indices, or null.
     */
    function bestHit(title, path, token) {
      const titleSubstring = substringHit(title, token)
      if (titleSubstring !== undefined) {
        return { field: 'title', score: titleSubstring[0] === 0 ? 100 : 80, indices: titleSubstring }
      }
      const pathSubstring = substringHit(path, token)
      if (pathSubstring !== undefined) return { field: 'path', score: 60, indices: pathSubstring }
      return null
    }

    /**
     * Order rows for one query: an empty query keeps recency; otherwise every
     * token has to hit as a substring, ranked by summed score and then by
     * recency. Matching is substring-only, so scattered letters never match.
     * @returns entries carrying the row and the matched character indices.
     */
    function rankRows(rows, query) {
      const tokens = tokenize(query)
      const entries = []
      for (const row of rows) {
        if (tokens.length === 0) {
          entries.push({ row, score: 0, title: [], path: [] })
          continue
        }
        let score = 0
        let matched = true
        const title = new Set()
        const path = new Set()
        for (const token of tokens) {
          const hit = bestHit(row.title, row.path, token)
          if (hit === null) {
            matched = false
            break
          }
          score += hit.score
          for (const index of hit.indices) (hit.field === 'title' ? title : path).add(index)
        }
        if (!matched) continue
        entries.push({
          row,
          score,
          title: [...title].sort((left, right) => left - right),
          path: [...path].sort((left, right) => left - right),
        })
      }
      // Array.prototype.sort is stable, so equal rows keep the Workspace registry order.
      entries.sort((left, right) => right.score - left.score || right.row.latestUpdatedAt - left.row.latestUpdatedAt)
      return entries
    }

    /** The session the main conversation shows, or undefined without a selected workspace. */
    function mainSessionIdOf(sessionSnapshot) {
      const byId = (sessionSnapshot && sessionSnapshot.byId) || {}
      for (const row of Object.values(byId)) {
        if (((row.retainedBy || {}).mainView ?? 0) > 0) return row.id
      }
      return undefined
    }

    /**
     * The sessions one Workspace lists, with DSH's own visibility rules:
     * archived sessions, subagent and side conversations and provisional blank
     * sessions are not rows of a Workspace. Newest first; equal times keep the
     * Workspace's saved member order.
     */
    function visibleSessionsOf(item, byId, archived) {
      const sessions = []
      for (const sessionId of item.sessionIds || []) {
        const session = byId[sessionId]
        if (session === undefined || archived.has(sessionId)) continue
        if (session.origin === 'subagent' || session.origin === 'side') continue
        if (session.blank === true) continue
        sessions.push(session)
      }
      sessions.sort((left, right) => right.updatedAt - left.updatedAt)
      return sessions
    }

    /**
     * The Session's primary status tone, using DSH's precedence: a pending
     * interaction outranks live activity, which outranks a completion reminder.
     * A failed latest turn stays red even after its reading reminder is acknowledged.
     */
    function sessionTone(status, fallbackRunning, lastTurnFailed) {
      if (status !== undefined && status.pendingInteraction !== undefined) return 'attention'
      if ((status?.running ?? fallbackRunning) === true) return 'running'
      if (lastTurnFailed === true || status?.completionFailed === true) return 'failed'
      if (status?.completionUnread === true) return 'completed'
      return undefined
    }

    /** Project the Workspace and Session snapshots into the panel's first-level rows. */
    function deriveRows(workspaceSnapshot, sessionSnapshot) {
      const items = (workspaceSnapshot && workspaceSnapshot.items) || []
      const archived = new Set((workspaceSnapshot && workspaceSnapshot.archivedSessionIds) || [])
      const byId = (sessionSnapshot && sessionSnapshot.byId) || {}
      const mainSessionId = mainSessionIdOf(sessionSnapshot)
      return items.map(item => {
        const visible = visibleSessionsOf(item, byId, archived)
        const latest = visible[0]
        return {
          workspaceId: item.workspaceId,
          title: item.title,
          path: item.path,
          sessionCount: visible.length,
          latestUpdatedAt: latest === undefined ? Date.parse(item.createdAt) || 0 : latest.updatedAt,
          isCurrent: mainSessionId !== undefined && (item.sessionIds || []).includes(mainSessionId),
        }
      })
    }

    /** Panel state of one Workspace list snapshot. */
    function readStatus(workspaceSnapshot) {
      if (!workspaceSnapshot) return 'loading'
      if (workspaceSnapshot.state === 'error') return 'error'
      if (workspaceSnapshot.phase !== 'ready' || workspaceSnapshot.state === 'loading') return 'loading'
      return 'ready'
    }

    /** Run one callback after the browser has painted, or on the next macrotask; returns its canceller. */
    function afterPaint(callback) {
      if (typeof requestAnimationFrame === 'function') {
        const handle = requestAnimationFrame(() => callback())
        return () => cancelAnimationFrame(handle)
      }
      const handle = setTimeout(callback, 0)
      return () => clearTimeout(handle)
    }

    /** How many pages one item count fills. */
    function pageCountOf(count) {
      return Math.ceil(count / PAGE_SIZE)
    }

    /** How many rows one page of an item count actually shows. */
    function pageLength(count, page) {
      return Math.max(0, Math.min(PAGE_SIZE, count - (page - 1) * PAGE_SIZE))
    }

    /** The dictionary key of one tone; only the failed tone is named differently. */
    function toneLabel(tone) {
      return tone === 'failed' ? 'statusFailed' : tone
    }

    /**
     * The panel's state machine: visibility, level, query, selection and
     * navigation. The React view only renders snapshots of it.
     */
    function createPaletteController(ctx) {
      const listeners = new Set()
      let state = {
        open: false,
        view: 'workspaces',
        workspaceId: undefined,
        query: '',
        sessionQuery: '',
        selected: 0,
        page: 1,
        status: 'ready',
      }
      let rows = []
      let ranked = []
      let sessionBaseRows = []
      let sessionRows = []
      let sessionHeader
      let snapshot = {
        open: false,
        view: 'workspaces',
        query: '',
        sessionQuery: '',
        selected: 0,
        entries: [],
        sessions: [],
        workspace: undefined,
        status: 'ready',
        total: 0,
        sessionTotal: 0,
        page: 1,
        pageCount: 0,
        itemCount: 0,
      }
      let lastKeyboardNavAt = 0
      let restoreFocusTo = null
      let stopWorkspaces
      let stopSessions
      let stopReading
      let outsideHandler
      // DSH's public status snapshot hides a failed completion once it is read;
      // the reading record keeps the latest-turn failure visible until the next turn.
      const readingState = ctx.uiSession.sessionStatus.reading?.state

      /** The rows one level currently holds. */
      const itemsOf = view => (view === 'sessions' ? sessionRows : ranked)

      const publish = () => {
        const items = itemsOf(state.view)
        const start = (state.page - 1) * PAGE_SIZE
        const pageItems = items.slice(start, start + PAGE_SIZE)
        snapshot = {
          open: state.open,
          view: state.view,
          query: state.query,
          sessionQuery: state.sessionQuery,
          selected: state.selected,
          entries: state.view === 'sessions' ? [] : pageItems,
          sessions: state.view === 'sessions' ? pageItems : [],
          workspace: sessionHeader,
          status: state.status,
          total: rows.length,
          sessionTotal: sessionBaseRows.length,
          page: state.page,
          pageCount: pageCountOf(items.length),
          itemCount: items.length,
        }
        for (const listener of [...listeners]) listener()
      }

      /** Clamp a page number and its page-local selection to the rows that page shows. */
      const fitPaging = (next, count) => {
        const page = Math.max(1, Math.min(next.page, Math.max(1, pageCountOf(count))))
        return { ...next, page, selected: Math.max(0, Math.min(next.selected, pageLength(count, page) - 1)) }
      }

      /** The first level, with one Workspace selected at its index in the filtered list. */
      const toWorkspaceList = (next, workspaceId) => {
        const index = ranked.findIndex(entry => entry.row.workspaceId === workspaceId)
        const at = index === -1 ? 0 : index
        return {
          ...next,
          view: 'workspaces',
          workspaceId: undefined,
          page: Math.floor(at / PAGE_SIZE) + 1,
          selected: at % PAGE_SIZE,
        }
      }

      const readSources = () => {
        const workspaces = ctx.workspaces.list.getSnapshot()
        const sessions = ctx.sessions.list.getSnapshot()
        const reading = readingState === undefined ? undefined : readingState.getSnapshot()
        return {
          workspaces,
          sessions,
          byId: (sessions && sessions.byId) || {},
          archived: new Set((workspaces && workspaces.archivedSessionIds) || []),
          items: (workspaces && workspaces.items) || [],
          readingItems: (reading && reading.items) || {},
        }
      }

      /** Project the sources into the Workspace rows and their ranking for the current query. */
      const rederive = sources => {
        rows = deriveRows(sources.workspaces, sources.sessions)
        ranked = rankRows(rows, state.query)
      }

      /** Keep the session list in sync with its Workspace, or fall back to the first level. */
      const reconcileSessionView = (next, sources) => {
        const item = sources.items.find(entry => entry.workspaceId === next.workspaceId)
        const visible = item === undefined ? [] : visibleSessionsOf(item, sources.byId, sources.archived)
        if (item === undefined || visible.length === 0) {
          // The Workspace vanished or lost every listed session: fall back to the first level.
          sessionBaseRows = []
          sessionRows = []
          sessionHeader = undefined
          return toWorkspaceList(next, next.workspaceId)
        }
        const mainSessionId = mainSessionIdOf(sources.sessions)
        sessionBaseRows = visible.map(session => ({
          sessionId: session.id,
          title: session.displayTitle || session.id,
          path: '',
          latestUpdatedAt: session.updatedAt,
          running: session.running === true,
          isCurrent: session.id === mainSessionId,
          lastTurnFailed: sources.readingItems[session.id]?.failed === true,
        }))
        sessionRows = rankRows(sessionBaseRows, next.sessionQuery).map(entry => ({
          ...entry.row,
          titleIndices: entry.title,
        }))
        sessionHeader = { workspaceId: item.workspaceId, title: item.title, path: item.path }
        return fitPaging(next, sessionRows.length)
      }

      const refresh = () => {
        const sources = readSources()
        rederive(sources)
        let next = { ...state, status: readStatus(sources.workspaces) }
        if (next.view === 'sessions') {
          next = reconcileSessionView(next, sources)
        } else {
          sessionBaseRows = []
          sessionRows = []
          sessionHeader = undefined
          next = fitPaging(next, ranked.length)
        }
        state = next
        publish()
      }

      const watch = () => {
        const stop = (source, listener, name) => {
          try {
            const off = source.subscribe(listener)
            return typeof off === 'function' ? off : () => {}
          } catch (error) {
            console.warn(`[mint] ${name} subscription failed:`, error)
            return () => {}
          }
        }
        stopWorkspaces = stop(ctx.workspaces.list, refresh, 'workspace list')
        stopSessions = stop(ctx.sessions.list, refresh, 'session list')
        if (readingState !== undefined) stopReading = stop(readingState, refresh, 'session reading state')
      }

      const unwatch = () => {
        if (stopWorkspaces) stopWorkspaces()
        if (stopSessions) stopSessions()
        if (stopReading) stopReading()
        stopWorkspaces = undefined
        stopSessions = undefined
        stopReading = undefined
      }

      const attachOutside = () => {
        if (typeof document === 'undefined' || typeof document.addEventListener !== 'function') return
        outsideHandler = event => {
          const target = event.target
          if (target && typeof target.closest === 'function' && target.closest(`[${paletteMarker}]`) !== null) return
          close()
        }
        document.addEventListener('pointerdown', outsideHandler, true)
      }

      const detachOutside = () => {
        if (outsideHandler === undefined || typeof document === 'undefined') return
        document.removeEventListener('pointerdown', outsideHandler, true)
        outsideHandler = undefined
      }

      const open = () => {
        if (state.open) return
        state = {
          open: true,
          view: 'workspaces',
          workspaceId: undefined,
          query: '',
          sessionQuery: '',
          selected: 0,
          page: 1,
        }
        restoreFocusTo = typeof document === 'undefined' ? null : document.activeElement
        refresh()
        watch()
        attachOutside()
      }

      /**
       * @param options - `restoreFocus: false` keeps DSH's own navigation in
       *   charge of focus when the panel closes because of a switch.
       */
      const close = (options = {}) => {
        if (!state.open) return
        const restoreFocus = options.restoreFocus !== false
        const target = restoreFocusTo
        restoreFocusTo = null
        state = { ...state, open: false }
        unwatch()
        detachOutside()
        publish()
        if (!restoreFocus || target === null || target === undefined) return
        afterPaint(() => {
          try {
            if (typeof target.focus === 'function' && target.isConnected !== false) target.focus()
          } catch (error) {
            console.warn('[mint] focus restore failed:', error)
          }
        })
      }

      const toggle = () => {
        if (state.open) close()
        else open()
      }

      const currentLength = () => pageLength(itemsOf(state.view).length, state.page)

      const setQuery = value => {
        if (state.view === 'sessions') {
          if (value === state.sessionQuery) return
          state = { ...state, sessionQuery: value, selected: 0, page: 1 }
        } else {
          if (value === state.query) return
          state = { ...state, query: value, selected: 0, page: 1 }
        }
        refresh()
      }

      /** One keyboard step; the ends do not wrap around. */
      const move = delta => {
        const next = state.selected + delta
        if (next < 0 || next >= currentLength()) return false
        state = { ...state, selected: next }
        lastKeyboardNavAt = Date.now()
        publish()
        return true
      }

      /** Go to one 1-based page without wrapping; a page change selects its first row. */
      const goToPage = page => {
        if (!Number.isInteger(page)) return false
        const pageCount = pageCountOf(itemsOf(state.view).length)
        if (page < 1 || page > pageCount || page === state.page) return false
        state = { ...state, page, selected: 0 }
        lastKeyboardNavAt = Date.now()
        publish()
        return true
      }

      const prevPage = () => goToPage(state.page - 1)
      const nextPage = () => goToPage(state.page + 1)

      /** Select one page-local row without activating it. */
      const select = index => {
        if (index < 0 || index >= currentLength() || index === state.selected) return
        state = { ...state, selected: index }
        publish()
      }

      /** Pointer selection, ignored right after a keyboard step so scrolling cannot steal it. */
      const hover = index => {
        if (Date.now() - lastKeyboardNavAt < MOUSE_ENTER_SUPPRESS_MS) return
        select(index)
      }

      /** Close the panel and let DSH open a new session in one Workspace. */
      const startSession = workspaceId => {
        close({ restoreFocus: false })
        try {
          ctx.uiWorkspace.startSession(workspaceId)
        } catch (error) {
          console.warn('[mint] new session failed:', error)
        }
      }

      /** Open the selected session and close the panel. */
      const activateSession = () => {
        const row = sessionRows[(state.page - 1) * PAGE_SIZE + state.selected]
        if (row === undefined) return
        close({ restoreFocus: false })
        try {
          ctx.uiWorkspace.openSession(row.sessionId)
        } catch (error) {
          console.warn('[mint] session switch failed:', error)
        }
      }

      /**
       * Enter the selected Workspace: one without listed sessions starts a new
       * one, otherwise the panel shows its session list.
       */
      const activateWorkspace = () => {
        const entry = ranked[(state.page - 1) * PAGE_SIZE + state.selected]
        if (entry === undefined) return
        // The row's own count decides, so the number shown and the action always agree.
        if (entry.row.sessionCount === 0) {
          startSession(entry.row.workspaceId)
          return
        }
        state = {
          ...state,
          view: 'sessions',
          workspaceId: entry.row.workspaceId,
          sessionQuery: '',
          selected: 0,
          page: 1,
        }
        refresh()
      }

      /** Enter or a click on the selected row, in whichever level is showing. */
      const activate = () => {
        if (!state.open || state.status !== 'ready') return
        if (state.view === 'sessions') activateSession()
        else activateWorkspace()
      }

      /** A click on one row: select it and activate it in one published step. */
      const activateAt = index => {
        if (!state.open || state.status !== 'ready') return
        if (index < 0 || index >= currentLength()) return
        state = { ...state, selected: index }
        activate()
      }

      /** The session list's New session action: DSH's own New Session in this Workspace. */
      const newSession = () => {
        if (!state.open || state.view !== 'sessions' || state.status !== 'ready') return
        if (state.workspaceId === undefined) return
        startSession(state.workspaceId)
      }

      /** Leave the session list for the Workspace list, keeping the query and the Workspace. */
      const back = () => {
        if (!state.open || state.view !== 'sessions') return
        state = toWorkspaceList({ ...state, sessionQuery: '' }, state.workspaceId)
        refresh()
      }

      return {
        getSnapshot: () => snapshot,
        subscribe(listener) {
          listeners.add(listener)
          return () => {
            listeners.delete(listener)
          }
        },
        open,
        close,
        toggle,
        setQuery,
        move,
        hover,
        goToPage,
        prevPage,
        nextPage,
        activate,
        activateAt,
        newSession,
        back,
      }
    }

    const styles = {
      card: {
        position: 'fixed',
        top: '15vh',
        left: '50%',
        transform: 'translateX(-50%)',
        width: 'min(92vw, clamp(560px, 60vw, 880px))',
        maxHeight: '60vh',
        display: 'flex',
        flexDirection: 'column',
        boxSizing: 'border-box',
        pointerEvents: 'auto',
        overflow: 'hidden',
        borderRadius: 'var(--dsw-radius-md)',
        boxShadow: 'var(--dsw-elevation-prominent)',
      },
      inputRow: {
        display: 'flex',
        alignItems: 'center',
        gap: '8px',
        padding: '10px 12px',
        borderBottom: '1px solid var(--dsw-alias-border-l1)',
      },
      headerRow: { display: 'flex', alignItems: 'center', gap: '10px', padding: '10px 12px 8px' },
      headerTitleRow: { display: 'flex', alignItems: 'center', gap: '6px', minWidth: 0 },
      pips: { display: 'inline-flex', alignItems: 'center', gap: '4px', flex: '0 0 auto', marginRight: '2px' },
      pip: active => ({
        display: 'inline-block',
        width: 4,
        height: 4,
        borderRadius: '50%',
        background: active ? 'var(--mint-signal-active)' : 'var(--mint-line-strong)',
      }),
      headerTitle: {
        fontSize: '15px',
        lineHeight: '20px',
        fontWeight: 600,
        whiteSpace: 'nowrap',
        overflow: 'hidden',
        textOverflow: 'ellipsis',
      },
      hintRow: {
        padding: '0 12px 9px',
        borderBottom: '1px solid var(--dsw-alias-border-l1)',
        fontFamily: MONO_FONT,
        fontSize: '12px',
        lineHeight: '16px',
        color: 'var(--mint-muted)',
        letterSpacing: '0.01em',
      },
      icon: { width: 16, height: 16, flex: '0 0 auto' },
      input: {
        flex: '1 1 auto',
        minWidth: 0,
        padding: 0,
        border: 'none',
        background: 'transparent',
        color: 'inherit',
        fontFamily: 'inherit',
        fontSize: 'var(--dsw-font-m-18-font-size, 18px)',
        lineHeight: '24px',
      },
      viewBody: { display: 'flex', flexDirection: 'column', flex: '1 1 auto', minHeight: 0 },
      list: { flex: '1 1 auto', minHeight: 0, overflowY: 'auto', padding: '4px' },
      row: kind => ({
        display: 'flex',
        alignItems: 'center',
        gap: '8px',
        padding: '6px 8px',
        minHeight: kind === 'session' ? 40 : 48,
        borderRadius: 'var(--dsw-radius-xs)',
        cursor: 'pointer',
        position: 'relative',
        isolation: 'isolate',
        overflow: 'hidden',
      }),
      rowContent: {
        display: 'flex',
        alignItems: 'center',
        gap: '8px',
        flex: '1 1 auto',
        minWidth: 0,
        position: 'relative',
        zIndex: 1,
      },
      text: { flex: '1 1 auto', minWidth: 0 },
      title: {
        fontSize: 'var(--dsw-font-s-14-font-size, 14px)',
        lineHeight: '20px',
        whiteSpace: 'nowrap',
        overflow: 'hidden',
        textOverflow: 'ellipsis',
      },
      path: {
        fontFamily: MONO_FONT,
        fontSize: 'var(--dsw-font-xs-13-font-size, 12px)',
        lineHeight: '16px',
        color: 'var(--dsw-alias-label-secondary)',
        whiteSpace: 'nowrap',
        overflow: 'hidden',
        textOverflow: 'ellipsis',
      },
      hit: { color: 'var(--mint-signal-text)', fontWeight: 600 },
      statusSlot: {
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        flex: 'none',
        width: 16,
        height: 16,
        marginRight: 6,
        verticalAlign: '-3px',
      },
      dot: {
        display: 'inline-block',
        width: 6,
        height: 6,
        borderRadius: '50%',
        verticalAlign: 'middle',
      },
      spinner: {
        display: 'inline-block',
        position: 'relative',
        flex: 'none',
        width: SPINNER_EDGE,
        height: SPINNER_EDGE,
        verticalAlign: 'middle',
        color: SESSION_TONE_COLORS.running,
      },
      badge: {
        flex: '0 0 auto',
        padding: '1px 6px',
        borderRadius: 'var(--dsw-radius-xs)',
        border: '1px solid var(--mint-signal-strong)',
        background: 'var(--mint-signal-wash)',
        fontSize: '11px',
        lineHeight: '16px',
        color: 'var(--mint-signal-text)',
      },
      count: {
        flex: '0 0 auto',
        padding: '1px 6px',
        border: '1px solid var(--mint-line)',
        borderRadius: '6px',
        background: 'var(--mint-surface-raised)',
        fontFamily: MONO_FONT,
        fontSize: '11px',
        lineHeight: '16px',
        color: 'var(--mint-muted)',
        fontVariantNumeric: 'tabular-nums',
      },
      message: {
        display: 'flex',
        alignItems: 'center',
        padding: '12px 8px',
        fontSize: 'var(--dsw-font-s-14-font-size, 14px)',
        lineHeight: '20px',
        color: 'var(--dsw-alias-label-secondary)',
      },
      footer: {
        flex: '0 0 auto',
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'center',
        gap: '12px',
        padding: '6px 12px',
        borderTop: '1px solid var(--dsw-alias-border-l1)',
        fontFamily: MONO_FONT,
        fontSize: '12px',
        lineHeight: '16px',
        color: 'var(--mint-muted)',
        fontVariantNumeric: 'tabular-nums',
      },
      footerLeft: { flex: '1 1 auto', display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0 },
      paginationText: { flex: '0 0 auto' },
    }

    /** A magnifier glyph; the panel's only decoration. */
    function SearchIcon() {
      return React.createElement(
        'svg',
        {
          viewBox: '0 0 16 16',
          fill: 'none',
          stroke: 'currentColor',
          strokeWidth: 1.5,
          strokeLinecap: 'round',
          style: styles.icon,
          'aria-hidden': 'true',
          'data-mint-search-icon': '',
        },
        React.createElement('circle', { cx: 7, cy: 7, r: 4.5 }),
        React.createElement('path', { d: 'M10.5 10.5 L14 14' }),
      )
    }

    /** The blue running loader: a faint track with a rotating half-ring arc. */
    function SessionSpinner({ label }) {
      return React.createElement(
        'span',
        {
          style: styles.spinner,
          role: 'img',
          'aria-label': label,
          title: label,
          'data-mint-session-status': 'running',
          'data-mint-session-spinner': '',
        },
        React.createElement('span', { 'data-mint-session-spinner-halo': '', 'aria-hidden': 'true' }),
        React.createElement('span', { 'data-mint-session-spinner-ring': '' }),
        React.createElement('span', { 'data-mint-session-spinner-arc': '' }),
      )
    }

    /** One Session's primary status: a blue spinner for running, a colored dot otherwise. */
    function SessionStatusMarker({ tone, label }) {
      if (tone === 'running') return React.createElement(SessionSpinner, { label })
      return React.createElement('span', {
        style: { ...styles.dot, background: SESSION_TONE_COLORS[tone] },
        title: label,
        role: 'img',
        'aria-label': label,
        'data-mint-session-status': tone,
      })
    }

    /** Text with the matched characters wrapped, so a hit is visible in the row. */
    function highlighted(text, indices, key) {
      if (indices.length === 0) return text
      const nodes = []
      let cursor = 0
      for (const index of indices) {
        if (index < cursor) continue
        if (index > cursor) nodes.push(text.slice(cursor, index))
        nodes.push(React.createElement('span', { key: `${key}-${index}`, style: styles.hit }, text[index]))
        cursor = index + 1
      }
      if (cursor < text.length) nodes.push(text.slice(cursor))
      return nodes
    }

    /** The session list's action; it never takes keyboard focus away from the card. */
    function NewSessionButton({ label, onClick }) {
      return React.createElement(
        'button',
        {
          type: 'button',
          tabIndex: -1,
          'data-mint-new-session': '',
          onMouseDown: event => event.preventDefault(),
          onClick,
        },
        '+ ',
        label,
      )
    }

    /** Subscribe one component to the controller's snapshots. */
    function useController(controller) {
      return React.useSyncExternalStore(controller.subscribe, controller.getSnapshot)
    }

    /** One selectable row: the option semantics, hover, click and row ref both levels share. */
    function OptionRow({
      index,
      selected,
      controller,
      itemRefs,
      marker,
      title,
      detail,
      badge,
      trailing,
      kind = 'workspace',
    }) {
      return React.createElement(
        'div',
        {
          role: 'option',
          'aria-selected': selected,
          'data-mint-row': kind,
          style: styles.row(kind),
          onMouseEnter: () => controller.hover(index),
          onClick: () => controller.activateAt(index),
          ref: node => {
            itemRefs.current[index] = node
          },
        },
        React.createElement('span', { 'data-mint-row-highlight': '', 'aria-hidden': 'true' }),
        React.createElement('span', { 'data-mint-row-beam': '', 'aria-hidden': 'true' }),
        React.createElement(
          'div',
          { style: styles.rowContent, 'data-mint-row-content': '' },
          React.createElement(
            'div',
            { style: styles.text },
            React.createElement(
              'div',
              { style: styles.title },
              kind === 'session'
                ? React.createElement(
                    'span',
                    {
                      style: styles.statusSlot,
                      'data-mint-status-slot': '',
                      'aria-hidden': marker === undefined || marker === null ? 'true' : undefined,
                    },
                    marker ?? null,
                  )
                : null,
              title,
            ),
            detail === undefined ? null : React.createElement('div', { style: styles.path }, detail),
          ),
          badge ? React.createElement('span', { style: styles.badge }, badge) : null,
          trailing,
        ),
      )
    }

    /** The session level's header: Workspace identity, New session, key hints and the session filter. */
    function SessionHeader({ workspace, translate, newSessionKeys, onNewSession, filter }) {
      return React.createElement(
        'div',
        { 'data-mint-session-head': '' },
        React.createElement(
          'div',
          { style: styles.headerRow, 'data-mint-header-row': '' },
          React.createElement(
            'div',
            { style: styles.text },
            React.createElement(
              'div',
              { style: styles.headerTitleRow },
              React.createElement(
                'span',
                { style: styles.pips, 'data-mint-level-pips': '', 'aria-hidden': 'true' },
                React.createElement('span', {
                  style: styles.pip(false),
                  'data-mint-level-dot': 'workspaces',
                }),
                React.createElement('span', {
                  style: styles.pip(true),
                  'data-mint-level-dot': 'sessions',
                  'data-mint-level-active': 'true',
                }),
              ),
              React.createElement('div', { style: styles.headerTitle }, workspace.title),
            ),
            React.createElement('div', { style: styles.path }, workspace.path),
          ),
          React.createElement(NewSessionButton, { label: translate('newSession'), onClick: onNewSession }),
        ),
        React.createElement(
          'div',
          { style: styles.hintRow },
          translate('newSessionHint', { keys: newSessionKeys }),
          ' · ',
          translate('backHint'),
        ),
        filter,
      )
    }

    /** One level's filter row; Workspaces and Sessions share the same input. */
    function FilterInput({ inputRef, query, placeholder, ariaLabel, onChange }) {
      return React.createElement(
        'div',
        { style: styles.inputRow, 'data-mint-search-row': '' },
        React.createElement(SearchIcon),
        React.createElement('input', {
          ref: inputRef,
          value: query,
          placeholder,
          'aria-label': ariaLabel,
          autoComplete: 'off',
          spellCheck: false,
          style: styles.input,
          onChange,
        }),
        React.createElement('span', { 'data-mint-key-hint': '', 'aria-hidden': 'true' }, '↵'),
        React.createElement('span', { 'data-mint-focus-rail': '', 'aria-hidden': 'true' }),
      )
    }

    /** Three quiet signal bars shown while the workspace list is loading. */
    function LoadingBars() {
      return React.createElement(
        'span',
        { 'data-mint-loading-bars': '', 'aria-hidden': 'true' },
        [0, 1, 2].map(index =>
          React.createElement('span', {
            key: index,
            'data-mint-loading-bar': String(index),
            style: { animationDelay: `${index * 120}ms` },
          }),
        ),
      )
    }

    /** A hairline page-position rail; it only shows when there is more than one page. */
    function PageRail({ page, pageCount }) {
      if (pageCount <= 1) return null
      return React.createElement(
        'span',
        { 'data-mint-page-rail': '', 'aria-hidden': 'true' },
        React.createElement('span', {
          style: {
            width: `calc(100% / ${pageCount})`,
            transform: `translateX(${(page - 1) * 100}%)`,
          },
          'data-mint-page-thumb': '',
        }),
      )
    }

    /** The current level's placeholder text, or null when it has rows to show. */
    function emptyMessage(snapshot, translate) {
      if (snapshot.status === 'loading') return translate('loading')
      if (snapshot.status === 'error') return translate('failed')
      if (snapshot.itemCount > 0) return null
      if (snapshot.view === 'sessions') {
        return translate(snapshot.sessionTotal === 0 ? 'emptySessions' : 'noMatchSessions')
      }
      return translate(snapshot.total === 0 ? 'empty' : 'noMatch')
    }

    function MintPalette({ controller, translate, newSessionKeys, useSessionStatus }) {
      const snapshot = useController(controller)
      const sessionStatuses = useSessionStatus(statuses => statuses)
      const cardRef = React.useRef(null)
      const inputRef = React.useRef(null)
      const itemRefs = React.useRef([])
      const previousViewRef = React.useRef(undefined)
      const previousView = previousViewRef.current

      React.useEffect(() => {
        if (!snapshot.open) return undefined
        return afterPaint(() => {
          const node = inputRef.current
          if (node && typeof node.focus === 'function') node.focus()
        })
      }, [snapshot.open, snapshot.view])

      React.useEffect(() => {
        if (!snapshot.open) return
        const node = itemRefs.current[snapshot.selected]
        if (node && typeof node.scrollIntoView === 'function')
          node.scrollIntoView({ block: 'nearest', inline: 'nearest' })
      }, [
        snapshot.open,
        snapshot.view,
        snapshot.selected,
        snapshot.query,
        snapshot.sessionQuery,
        snapshot.itemCount,
        snapshot.page,
      ])

      React.useEffect(() => {
        previousViewRef.current = snapshot.open ? snapshot.view : undefined
      }, [snapshot.open, snapshot.view])

      if (!snapshot.open) return null

      const inSessions = snapshot.view === 'sessions'
      const direction =
        previousView === undefined || previousView === snapshot.view
          ? 'none'
          : snapshot.view === 'sessions'
            ? 'forward'
            : 'back'

      const keyActions = {
        ArrowDown: () => controller.move(1),
        ArrowUp: () => controller.move(-1),
        ArrowLeft: () => controller.prevPage(),
        ArrowRight: () => controller.nextPage(),
        Enter: event => {
          // A held Enter must not activate twice.
          if (event.repeat) return
          if (inSessions && (event.metaKey || event.ctrlKey)) controller.newSession()
          else controller.activate()
        },
        Escape: () => {
          if (inSessions) controller.back()
          else controller.close()
        },
      }

      const onKeyDown = event => {
        // IME composition owns these keys until the input commits its candidate.
        if (
          event.isComposing === true ||
          event.keyCode === 229 ||
          event.nativeEvent?.isComposing === true ||
          event.nativeEvent?.keyCode === 229
        ) {
          return
        }
        const run = keyActions[event.key]
        if (run === undefined) return
        event.preventDefault()
        run(event)
        event.stopPropagation()
      }

      const head = inSessions
        ? React.createElement(SessionHeader, {
            workspace: snapshot.workspace,
            translate,
            newSessionKeys,
            onNewSession: () => controller.newSession(),
            filter: React.createElement(FilterInput, {
              inputRef,
              query: snapshot.sessionQuery,
              placeholder: translate('sessionPlaceholder'),
              ariaLabel: translate('sessionAriaLabel'),
              onChange: event => controller.setQuery(event.target.value),
            }),
          })
        : React.createElement(FilterInput, {
            inputRef,
            query: snapshot.query,
            placeholder: translate('placeholder'),
            ariaLabel: translate('ariaLabel'),
            onChange: event => controller.setQuery(event.target.value),
          })

      const message = emptyMessage(snapshot, translate)

      const body =
        message !== null
          ? React.createElement(
              'div',
              { style: styles.message, role: 'status', 'aria-live': 'polite' },
              snapshot.status === 'loading' ? React.createElement(LoadingBars) : null,
              message,
            )
          : inSessions
            ? snapshot.sessions.map((row, index) => {
                const tone = sessionTone(sessionStatuses.get(row.sessionId), row.running, row.lastTurnFailed)
                return React.createElement(OptionRow, {
                  key: row.sessionId,
                  index,
                  selected: index === snapshot.selected,
                  controller,
                  itemRefs,
                  kind: 'session',
                  marker:
                    tone === undefined
                      ? null
                      : React.createElement(SessionStatusMarker, { tone, label: translate(toneLabel(tone)) }),
                  title: highlighted(row.title, row.titleIndices, 'title'),
                  badge: row.isCurrent ? translate('current') : null,
                })
              })
            : snapshot.entries.map((entry, index) =>
                React.createElement(OptionRow, {
                  key: entry.row.workspaceId,
                  index,
                  selected: index === snapshot.selected,
                  controller,
                  itemRefs,
                  kind: 'workspace',
                  marker: null,
                  title: highlighted(entry.row.title, entry.title, 'title'),
                  detail: highlighted(entry.row.path, entry.path, 'path'),
                  badge: entry.row.isCurrent ? translate('current') : null,
                  trailing: React.createElement('span', { style: styles.count }, String(entry.row.sessionCount)),
                }),
              )

      const pagination =
        message === null && snapshot.itemCount > 0 && snapshot.pageCount > 0
          ? React.createElement(
              'div',
              { style: styles.footer, 'data-mint-pagination': '', role: 'status', 'aria-live': 'polite' },
              React.createElement(
                'div',
                { style: styles.footerLeft, 'data-mint-footer-left': '' },
                React.createElement(PageRail, { page: snapshot.page, pageCount: snapshot.pageCount }),
              ),
              React.createElement(
                'span',
                { style: styles.paginationText },
                translate('pagination', {
                  current: snapshot.page,
                  total: snapshot.pageCount,
                  totalItems: snapshot.itemCount,
                }),
              ),
            )
          : null

      return React.createElement(
        'div',
        {
          [paletteMarker]: '',
          'data-mint-view': snapshot.view,
          role: 'dialog',
          'aria-label': translate('ariaLabel'),
          tabIndex: -1,
          ref: cardRef,
          style: styles.card,
          onKeyDown,
        },
        React.createElement('style', null, PALETTE_CSS),
        React.createElement(
          'div',
          {
            key: snapshot.view,
            'data-mint-view-body': '',
            'data-mint-direction': direction,
            style: styles.viewBody,
          },
          head,
          React.createElement('div', { role: 'listbox', style: styles.list, 'data-mint-list': '' }, body),
        ),
        pagination,
      )
    }

    /** Warn when Opt/Alt + M cannot work, so a degraded install is visible. */
    function reportBinding(ctx) {
      try {
        const described = ctx.shortcuts.describeBinding(BINDING)
        if (described.issue === null && described.conflicts.length === 0) return
        const reason = described.issue === null ? described.conflicts.join(', ') : described.issue
        console.warn(`[mint] Opt/Alt+M is unavailable (${reason}); rebind it in Settings > General > Edit shortcuts`)
      } catch (error) {
        console.warn('[mint] shortcut binding check failed:', error)
      }
    }

    /** The device's own keycap for the New session modifier, such as ⌘ or Ctrl. */
    function readNewSessionKeys(ctx) {
      try {
        const described = ctx.shortcuts.describeBinding(NEW_SESSION_BINDING)
        if (Array.isArray(described.keys) && typeof described.keys[0] === 'string') return described.keys[0]
      } catch (error) {
        console.warn('[mint] keycap lookup failed:', error)
      }
      return 'Cmd/Ctrl'
    }

    return {
      inject: [
        'locale',
        'shortcuts',
        'slots',
        'sessions',
        'workspaces',
        'uiWorkspace',
        'uiSession',
        'uiSession:sessionStatus',
      ],
      apply(ctx) {
        const t = ctx.locale.bind(namespace)
        const controller = createPaletteController(ctx)
        const newSessionKeys = readNewSessionKeys(ctx)

        ctx.effect(() => ctx.locale.register(namespace, dictionaries), 'mint: dictionaries')

        ctx.effect(() => {
          const disposers = []
          const register = defaults => {
            try {
              disposers.push(
                ctx.shortcuts.register({
                  id: commandId,
                  label: () => t('command'),
                  aliases: ['switch workspace', 'workspace', '切换工作区'],
                  defaults,
                  regions: ['page', 'editable'],
                  modals: [],
                  resolve: () => ({ status: 'handled', run: () => controller.toggle() }),
                }),
              )
              return true
            } catch (error) {
              console.error('[mint] shortcut registration failed', error)
              return false
            }
          }
          const bound = register(desktopDefaults(BINDING))
          // A rejected default still leaves a bindable command in DSH's shortcut catalog.
          if (!bound) register({})
          else reportBinding(ctx)
          return () => {
            for (const dispose of disposers.reverse()) dispose()
          }
        }, 'mint: shortcut')

        ctx.effect(
          () =>
            ctx.slots.inject('shell.overlay', () =>
              ctx.slots.register(
                {
                  name: 'shell.overlay',
                  id: overlayId,
                  order: 150,
                  inject: () => ({ controller, translate: t, newSessionKeys }),
                },
                MintPalette,
              ),
            ),
          'mint: palette',
        )
      },
    }
  },
})
