/**
 * Client half of @konata9/dsh-mint.
 *
 * Opt/Alt + M opens a small Spotlight-style panel that filters Workspaces and
 * switches to the most recently updated session of the selected one. No
 * Harness Client package is imported as a module: React comes from the
 * browser module table and everything else goes through cordis services
 * (`ctx.workspaces`, `ctx.sessions`, `ctx.uiWorkspace`, `ctx.shortcuts`,
 * `ctx.slots`, `ctx.locale`).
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
    const MOUSE_ENTER_SUPPRESS_MS = 200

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
     * Project the Workspace and Session snapshots into the panel's rows.
     * `targetSessionId` is the most recently updated unarchived session, which
     * is what Enter opens; a workspace without one falls back to DSH's own
     * "open this workspace" navigation.
     */
    function deriveRows(workspaceSnapshot, sessionSnapshot) {
      const items = (workspaceSnapshot && workspaceSnapshot.items) || []
      const archived = new Set((workspaceSnapshot && workspaceSnapshot.archivedSessionIds) || [])
      const byId = (sessionSnapshot && sessionSnapshot.byId) || {}
      const mainSessionId = mainSessionIdOf(sessionSnapshot)
      return items.map(item => {
        let latestUpdatedAt = Number.NEGATIVE_INFINITY
        let targetSessionId
        let sessionCount = 0
        for (const sessionId of item.sessionIds || []) {
          const session = byId[sessionId]
          if (session === undefined || archived.has(sessionId)) continue
          sessionCount += 1
          if (session.updatedAt > latestUpdatedAt) {
            latestUpdatedAt = session.updatedAt
            targetSessionId = sessionId
          }
        }
        if (targetSessionId === undefined) latestUpdatedAt = Date.parse(item.createdAt) || 0
        return {
          workspaceId: item.workspaceId,
          title: item.title,
          path: item.path,
          sessionCount,
          latestUpdatedAt,
          targetSessionId,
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
     * The panel's state machine: visibility, query, selection and switching.
     * The React view only renders snapshots of it.
     */
    function createPaletteController(ctx) {
      const listeners = new Set()
      let state = { open: false, query: '', selected: 0, status: 'ready' }
      let rows = []
      let ranked = []
      let snapshot = { open: false, query: '', selected: 0, entries: [], status: 'ready', total: 0 }
      let lastKeyboardNavAt = 0
      let switching = false
      let restoreFocusTo = null
      let stopWorkspaces
      let stopSessions
      let outsideHandler

      const publish = () => {
        snapshot = {
          open: state.open,
          query: state.query,
          selected: state.selected,
          entries: ranked,
          status: state.status,
          total: rows.length,
        }
        for (const listener of [...listeners]) listener()
      }

      const refresh = () => {
        const workspaces = ctx.workspaces.list.getSnapshot()
        const sessions = ctx.sessions.list.getSnapshot()
        rows = deriveRows(workspaces, sessions)
        ranked = rankRows(rows, state.query)
        state.status = readStatus(workspaces)
        if (state.selected >= ranked.length) state.selected = Math.max(0, ranked.length - 1)
        publish()
      }

      const watch = () => {
        const stop = (source, listener) => {
          try {
            const off = source.subscribe(listener)
            return typeof off === 'function' ? off : () => {}
          } catch (error) {
            console.warn('[mint] workspace list subscription failed:', error)
            return () => {}
          }
        }
        stopWorkspaces = stop(ctx.workspaces.list, refresh)
        stopSessions = stop(ctx.sessions.list, refresh)
      }

      const unwatch = () => {
        if (stopWorkspaces) stopWorkspaces()
        if (stopSessions) stopSessions()
        stopWorkspaces = undefined
        stopSessions = undefined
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
        state = { open: true, query: '', selected: 0, status: state.status }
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

      const setQuery = value => {
        if (value === state.query) return
        state = { ...state, query: value, selected: 0 }
        refresh()
      }

      /** One keyboard step; the ends do not wrap around. */
      const move = delta => {
        const next = state.selected + delta
        if (next < 0 || next >= ranked.length) return false
        state = { ...state, selected: next }
        lastKeyboardNavAt = Date.now()
        publish()
        return true
      }

      const select = index => {
        if (index < 0 || index >= ranked.length || index === state.selected) return
        state = { ...state, selected: index }
        publish()
      }

      /** Pointer selection, ignored right after a keyboard step so scrolling cannot steal it. */
      const hover = index => {
        if (Date.now() - lastKeyboardNavAt < MOUSE_ENTER_SUPPRESS_MS) return
        select(index)
      }

      /** Switch to the selected workspace and close the panel. */
      const activate = async () => {
        if (!state.open || switching || state.status !== 'ready') return
        const entry = ranked[state.selected]
        if (entry === undefined) return
        const row = entry.row
        switching = true
        close({ restoreFocus: false })
        try {
          if (row.targetSessionId !== undefined) ctx.uiWorkspace.openSession(row.targetSessionId)
          else await ctx.uiWorkspace.openWorkspace(row.workspaceId)
        } catch (error) {
          console.warn('[mint] workspace switch failed:', error)
        } finally {
          switching = false
        }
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
        activate,
      }
    }

    const styles = {
      card: {
        position: 'fixed',
        top: '15vh',
        left: '50%',
        transform: 'translateX(-50%)',
        width: 'min(560px, 92vw)',
        maxHeight: '60vh',
        display: 'flex',
        flexDirection: 'column',
        boxSizing: 'border-box',
        pointerEvents: 'auto',
        overflow: 'hidden',
        background: 'var(--dsw-alias-bg-layer-2)',
        border: '1px solid var(--dsw-alias-border-l2)',
        borderRadius: 'var(--dsw-radius-panel)',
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
        borderRadius: 'var(--dsw-radius-sm)',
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
      badge: {
        flex: '0 0 auto',
        padding: '1px 6px',
        borderRadius: 'var(--dsw-radius-sm)',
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

    /** Subscribe one component to the controller's snapshots. */
    function useController(controller) {
      const [snapshot, setSnapshot] = React.useState(() => controller.getSnapshot())
      React.useEffect(() => controller.subscribe(() => setSnapshot(controller.getSnapshot())), [])
      return snapshot
    }

    function MintPalette({ controller, translate }) {
      const snapshot = useController(controller)
      const inputRef = React.useRef(null)
      const itemRefs = React.useRef([])

      React.useEffect(() => {
        if (!snapshot.open) return undefined
        const focus = () => {
          const node = inputRef.current
          if (node && typeof node.focus === 'function') node.focus()
        }
        if (typeof requestAnimationFrame === 'function') {
          const handle = requestAnimationFrame(focus)
          return () => cancelAnimationFrame(handle)
        }
        const handle = setTimeout(focus, 0)
        return () => clearTimeout(handle)
      }, [snapshot.open])

      React.useEffect(() => {
        if (!snapshot.open) return
        const node = itemRefs.current[snapshot.selected]
        if (node && typeof node.scrollIntoView === 'function')
          node.scrollIntoView({ block: 'nearest', inline: 'nearest' })
      }, [snapshot.open, snapshot.selected, snapshot.query])

      if (!snapshot.open) return null

      const onKeyDown = event => {
        const key = event.key
        if (key === 'ArrowDown') {
          event.preventDefault()
          controller.move(1)
        } else if (key === 'ArrowUp') {
          event.preventDefault()
          controller.move(-1)
        } else if (key === 'Enter') {
          event.preventDefault()
          void controller.activate()
        } else if (key === 'Escape') {
          event.preventDefault()
          controller.close()
        } else {
          return
        }
        event.stopPropagation()
      }

      const message =
        snapshot.status === 'loading'
          ? translate('loading')
          : snapshot.status === 'error'
            ? translate('failed')
            : snapshot.entries.length === 0
              ? translate(snapshot.total === 0 ? 'empty' : 'noMatch')
              : null

      const body =
        message === null
          ? snapshot.entries.map((entry, index) =>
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
                    void controller.activate()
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
                entry.row.isCurrent ? React.createElement('span', { style: styles.badge }, translate('current')) : null,
                React.createElement('span', { style: styles.count }, String(entry.row.sessionCount)),
              ),
            )
          : React.createElement('div', { style: styles.message }, message)

      return React.createElement(
        'div',
        {
          [paletteMarker]: '',
          role: 'dialog',
          'aria-label': translate('ariaLabel'),
          style: styles.card,
          onKeyDown,
        },
        React.createElement(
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
        ),
        React.createElement('div', { role: 'listbox', style: styles.list }, body),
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

    return {
      inject: ['locale', 'shortcuts', 'slots', 'sessions', 'workspaces', 'uiWorkspace'],
      apply(ctx) {
        const t = ctx.locale.bind(namespace)
        const controller = createPaletteController(ctx)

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
                  inject: () => ({ controller, translate: t }),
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
