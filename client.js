/**
 * Client half of @konata9/dsh-mint.
 *
 * Opt/Alt + M opens a small Spotlight-style panel. The first level filters
 * Workspaces; entering one that has sessions shows its session list, entering
 * one without sessions starts a new session in it right away. No Harness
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
    const SESSION_TONE_COLORS = {
      running: 'var(--dsw-alias-state-business-primary)',
      attention: 'var(--dsw-alias-state-warn-primary)',
      completed: 'var(--dsw-alias-state-success-primary)',
      failed: 'var(--dsw-alias-state-error-primary)',
    }
    const SESSION_TONE_LABELS = {
      running: 'running',
      attention: 'attention',
      completed: 'completed',
      failed: 'statusFailed',
    }
    const SPINNER_CSS = `
      [data-mint-session-spinner-track],
      [data-mint-session-spinner-arc] {
        position: absolute;
        box-sizing: border-box;
        border: var(--mint-spinner-stroke) solid currentColor;
        border-radius: 50%;
      }
      [data-mint-session-spinner-track] {
        inset: var(--mint-spinner-inset);
        opacity: 0.25;
      }
      [data-mint-session-spinner-rotor] {
        position: absolute;
        inset: 0;
        animation: mint-session-spinner-rotate 1.5s linear infinite;
        will-change: transform;
      }
      [data-mint-session-spinner-clip] {
        position: absolute;
        top: 0;
        width: 50%;
        height: 100%;
        overflow: hidden;
      }
      [data-mint-session-spinner-clip='left'] { left: 0; }
      [data-mint-session-spinner-clip='right'] { right: 0; }
      [data-mint-session-spinner-arc] {
        top: var(--mint-spinner-inset);
        width: calc(200% - 2 * var(--mint-spinner-inset));
        height: calc(200% - 2 * var(--mint-spinner-inset));
        forced-color-adjust: none;
        will-change: transform;
      }
      [data-mint-session-spinner-clip='left'] [data-mint-session-spinner-arc] {
        left: var(--mint-spinner-inset);
        border-color: currentColor transparent transparent currentColor;
        transform: rotate(81deg);
        animation: mint-session-spinner-breathe-left 1.5s ease-in-out infinite;
      }
      [data-mint-session-spinner-clip='right'] [data-mint-session-spinner-arc] {
        right: var(--mint-spinner-inset);
        border-color: currentColor currentColor transparent transparent;
        transform: rotate(-81deg);
        animation: mint-session-spinner-breathe-right 1.5s ease-in-out infinite;
      }
      @keyframes mint-session-spinner-rotate {
        to { transform: rotate(360deg); }
      }
      @keyframes mint-session-spinner-breathe-left {
        0%, 100% { transform: rotate(99deg); }
        50% { transform: rotate(62.5deg); }
      }
      @keyframes mint-session-spinner-breathe-right {
        0%, 100% { transform: rotate(-99deg); }
        50% { transform: rotate(-62.5deg); }
      }
      @media (prefers-reduced-motion: reduce) {
        [data-mint-session-spinner-rotor],
        [data-mint-session-spinner-arc] {
          animation: none;
          will-change: auto;
        }
      }
      @media (forced-colors: active) {
        [data-mint-session-spinner-clip='left'] [data-mint-session-spinner-arc] {
          border-color: CanvasText transparent transparent CanvasText;
        }
        [data-mint-session-spinner-clip='right'] [data-mint-session-spinner-arc] {
          border-color: CanvasText CanvasText transparent transparent;
        }
      }
    `

    const dictionaries = {
      en: {
        command: 'Switch workspace',
        ariaLabel: 'Switch workspace',
        placeholder: 'Switch workspace…',
        current: 'Current',
        loading: 'Loading workspaces…',
        failed: 'Workspaces could not be loaded',
        empty: 'No workspaces yet',
        noMatch: 'No matching workspace',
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
        current: '当前',
        loading: '正在加载 Workspace…',
        failed: '无法加载 Workspace',
        empty: '还没有 Workspace',
        noMatch: '没有匹配的 Workspace',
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

    /** Run one callback after the browser has painted, or on the next macrotask. */
    function afterPaint(callback) {
      if (typeof requestAnimationFrame === 'function') {
        return requestAnimationFrame(() => callback())
      }
      return setTimeout(callback, 0)
    }

    /**
     * The panel's state machine: visibility, level, query, selection and
     * switching. The React view only renders snapshots of it.
     */
    function createPaletteController(ctx) {
      const listeners = new Set()
      let state = {
        open: false,
        view: 'workspaces',
        workspaceId: undefined,
        query: '',
        selected: 0,
        page: 1,
        status: 'ready',
      }
      let rows = []
      let ranked = []
      let sessionRows = []
      let sessionHeader
      let snapshot = {
        open: false,
        view: 'workspaces',
        query: '',
        selected: 0,
        entries: [],
        sessions: [],
        workspace: undefined,
        status: 'ready',
        total: 0,
        page: 1,
        pageCount: 0,
        itemCount: 0,
      }
      let lastKeyboardNavAt = 0
      let switching = false
      let restoreFocusTo = null
      let stopWorkspaces
      let stopSessions
      let stopReading
      let outsideHandler
      // DSH's public status snapshot hides a failed completion once it is read;
      // the reading record keeps the latest-turn failure visible until the next turn.
      const readingState = ctx.uiSession?.sessionStatus?.reading?.state

      const publish = () => {
        const items = state.view === 'sessions' ? sessionRows : ranked
        const pageCount = Math.ceil(items.length / PAGE_SIZE)
        const start = (state.page - 1) * PAGE_SIZE
        const pageItems = items.slice(start, start + PAGE_SIZE)
        snapshot = {
          open: state.open,
          view: state.view,
          query: state.query,
          selected: state.selected,
          entries: state.view === 'sessions' ? [] : pageItems,
          sessions: state.view === 'sessions' ? pageItems : [],
          workspace: sessionHeader,
          status: state.status,
          total: rows.length,
          page: state.page,
          pageCount,
          itemCount: items.length,
        }
        for (const listener of [...listeners]) listener()
      }

      /** Clamp a page number to the item count and report the resulting page count. */
      const fitPage = (page, count) => {
        const pageCount = Math.ceil(count / PAGE_SIZE)
        return { page: Math.max(1, Math.min(page, Math.max(1, pageCount))), pageCount }
      }

      /** Clamp a page-local selection to the rows that page actually shows. */
      const fitSelection = (selected, count, page) => {
        const start = (page - 1) * PAGE_SIZE
        const pageLength = Math.max(0, Math.min(PAGE_SIZE, count - start))
        return Math.max(0, Math.min(selected, pageLength - 1))
      }

      /** Select the workspace at one index in the full filtered workspace list. */
      const selectWorkspaceAt = (next, index) => {
        const at = index === -1 ? 0 : index
        return {
          ...next,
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

      const refresh = () => {
        const { workspaces, sessions, byId, archived, items, readingItems } = readSources()
        rows = deriveRows(workspaces, sessions)
        ranked = rankRows(rows, state.query)
        let next = { ...state, status: readStatus(workspaces) }
        if (next.view === 'sessions') {
          const item = items.find(entry => entry.workspaceId === next.workspaceId)
          const visible = item === undefined ? [] : visibleSessionsOf(item, byId, archived)
          if (item === undefined || visible.length === 0) {
            // The Workspace vanished or lost every listed session: fall back to the first level.
            const index = ranked.findIndex(entry => entry.row.workspaceId === next.workspaceId)
            next = selectWorkspaceAt({ ...next, view: 'workspaces', workspaceId: undefined }, index)
            sessionRows = []
            sessionHeader = undefined
          } else {
            const mainSessionId = mainSessionIdOf(sessions)
            sessionRows = visible.map(session => ({
              sessionId: session.id,
              title: session.displayTitle || session.title || session.id,
              running: session.running === true,
              isCurrent: session.id === mainSessionId,
              lastTurnFailed: readingItems[session.id]?.failed === true,
            }))
            sessionHeader = { workspaceId: item.workspaceId, title: item.title, path: item.path }
            const fitted = fitPage(next.page, sessionRows.length)
            next = {
              ...next,
              page: fitted.page,
              selected: fitSelection(next.selected, sessionRows.length, fitted.page),
            }
          }
        } else {
          sessionRows = []
          sessionHeader = undefined
          const fitted = fitPage(next.page, ranked.length)
          next = {
            ...next,
            page: fitted.page,
            selected: fitSelection(next.selected, ranked.length, fitted.page),
          }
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
          selected: 0,
          page: 1,
          status: state.status,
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

      const currentLength = () => {
        const count = state.view === 'sessions' ? sessionRows.length : ranked.length
        const start = (state.page - 1) * PAGE_SIZE
        return Math.max(0, Math.min(PAGE_SIZE, count - start))
      }

      const setQuery = value => {
        if (state.view !== 'workspaces' || value === state.query) return
        state = { ...state, query: value, selected: 0, page: 1 }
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
        const count = state.view === 'sessions' ? sessionRows.length : ranked.length
        const pageCount = Math.ceil(count / PAGE_SIZE)
        if (page < 1 || page > pageCount || page === state.page) return false
        state = { ...state, page, selected: 0 }
        lastKeyboardNavAt = Date.now()
        publish()
        return true
      }

      const prevPage = () => goToPage(state.page - 1)
      const nextPage = () => goToPage(state.page + 1)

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
        switching = true
        close({ restoreFocus: false })
        try {
          ctx.uiWorkspace.startSession(workspaceId)
        } catch (error) {
          console.warn('[mint] new session failed:', error)
        } finally {
          switching = false
        }
      }

      /**
       * Enter or a click on the selected row: a Workspace without listed
       * sessions starts a new one, otherwise the panel shows its sessions; in
       * the session list it opens the selected session.
       */
      const activate = () => {
        if (!state.open || switching || state.status !== 'ready') return
        if (state.view === 'sessions') {
          const row = sessionRows[(state.page - 1) * PAGE_SIZE + state.selected]
          if (row === undefined) return
          switching = true
          close({ restoreFocus: false })
          try {
            ctx.uiWorkspace.openSession(row.sessionId)
          } catch (error) {
            console.warn('[mint] session switch failed:', error)
          } finally {
            switching = false
          }
          return
        }
        const entry = ranked[(state.page - 1) * PAGE_SIZE + state.selected]
        if (entry === undefined) return
        const { byId, archived, items } = readSources()
        const item = items.find(candidate => candidate.workspaceId === entry.row.workspaceId)
        const visible = item === undefined ? [] : visibleSessionsOf(item, byId, archived)
        if (visible.length === 0) {
          startSession(entry.row.workspaceId)
          return
        }
        state = {
          ...state,
          view: 'sessions',
          workspaceId: entry.row.workspaceId,
          selected: 0,
          page: 1,
        }
        refresh()
      }

      /** The session list's New session action: DSH's own New Session in this Workspace. */
      const newSession = () => {
        if (!state.open || switching || state.view !== 'sessions' || state.status !== 'ready') return
        if (state.workspaceId === undefined) return
        startSession(state.workspaceId)
      }

      /** Leave the session list for the Workspace list, keeping the query and the Workspace. */
      const back = () => {
        if (!state.open || state.view !== 'sessions') return
        const index = ranked.findIndex(entry => entry.row.workspaceId === state.workspaceId)
        state = selectWorkspaceAt({ ...state, view: 'workspaces', workspaceId: undefined }, index)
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
        select,
        hover,
        goToPage,
        prevPage,
        nextPage,
        activate,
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
        outline: 'none',
        background: 'var(--dsw-alias-bg-layer-2)',
        border: '1px solid var(--dsw-alias-border-l2)',
        borderRadius: 'var(--dsw-radius-md)',
        boxShadow: 'var(--dsw-elevation-prominent)',
        color: 'var(--dsw-alias-label-primary)',
        fontFamily: 'var(--dsw-font-family)',
      },
      inputRow: {
        display: 'flex',
        alignItems: 'center',
        gap: '8px',
        padding: '10px 12px',
        borderBottom: '1px solid var(--dsw-alias-border-l1)',
      },
      headerRow: { display: 'flex', alignItems: 'center', gap: '8px', padding: '10px 12px' },
      headerTitle: {
        fontSize: 'var(--dsw-font-s-14-font-size, 14px)',
        lineHeight: '20px',
        fontWeight: 500,
        whiteSpace: 'nowrap',
        overflow: 'hidden',
        textOverflow: 'ellipsis',
      },
      hintRow: {
        padding: '0 12px 8px',
        borderBottom: '1px solid var(--dsw-alias-border-l1)',
        fontSize: '12px',
        lineHeight: '16px',
        color: 'var(--dsw-alias-label-tertiary)',
      },
      button: {
        flex: '0 0 auto',
        display: 'inline-flex',
        alignItems: 'center',
        gap: '4px',
        padding: '4px 10px',
        border: '1px solid var(--dsw-alias-button-ghost-active-border)',
        borderRadius: 'var(--dsw-radius-xs)',
        background: 'var(--dsw-alias-button-ghost-active-fill)',
        color: 'var(--dsw-alias-label-primary)',
        fontFamily: 'inherit',
        fontSize: 'var(--dsw-font-xs-13-font-size, 12px)',
        lineHeight: '16px',
        cursor: 'pointer',
      },
      icon: { width: 16, height: 16, flex: '0 0 auto', color: 'var(--dsw-alias-label-tertiary)' },
      input: {
        flex: '1 1 auto',
        minWidth: 0,
        padding: 0,
        border: 'none',
        outline: 'none',
        background: 'transparent',
        color: 'inherit',
        fontFamily: 'inherit',
        fontSize: 'var(--dsw-font-m-18-font-size, 18px)',
        lineHeight: '24px',
      },
      hint: { flex: '0 0 auto', fontSize: '12px', color: 'var(--dsw-alias-label-tertiary)' },
      list: { flex: '1 1 auto', minHeight: 0, overflowY: 'auto', padding: '4px' },
      row: selected => ({
        display: 'flex',
        alignItems: 'center',
        gap: '8px',
        padding: '6px 8px',
        borderRadius: 'var(--dsw-radius-xs)',
        cursor: 'pointer',
        background: selected ? 'var(--dsw-alias-interactive-bg-hover)' : 'transparent',
        boxShadow: selected ? 'inset 2px 0 0 var(--dsw-alias-brand-primary)' : 'none',
      }),
      text: { flex: '1 1 auto', minWidth: 0 },
      title: {
        fontSize: 'var(--dsw-font-s-14-font-size, 14px)',
        lineHeight: '20px',
        whiteSpace: 'nowrap',
        overflow: 'hidden',
        textOverflow: 'ellipsis',
      },
      path: {
        fontSize: 'var(--dsw-font-xs-13-font-size, 12px)',
        lineHeight: '16px',
        color: 'var(--dsw-alias-label-secondary)',
        whiteSpace: 'nowrap',
        overflow: 'hidden',
        textOverflow: 'ellipsis',
      },
      hit: { color: 'var(--dsw-alias-brand-primary)' },
      dot: {
        display: 'inline-block',
        width: 6,
        height: 6,
        marginRight: 6,
        borderRadius: '50%',
        verticalAlign: 'middle',
      },
      spinner: {
        display: 'inline-block',
        position: 'relative',
        flex: 'none',
        width: SPINNER_EDGE,
        height: SPINNER_EDGE,
        marginRight: 6,
        verticalAlign: 'middle',
        color: SESSION_TONE_COLORS.running,
      },
      badge: {
        flex: '0 0 auto',
        padding: '1px 6px',
        borderRadius: 'var(--dsw-radius-xs)',
        border: '1px solid var(--dsw-alias-border-l2)',
        fontSize: '11px',
        lineHeight: '16px',
        color: 'var(--dsw-alias-label-secondary)',
      },
      count: { flex: '0 0 auto', fontSize: '12px', color: 'var(--dsw-alias-label-tertiary)' },
      message: {
        padding: '12px 8px',
        fontSize: 'var(--dsw-font-s-14-font-size, 14px)',
        lineHeight: '20px',
        color: 'var(--dsw-alias-label-secondary)',
      },
      footer: {
        flex: '0 0 auto',
        display: 'flex',
        justifyContent: 'flex-end',
        alignItems: 'center',
        padding: '6px 12px',
        borderTop: '1px solid var(--dsw-alias-border-l1)',
        fontSize: '12px',
        lineHeight: '16px',
        color: 'var(--dsw-alias-label-tertiary)',
        fontVariantNumeric: 'tabular-nums',
      },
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
        },
        React.createElement('circle', { cx: 7, cy: 7, r: 4.5 }),
        React.createElement('path', { d: 'M10.5 10.5 L14 14' }),
      )
    }

    /** The blue running loader, with DSH StateDot's rotating ring and breathing arc. */
    function SessionSpinner({ label }) {
      return React.createElement(
        'span',
        {
          style: {
            ...styles.spinner,
            '--mint-spinner-stroke': `${SPINNER_EDGE / 12}px`,
            '--mint-spinner-inset': `${SPINNER_EDGE / 16}px`,
          },
          role: 'img',
          'aria-label': label,
          title: label,
          'data-mint-session-status': 'running',
          'data-mint-session-spinner': '',
        },
        React.createElement('span', { 'data-mint-session-spinner-track': '' }),
        React.createElement(
          'span',
          { 'data-mint-session-spinner-rotor': '' },
          React.createElement(
            'span',
            { 'data-mint-session-spinner-clip': 'left' },
            React.createElement('span', { 'data-mint-session-spinner-arc': '' }),
          ),
          React.createElement(
            'span',
            { 'data-mint-session-spinner-clip': 'right' },
            React.createElement('span', { 'data-mint-session-spinner-arc': '' }),
          ),
        ),
      )
    }

    /** One Session's primary status: a DSH-style loader for running, a colored dot otherwise. */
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
      const [hovered, setHovered] = React.useState(false)
      return React.createElement(
        'button',
        {
          type: 'button',
          tabIndex: -1,
          style: hovered
            ? { ...styles.button, background: 'var(--dsw-alias-button-ghost-active-hover)' }
            : styles.button,
          onMouseEnter: () => setHovered(true),
          onMouseLeave: () => setHovered(false),
          onMouseDown: event => event.preventDefault(),
          onClick,
        },
        '+ ',
        label,
      )
    }

    /** Subscribe one component to the controller's snapshots. */
    function useController(controller) {
      const [snapshot, setSnapshot] = React.useState(() => controller.getSnapshot())
      React.useEffect(() => controller.subscribe(() => setSnapshot(controller.getSnapshot())), [])
      return snapshot
    }

    function MintPalette({ controller, translate, newSessionKeys, useSessionStatus }) {
      const snapshot = useController(controller)
      const sessionStatuses = useSessionStatus(statuses => statuses)
      const cardRef = React.useRef(null)
      const inputRef = React.useRef(null)
      const itemRefs = React.useRef([])

      React.useEffect(() => {
        if (!snapshot.open) return undefined
        const focus = () => {
          const node = snapshot.view === 'sessions' ? cardRef.current : inputRef.current
          if (node && typeof node.focus === 'function') node.focus()
        }
        if (typeof requestAnimationFrame === 'function') {
          const handle = requestAnimationFrame(focus)
          return () => cancelAnimationFrame(handle)
        }
        const handle = setTimeout(focus, 0)
        return () => clearTimeout(handle)
      }, [snapshot.open, snapshot.view])

      React.useEffect(() => {
        if (!snapshot.open) return
        const node = itemRefs.current[snapshot.selected]
        if (node && typeof node.scrollIntoView === 'function')
          node.scrollIntoView({ block: 'nearest', inline: 'nearest' })
      }, [snapshot.open, snapshot.view, snapshot.selected, snapshot.query, snapshot.page])

      if (!snapshot.open) return null

      const onKeyDown = event => {
        const target = event.target
        // The New session button handles its own activation.
        if (target && typeof target.closest === 'function' && target.closest('button') !== null) return
        const key = event.key
        if (key === 'ArrowDown') {
          event.preventDefault()
          controller.move(1)
        } else if (key === 'ArrowUp') {
          event.preventDefault()
          controller.move(-1)
        } else if (key === 'ArrowLeft') {
          event.preventDefault()
          controller.prevPage()
        } else if (key === 'ArrowRight') {
          event.preventDefault()
          controller.nextPage()
        } else if (key === 'Enter') {
          event.preventDefault()
          if (event.repeat) {
            event.stopPropagation()
            return
          }
          if (snapshot.view === 'sessions' && (event.metaKey || event.ctrlKey)) controller.newSession()
          else controller.activate()
        } else if (key === 'Escape') {
          event.preventDefault()
          if (snapshot.view === 'sessions') controller.back()
          else controller.close()
        } else {
          return
        }
        event.stopPropagation()
      }

      const inSessions = snapshot.view === 'sessions' && snapshot.workspace !== undefined

      const head = inSessions
        ? React.createElement(
            'div',
            null,
            React.createElement(
              'div',
              { style: styles.headerRow },
              React.createElement(
                'div',
                { style: styles.text },
                React.createElement('div', { style: styles.headerTitle }, snapshot.workspace.title),
                React.createElement('div', { style: styles.path }, snapshot.workspace.path),
              ),
              React.createElement(NewSessionButton, {
                label: translate('newSession'),
                onClick: () => controller.newSession(),
              }),
            ),
            React.createElement(
              'div',
              { style: styles.hintRow },
              translate('newSessionHint', { keys: newSessionKeys }),
              ' · ',
              translate('backHint'),
            ),
          )
        : React.createElement(
            'div',
            { style: styles.inputRow },
            React.createElement(SearchIcon),
            React.createElement('input', {
              ref: inputRef,
              value: snapshot.query,
              placeholder: translate('placeholder'),
              'aria-label': translate('ariaLabel'),
              autoComplete: 'off',
              spellCheck: false,
              style: styles.input,
              onChange: event => controller.setQuery(event.target.value),
            }),
            React.createElement('span', { style: styles.hint }, '↵'),
          )

      const message = inSessions
        ? null
        : snapshot.status === 'loading'
          ? translate('loading')
          : snapshot.status === 'error'
            ? translate('failed')
            : snapshot.entries.length === 0
              ? translate(snapshot.total === 0 ? 'empty' : 'noMatch')
              : null

      const body =
        message !== null
          ? React.createElement('div', { style: styles.message }, message)
          : inSessions
            ? snapshot.sessions.map((row, index) => {
                const tone = sessionTone(sessionStatuses.get(row.sessionId), row.running, row.lastTurnFailed)
                return React.createElement(
                  'div',
                  {
                    key: row.sessionId,
                    role: 'option',
                    'aria-selected': index === snapshot.selected,
                    style: styles.row(index === snapshot.selected),
                    onMouseEnter: () => controller.hover(index),
                    onClick: () => {
                      controller.select(index)
                      controller.activate()
                    },
                    ref: node => {
                      itemRefs.current[index] = node
                    },
                  },
                  React.createElement(
                    'div',
                    { style: styles.text },
                    React.createElement(
                      'div',
                      { style: styles.title },
                      tone === undefined
                        ? null
                        : React.createElement(SessionStatusMarker, {
                            tone,
                            label: translate(SESSION_TONE_LABELS[tone]),
                          }),
                      row.title,
                    ),
                  ),
                  row.isCurrent ? React.createElement('span', { style: styles.badge }, translate('current')) : null,
                )
              })
            : snapshot.entries.map((entry, index) =>
                React.createElement(
                  'div',
                  {
                    key: entry.row.workspaceId,
                    role: 'option',
                    'aria-selected': index === snapshot.selected,
                    style: styles.row(index === snapshot.selected),
                    onMouseEnter: () => controller.hover(index),
                    onClick: () => {
                      controller.select(index)
                      controller.activate()
                    },
                    ref: node => {
                      itemRefs.current[index] = node
                    },
                  },
                  React.createElement(
                    'div',
                    { style: styles.text },
                    React.createElement(
                      'div',
                      { style: styles.title },
                      highlighted(entry.row.title, entry.title, 'title'),
                    ),
                    React.createElement('div', { style: styles.path }, highlighted(entry.row.path, entry.path, 'path')),
                  ),
                  entry.row.isCurrent
                    ? React.createElement('span', { style: styles.badge }, translate('current'))
                    : null,
                  React.createElement('span', { style: styles.count }, String(entry.row.sessionCount)),
                ),
              )

      const pagination =
        message === null && snapshot.itemCount > 0 && snapshot.pageCount > 0
          ? React.createElement(
              'div',
              { style: styles.footer, 'data-mint-pagination': '', role: 'status', 'aria-live': 'polite' },
              translate('pagination', {
                current: snapshot.page,
                total: snapshot.pageCount,
                totalItems: snapshot.itemCount,
              }),
            )
          : null

      return React.createElement(
        'div',
        {
          [paletteMarker]: '',
          role: 'dialog',
          'aria-label': translate('ariaLabel'),
          tabIndex: -1,
          ref: cardRef,
          style: styles.card,
          onKeyDown,
        },
        React.createElement('style', null, SPINNER_CSS),
        head,
        React.createElement('div', { role: 'listbox', style: styles.list }, body),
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
        'uiSession.sessionStatus',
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
