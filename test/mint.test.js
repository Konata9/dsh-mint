/**
 * Unit tests for the mint workspace switcher. Loads client.js with a stubbed
 * module loader, then drives the registered command and the palette controller
 * against fake services: the workspace and session lists, the workspace
 * navigation, the shortcut registry and the slot registry. No browser, no
 * Harness packages.
 */
import { test, beforeEach } from 'node:test'
import assert from 'node:assert/strict'
import { pathToFileURL } from 'node:url'

let captured = null
globalThis.window = {
  __ModuleLoader__: {
    load(registration) {
      captured = registration
    },
  },
}

const fakeReact = {
  createElement: (type, props, ...children) => ({ type, props, children }),
  useState: initial => [typeof initial === 'function' ? initial() : initial, () => {}],
  useEffect: () => {},
  useRef: initial => ({ current: initial }),
  // Tests re-render explicitly, so the hook only reads the current snapshot.
  useSyncExternalStore: (_subscribe, getSnapshot) => getSnapshot(),
}

const documentListeners = new Map()
globalThis.document = {
  activeElement: null,
  addEventListener(type, handler) {
    documentListeners.set(type, [...(documentListeners.get(type) ?? []), handler])
  },
  removeEventListener(type, handler) {
    documentListeners.set(
      type,
      (documentListeners.get(type) ?? []).filter(entry => entry !== handler),
    )
  },
}

await import(pathToFileURL(new URL('../client.js', import.meta.url).pathname).href)
const plugin = captured.factory(() => fakeReact)

assert.deepEqual(plugin.inject, [
  'locale',
  'shortcuts',
  'slots',
  'sessions',
  'workspaces',
  'uiWorkspace',
  'uiSession',
  'uiSession:sessionStatus',
])

beforeEach(() => {
  documentListeners.clear()
  globalThis.document.activeElement = null
})

/** Let pending microtasks, timers and focus restores settle. */
async function flush() {
  for (let index = 0; index < 4; index += 1) {
    await new Promise(resolve => setTimeout(resolve, 0))
    await new Promise(resolve => setImmediate(resolve))
  }
}

const workspace = (workspaceId, title, path, sessionIds, createdAt = '2026-01-01T00:00:00.000Z') => ({
  workspaceId,
  title,
  path,
  sessionIds,
  createdAt,
})

/** Epoch milliseconds of one ISO date; session and workspace times are compared directly. */
const at = iso => Date.parse(iso)

const session = (id, updatedAt, extra = {}) => ({
  id,
  updatedAt,
  displayTitle: `Session ${id}`,
  running: false,
  blank: false,
  retainedBy: {},
  ...extra,
})

/**
 * Build one fake Client context and apply the plugin to it.
 * @param options - workspace rows, session rows, list state and failure switches.
 * @returns the controller, the fake services and everything the plugin registered.
 */
function createHarness(options = {}) {
  const workspaces = {
    items: options.items ?? [],
    archivedSessionIds: options.archived ?? [],
    state: options.state ?? 'idle',
    phase: options.phase ?? 'ready',
    error: null,
  }
  const sessions = { byId: options.sessions ?? {} }
  const sessionStatuses = options.sessionStatuses ?? new Map()
  const readingState = {
    items: options.reading ?? {},
    listeners: new Set(),
    getSnapshot() {
      return { items: this.items, ready: true }
    },
    subscribe(listener) {
      this.listeners.add(listener)
      return () => this.listeners.delete(listener)
    },
    set(items) {
      this.items = items
      for (const listener of [...this.listeners]) listener()
    },
  }
  const listeners = { workspaces: new Set(), sessions: new Set() }
  const opened = []
  const commands = []
  const registrations = []
  const subscribeFails = options.subscribeFails === true
  const ctx = {
    locale: {
      bind: () => (key, params) => (params === undefined ? key : `${key}:${JSON.stringify(params)}`),
      register: () => () => {},
    },
    shortcuts: {
      register(command) {
        if (options.rejectDefaults === true && Object.keys(command.defaults).length > 0) {
          throw new Error('Conflicting shortcut defaults')
        }
        commands.push(command)
        return () => {
          commands.splice(commands.indexOf(command), 1)
        }
      },
      describeBinding: binding => {
        if (options.describeBinding !== undefined) return options.describeBinding(binding)
        return (
          options.describe ?? {
            binding,
            keys: binding.modifiers.includes('alt') ? ['⌥', 'M'] : ['⌘', 'Enter'],
            issue: null,
            conflicts: [],
          }
        )
      },
    },
    slots: {
      inject: (_name, callback) => {
        callback()
        return () => {}
      },
      register: (registerOptions, component) => {
        registrations.push({ options: registerOptions, component })
        return () => {}
      },
    },
    sessions: {
      list: {
        getSnapshot: () => sessions,
        subscribe: listener => {
          if (subscribeFails) throw new Error('session list unavailable')
          listeners.sessions.add(listener)
          return () => listeners.sessions.delete(listener)
        },
      },
    },
    uiSession: { sessionStatus: options.noReading === true ? {} : { reading: { state: readingState } } },
    workspaces: {
      list: {
        getSnapshot: () => workspaces,
        subscribe: listener => {
          if (subscribeFails) throw new Error('workspace list unavailable')
          listeners.workspaces.add(listener)
          return () => listeners.workspaces.delete(listener)
        },
      },
    },
    uiWorkspace: {
      openSession: id => {
        opened.push({ kind: 'session', id })
      },
      startSession: id => {
        if (options.startSessionFails === true) throw new Error('workspace create refused')
        opened.push({ kind: 'new-session', id })
      },
    },
    effect(callback) {
      const dispose = callback()
      return () => {
        if (typeof dispose === 'function') dispose()
      }
    },
  }
  plugin.apply(ctx)
  const injected = registrations[0].options.inject()
  return {
    controller: injected.controller,
    newSessionKeys: injected.newSessionKeys,
    workspaces,
    sessions,
    sessionStatuses,
    readingState,
    listeners,
    opened,
    commands,
    registrations,
  }
}

const ids = controller => controller.getSnapshot().entries.map(entry => entry.row.workspaceId)
const sessionIds = controller => controller.getSnapshot().sessions.map(row => row.sessionId)

test('registers one Desktop-only Alt+M command that toggles the panel', () => {
  const { commands, controller, registrations } = createHarness({
    items: [workspace('w1', 'mint', '/repo/mint', ['s1'])],
    sessions: { s1: session('s1', at('2026-02-01T00:00:00.000Z')) },
  })

  assert.equal(commands.length, 1)
  const command = commands[0]
  assert.equal(command.id, 'konata9.mint.toggle')
  assert.deepEqual(Object.keys(command.defaults).sort(), ['desktop:linux', 'desktop:macos', 'desktop:windows'])
  for (const binding of Object.values(command.defaults)) {
    assert.deepEqual(binding, { code: 'KeyM', modifiers: ['alt'] })
  }
  assert.deepEqual(command.regions, ['page', 'editable'])
  assert.deepEqual(command.modals, [])

  assert.equal(registrations[0].options.name, 'shell.overlay')
  assert.equal(registrations[0].options.id, 'konata9-mint.palette')

  assert.equal(controller.getSnapshot().open, false)
  const resolution = command.resolve({ region: 'editable', modal: null, target: null })
  assert.equal(resolution.status, 'handled')
  resolution.run()
  assert.equal(controller.getSnapshot().open, true)
  resolution.run()
  assert.equal(controller.getSnapshot().open, false)
})

test('keeps a bindable command when the default binding is rejected', () => {
  const { commands } = createHarness({ rejectDefaults: true })
  assert.equal(commands.length, 1)
  assert.deepEqual(commands[0].defaults, {})
})

test('warns when the default binding is unavailable', t => {
  const warn = t.mock.method(console, 'warn', () => {})
  createHarness({ describe: { binding: {}, keys: ['⌥', 'M'], issue: 'reserved', conflicts: [] } })
  assert.equal(warn.mock.callCount(), 1)
  assert.match(String(warn.mock.calls[0].arguments[0]), /Opt\/Alt\+M is unavailable \(reserved\)/)

  createHarness({ describe: { binding: {}, keys: ['⌥', 'M'], issue: null, conflicts: ['other.command'] } })
  assert.equal(warn.mock.callCount(), 2)
  assert.match(String(warn.mock.calls[1].arguments[0]), /other\.command/)
})

test('falls back to a generic keycap when the binding lookup fails', t => {
  const warn = t.mock.method(console, 'warn', () => {})
  const { commands, newSessionKeys } = createHarness({
    describeBinding: () => {
      throw new Error('no runtime')
    },
  })
  assert.equal(newSessionKeys, 'Cmd/Ctrl')
  assert.equal(commands.length, 1)
  // The keycap lookup and the binding check both report the failure.
  assert.equal(warn.mock.callCount(), 2)
  assert.match(String(warn.mock.calls[0].arguments[0]), /keycap lookup failed/)
  assert.match(String(warn.mock.calls[1].arguments[0]), /shortcut binding check failed/)
})

test('an empty query lists workspaces by most recent session', () => {
  const { controller } = createHarness({
    items: [
      workspace('w1', 'one', '/one', ['s1']),
      workspace('w2', 'two', '/two', ['s2']),
      workspace('w3', 'three', '/three', [], '2026-02-15T00:00:00.000Z'),
    ],
    sessions: {
      s1: session('s1', at('2026-02-01T00:00:00.000Z')),
      s2: session('s2', at('2026-03-01T00:00:00.000Z')),
    },
  })

  controller.open()
  // w3 has no session, so its own creation date ranks it between w2 and w1.
  assert.deepEqual(ids(controller), ['w2', 'w3', 'w1'])
})

test('ranks a title prefix above a title substring above a path substring', () => {
  const { controller } = createHarness({
    items: [
      workspace('wC', 'other', '/x/mint', ['s1']),
      workspace('wB', 'the mint project', '/b', ['s2']),
      workspace('wA', 'mint', '/a', ['s3']),
    ],
    sessions: {
      s1: session('s1', at('2026-02-01T00:00:00.000Z')),
      s2: session('s2', at('2026-02-02T00:00:00.000Z')),
      s3: session('s3', at('2026-02-03T00:00:00.000Z')),
    },
  })

  controller.open()
  controller.setQuery('mint')
  assert.deepEqual(ids(controller), ['wA', 'wB', 'wC'])
})

test('matches substrings only and requires every token', () => {
  const { controller } = createHarness({
    items: [
      workspace('wScattered', 'my-workspace', '/d', ['s1']),
      workspace('wPath', 'other', '/x/mw', ['s2']),
      workspace('wBoth', 'alpha beta', '/e', ['s3']),
      workspace('wHalf', 'alpha gamma', '/f', ['s4']),
    ],
    sessions: {
      s1: session('s1', at('2026-02-01T00:00:00.000Z')),
      s2: session('s2', at('2026-02-02T00:00:00.000Z')),
      s3: session('s3', at('2026-02-03T00:00:00.000Z')),
      s4: session('s4', at('2026-02-04T00:00:00.000Z')),
    },
  })

  controller.open()
  // "mw" is a substring of the path only; scattered letters in a title do not match.
  controller.setQuery('mw')
  assert.deepEqual(ids(controller), ['wPath'])

  controller.setQuery('alpha beta')
  assert.deepEqual(ids(controller), ['wBoth'])

  controller.setQuery('nothing here')
  assert.deepEqual(ids(controller), [])
  assert.equal(controller.getSnapshot().total, 4)
})

test('counts only the sessions DSH lists for a workspace', () => {
  const { controller } = createHarness({
    items: [workspace('w1', 'one', '/one', ['s1', 's2', 's3', 's4', 's5', 's6', 'missing'])],
    sessions: {
      s1: session('s1', at('2026-02-01T00:00:00.000Z')),
      s2: session('s2', at('2026-02-02T00:00:00.000Z'), { retainedBy: { mainView: 1 } }),
      s3: session('s3', at('2026-02-03T00:00:00.000Z')),
      s4: session('s4', at('2026-02-04T00:00:00.000Z'), { blank: true }),
      s5: session('s5', at('2026-02-05T00:00:00.000Z'), { origin: 'subagent' }),
      s6: session('s6', at('2026-02-06T00:00:00.000Z'), { origin: 'side' }),
    },
    archived: ['s3'],
  })

  controller.open()
  const [entry] = controller.getSnapshot().entries
  assert.equal(entry.row.isCurrent, true)
  assert.equal(entry.row.sessionCount, 2)
  assert.equal(entry.row.latestUpdatedAt, at('2026-02-02T00:00:00.000Z'))
})

test('a workspace without listed sessions starts a new session and closes', async () => {
  const { controller, opened } = createHarness({
    items: [
      workspace('wEmpty', 'empty', '/empty', []),
      workspace('wHidden', 'hidden', '/hidden', ['s1', 's2', 's3', 's4', 'missing']),
    ],
    sessions: {
      s1: session('s1', at('2026-02-01T00:00:00.000Z'), { blank: true }),
      s2: session('s2', at('2026-02-02T00:00:00.000Z'), { origin: 'subagent' }),
      s3: session('s3', at('2026-02-03T00:00:00.000Z'), { origin: 'side' }),
      s4: session('s4', at('2026-02-04T00:00:00.000Z')),
    },
    archived: ['s4'],
  })
  const focused = {
    isConnected: true,
    count: 0,
    focus() {
      this.count += 1
    },
  }
  globalThis.document.activeElement = focused

  controller.open()
  controller.activateAt(0)
  await flush()

  assert.deepEqual(opened, [{ kind: 'new-session', id: 'wEmpty' }])
  assert.equal(controller.getSnapshot().open, false)
  assert.equal(focused.count, 0)

  controller.open()
  controller.activateAt(1)
  assert.deepEqual(opened, [
    { kind: 'new-session', id: 'wEmpty' },
    { kind: 'new-session', id: 'wHidden' },
  ])
})

test('a refused new session is reported without reopening the panel', async () => {
  const { controller, opened } = createHarness({
    items: [workspace('w1', 'one', '/one', [])],
    startSessionFails: true,
  })

  controller.open()
  controller.activate()
  await flush()

  assert.deepEqual(opened, [])
  assert.equal(controller.getSnapshot().open, false)
})

test('a workspace with sessions opens its session list without navigating', () => {
  const { controller, opened } = createHarness({
    items: [workspace('w1', 'one', '/one', ['s1', 's2', 's3'])],
    sessions: {
      s1: session('s1', at('2026-02-01T00:00:00.000Z')),
      s2: session('s2', at('2026-02-03T00:00:00.000Z'), { retainedBy: { mainView: 1 }, running: true }),
      s3: session('s3', at('2026-02-02T00:00:00.000Z')),
    },
  })

  controller.open()
  controller.activate()

  const snapshot = controller.getSnapshot()
  assert.deepEqual(opened, [])
  assert.equal(snapshot.open, true)
  assert.equal(snapshot.view, 'sessions')
  assert.deepEqual(snapshot.workspace, { workspaceId: 'w1', title: 'one', path: '/one' })
  // Newest first.
  assert.deepEqual(sessionIds(controller), ['s2', 's3', 's1'])
  assert.equal(snapshot.sessions[0].isCurrent, true)
  assert.equal(snapshot.sessions[0].running, true)
  assert.equal(snapshot.sessions[0].title, 'Session s2')
  assert.equal(snapshot.selected, 0)
})

test('the session list opens the selected session and closes', async () => {
  const { controller, opened } = createHarness({
    items: [workspace('w1', 'one', '/one', ['s1', 's2'])],
    sessions: {
      s1: session('s1', at('2026-02-01T00:00:00.000Z')),
      s2: session('s2', at('2026-02-02T00:00:00.000Z')),
    },
  })
  const focused = {
    isConnected: true,
    count: 0,
    focus() {
      this.count += 1
    },
  }
  globalThis.document.activeElement = focused

  controller.open()
  controller.activate()
  // s2 is the newest, so it is first; one step down selects the older s1.
  controller.move(1)
  controller.activate()
  await flush()

  assert.deepEqual(opened, [{ kind: 'session', id: 's1' }])
  assert.equal(controller.getSnapshot().open, false)
  assert.equal(focused.count, 0)
})

test('the session list starts a new session in its workspace', () => {
  const { controller, opened, newSessionKeys } = createHarness({
    items: [workspace('w1', 'one', '/one', ['s1']), workspace('w2', 'two', '/two', ['s2'])],
    sessions: {
      s1: session('s1', at('2026-02-01T00:00:00.000Z')),
      s2: session('s2', at('2026-02-02T00:00:00.000Z')),
    },
  })

  assert.equal(newSessionKeys, '⌘')

  controller.open()
  // The action belongs to the session list only.
  controller.newSession()
  assert.deepEqual(opened, [])

  controller.activate()
  controller.newSession()

  // w2 has the newest session, so it is the first row.
  assert.deepEqual(opened, [{ kind: 'new-session', id: 'w2' }])
  assert.equal(controller.getSnapshot().open, false)
})

test('going back keeps the query and selects the workspace that was entered', () => {
  const { controller } = createHarness({
    items: [
      workspace('w1', 'alpha', '/one', ['s1']),
      workspace('w2', 'beta', '/two', ['s2']),
      workspace('w3', 'alpha two', '/three', ['s3']),
    ],
    sessions: {
      s1: session('s1', at('2026-02-01T00:00:00.000Z')),
      s2: session('s2', at('2026-02-02T00:00:00.000Z')),
      s3: session('s3', at('2026-02-03T00:00:00.000Z')),
    },
  })

  controller.open()
  controller.setQuery('alpha')
  controller.move(1)
  controller.activate()
  assert.equal(controller.getSnapshot().view, 'sessions')

  controller.back()
  const snapshot = controller.getSnapshot()
  assert.equal(snapshot.view, 'workspaces')
  assert.equal(snapshot.query, 'alpha')
  assert.deepEqual(ids(controller), ['w3', 'w1'])
  // The query matched w1 (moved onto) and w3; going back selects the one that was entered.
  assert.equal(snapshot.selected, 1)
  assert.deepEqual(snapshot.sessions, [])

  // The workspace level still closes on its own Escape.
  controller.close()
  assert.equal(controller.getSnapshot().open, false)
})

test('arrow keys do not wrap around in either level and each list filters its own query', () => {
  const { controller } = createHarness({
    items: [workspace('w1', 'one', '/one', ['s1']), workspace('w2', 'two', '/two', ['s2'])],
    sessions: {
      s1: session('s1', at('2026-02-02T00:00:00.000Z'), { displayTitle: 'first' }),
      s2: session('s2', at('2026-02-01T00:00:00.000Z')),
    },
  })

  controller.open()
  assert.equal(controller.getSnapshot().selected, 0)
  assert.equal(controller.move(-1), false)
  assert.equal(controller.move(1), true)
  assert.equal(controller.getSnapshot().selected, 1)
  assert.equal(controller.move(1), false)
  assert.equal(controller.getSnapshot().selected, 1)

  controller.setQuery('one')
  assert.equal(controller.getSnapshot().selected, 0)
  assert.deepEqual(ids(controller), ['w1'])

  controller.activate()
  assert.equal(controller.getSnapshot().view, 'sessions')
  assert.equal(controller.move(-1), false)
  assert.equal(controller.getSnapshot().selected, 0)
  assert.deepEqual(sessionIds(controller), ['s1'])
  // Each level owns its query; editing sessions never changes the workspace filter.
  controller.setQuery('two')
  assert.equal(controller.getSnapshot().query, 'one')
  assert.equal(controller.getSnapshot().sessionQuery, 'two')
  assert.deepEqual(sessionIds(controller), [])
})

test('the session list filters titles with the same ranked token matching', () => {
  const { controller } = createHarness({
    items: [workspace('w1', 'one', '/one', ['s1', 's2', 's3', 's4', 's5'])],
    sessions: {
      s1: session('s1', at('2026-02-01T00:00:00.000Z'), { displayTitle: 'mint old' }),
      s2: session('s2', at('2026-02-04T00:00:00.000Z'), { displayTitle: 'mint new' }),
      s3: session('s3', at('2026-02-03T00:00:00.000Z'), { displayTitle: 'the mint middle' }),
      s4: session('s4', at('2026-02-05T00:00:00.000Z'), { displayTitle: 'other talk' }),
      s5: session('s5', at('2026-02-02T00:00:00.000Z'), { displayTitle: 'MINT older again' }),
    },
  })

  controller.open()
  controller.activate()
  assert.deepEqual(sessionIds(controller), ['s4', 's2', 's3', 's5', 's1'])

  controller.setQuery('MINT')
  // Prefixes outrank substrings; equal scores keep the most recently updated first.
  assert.deepEqual(sessionIds(controller), ['s2', 's5', 's1', 's3'])

  controller.setQuery('mint middle')
  assert.deepEqual(sessionIds(controller), ['s3'])

  controller.setQuery('mn')
  assert.deepEqual(sessionIds(controller), [])
  assert.equal(controller.getSnapshot().itemCount, 0)
  assert.equal(controller.getSnapshot().sessionTotal, 5)
})

test('session search is independent of the workspace query and resets on entry', () => {
  const { controller } = createHarness({
    items: [workspace('w1', 'alpha one', '/one', ['s1', 's2']), workspace('w2', 'beta two', '/two', ['s3'])],
    sessions: {
      s1: session('s1', at('2026-02-01T00:00:00.000Z'), { displayTitle: 'session alpha' }),
      s2: session('s2', at('2026-02-04T00:00:00.000Z'), { displayTitle: 'beta talk' }),
      s3: session('s3', at('2026-02-03T00:00:00.000Z'), { displayTitle: 'alpha again' }),
    },
  })

  controller.open()
  controller.setQuery('alpha')
  assert.deepEqual(ids(controller), ['w1'])
  controller.activate()

  let snapshot = controller.getSnapshot()
  assert.equal(snapshot.view, 'sessions')
  assert.equal(snapshot.query, 'alpha')
  assert.equal(snapshot.sessionQuery, '')
  assert.deepEqual(sessionIds(controller), ['s2', 's1'])

  controller.setQuery('beta')
  snapshot = controller.getSnapshot()
  assert.equal(snapshot.query, 'alpha')
  assert.equal(snapshot.sessionQuery, 'beta')
  assert.deepEqual(sessionIds(controller), ['s2'])

  controller.back()
  snapshot = controller.getSnapshot()
  assert.equal(snapshot.view, 'workspaces')
  assert.equal(snapshot.query, 'alpha')
  assert.equal(snapshot.sessionQuery, '')
  assert.deepEqual(ids(controller), ['w1'])
  assert.equal(snapshot.selected, 0)

  // Re-entering a Workspace starts with an unfiltered session list.
  controller.activate()
  assert.equal(controller.getSnapshot().sessionQuery, '')
  assert.deepEqual(sessionIds(controller), ['s2', 's1'])
  controller.setQuery('alpha')
  assert.deepEqual(sessionIds(controller), ['s1'])

  // Opening the panel again also clears the session query.
  controller.close()
  controller.open()
  assert.equal(controller.getSnapshot().sessionQuery, '')
  controller.activate()
  assert.equal(controller.getSnapshot().sessionQuery, '')
  assert.deepEqual(sessionIds(controller), ['s2', 's1'])
})

test('session search stays in the session list when nothing matches', () => {
  const harness = createHarness({
    items: [workspace('w1', 'one', '/one', ['s1'])],
    sessions: { s1: session('s1', at('2026-02-01T00:00:00.000Z'), { displayTitle: 'Only talk' }) },
  })
  const { controller, opened } = harness
  controller.open()
  controller.activate()
  controller.setQuery('zzz')

  const snapshot = controller.getSnapshot()
  assert.equal(snapshot.view, 'sessions')
  assert.equal(snapshot.sessionQuery, 'zzz')
  assert.equal(snapshot.itemCount, 0)
  assert.equal(snapshot.sessionTotal, 1)
  assert.equal(snapshot.pageCount, 0)
  assert.deepEqual(sessionIds(controller), [])
  assert.equal(hasFooter(harness), false)

  const tree = renderPalette(harness)
  assert.equal(textOf(tree).includes('noMatchSessions'), true)
  assert.equal(optionRows(tree).length, 0)
  const message = findAll(tree, 'div').find(node => node.props.role === 'status' && textOf(node) === 'noMatchSessions')
  assert.notEqual(message, undefined)
  assert.equal(message.props.role, 'status')
  assert.equal(message.props['aria-live'], 'polite')
  const inputs = findAll(tree, 'input')
  assert.equal(inputs.length, 1)
  assert.equal(inputs[0].props.value, 'zzz')
  assert.equal(inputs[0].props.placeholder, 'sessionPlaceholder')
  assert.equal(inputs[0].props['aria-label'], 'sessionAriaLabel')
  const buttons = findAll(tree, 'button')
  assert.equal(buttons.length, 1)
  assert.equal(textOf(buttons[0]), '+ newSession')

  controller.activate()
  assert.deepEqual(opened, [])
  controller.newSession()
  assert.deepEqual(opened, [{ kind: 'new-session', id: 'w1' }])
})

test('session search follows live title and list updates while open', () => {
  const { controller, workspaces, sessions, listeners } = createHarness({
    items: [workspace('w1', 'one', '/one', ['s1', 's2', 's3'])],
    sessions: {
      s1: session('s1', at('2026-02-01T00:00:00.000Z'), { displayTitle: 'alpha one' }),
      s2: session('s2', at('2026-02-03T00:00:00.000Z'), { displayTitle: 'alpha two' }),
      s3: session('s3', at('2026-02-02T00:00:00.000Z'), { displayTitle: 'beta three' }),
    },
  })

  controller.open()
  controller.activate()
  controller.setQuery('alpha')
  assert.deepEqual(sessionIds(controller), ['s2', 's1'])

  sessions.byId.s2.displayTitle = 'gamma two'
  for (const listener of listeners.sessions) listener()
  assert.deepEqual(sessionIds(controller), ['s1'])

  workspaces.archivedSessionIds = ['s1']
  for (const listener of listeners.workspaces) listener()
  let snapshot = controller.getSnapshot()
  assert.equal(snapshot.view, 'sessions')
  assert.equal(snapshot.sessionQuery, 'alpha')
  assert.equal(snapshot.itemCount, 0)
  assert.equal(snapshot.sessionTotal, 2)

  sessions.byId.s3.displayTitle = 'alpha three'
  for (const listener of listeners.sessions) listener()
  snapshot = controller.getSnapshot()
  assert.equal(snapshot.view, 'sessions')
  assert.deepEqual(sessionIds(controller), ['s3'])
})

test('pointer selection is ignored right after a keyboard step', t => {
  t.mock.timers.enable({ apis: ['Date'] })
  const { controller } = createHarness({
    items: [workspace('w1', 'one', '/one', ['s1']), workspace('w2', 'two', '/two', ['s2'])],
    sessions: {
      s1: session('s1', at('2026-02-02T00:00:00.000Z')),
      s2: session('s2', at('2026-02-01T00:00:00.000Z')),
    },
  })

  controller.open()
  controller.move(1)
  controller.hover(0)
  assert.equal(controller.getSnapshot().selected, 1)

  t.mock.timers.tick(220)
  controller.hover(0)
  assert.equal(controller.getSnapshot().selected, 0)
})

test('closing restores the focus the panel took, and a click outside closes it', async () => {
  const { controller } = createHarness({
    items: [workspace('w1', 'one', '/one', ['s1'])],
    sessions: { s1: session('s1', at('2026-02-01T00:00:00.000Z')) },
  })
  const focused = {
    isConnected: true,
    count: 0,
    focus() {
      this.count += 1
    },
  }
  globalThis.document.activeElement = focused

  controller.open()
  const handlers = documentListeners.get('pointerdown') ?? []
  assert.equal(handlers.length, 1)
  handlers[0]({ target: { closest: selector => (selector.includes('data-mint-palette') ? {} : null) } })
  assert.equal(controller.getSnapshot().open, true)

  handlers[0]({ target: { closest: () => null } })
  await flush()

  assert.equal(controller.getSnapshot().open, false)
  assert.equal(focused.count, 1)
  assert.equal((documentListeners.get('pointerdown') ?? []).length, 0)
})

test('the panel follows list changes while open and stops watching when closed', () => {
  const { controller, workspaces, listeners } = createHarness({
    items: [workspace('w1', 'one', '/one', ['s1'])],
    sessions: { s1: session('s1', at('2026-02-01T00:00:00.000Z')) },
  })

  controller.open()
  assert.equal(listeners.workspaces.size, 1)
  assert.equal(listeners.sessions.size, 1)

  workspaces.items = [...workspaces.items, workspace('w2', 'two', '/two', [])]
  for (const listener of listeners.workspaces) listener()
  assert.deepEqual(ids(controller), ['w1', 'w2'])

  controller.close()
  assert.equal(listeners.workspaces.size, 0)
  assert.equal(listeners.sessions.size, 0)
})

test('publishes a new snapshot to its subscribers until they unsubscribe', () => {
  const { controller } = createHarness({ items: numberedWorkspaces(10) })
  let publishes = 0
  const unsubscribe = controller.subscribe(() => {
    publishes += 1
  })

  controller.open()
  assert.equal(publishes, 1)
  const before = controller.getSnapshot()
  controller.nextPage()
  assert.equal(publishes, 2)
  assert.notEqual(controller.getSnapshot(), before)

  unsubscribe()
  controller.prevPage()
  assert.equal(publishes, 2)
})

test('stays usable when a list subscription fails', t => {
  const warn = t.mock.method(console, 'warn', () => {})
  const { controller, listeners } = createHarness({
    items: [workspace('w1', 'one', '/one', ['s1'])],
    sessions: { s1: session('s1', at('2026-02-01T00:00:00.000Z')) },
    subscribeFails: true,
  })

  controller.open()
  assert.deepEqual(ids(controller), ['w1'])
  assert.equal(listeners.workspaces.size, 0)
  assert.equal(listeners.sessions.size, 0)
  assert.equal(warn.mock.callCount(), 2)
  assert.match(String(warn.mock.calls[0].arguments[0]), /workspace list subscription failed/)
  assert.match(String(warn.mock.calls[1].arguments[0]), /session list subscription failed/)

  controller.close()
  assert.equal(controller.getSnapshot().open, false)
})

test('the session list falls back to the workspace page that held its workspace', () => {
  const { controller, workspaces, listeners } = createHarness(workspacesWithSessions(12))
  controller.open()
  // Page two holds w3, w2 and w1; move onto w2 before entering it.
  controller.nextPage()
  controller.move(1)
  assert.equal(ids(controller)[1], 'w2')
  controller.activate()
  assert.equal(controller.getSnapshot().view, 'sessions')
  assert.equal(controller.getSnapshot().workspace.workspaceId, 'w2')

  // Every listed session is archived: the first level takes over again.
  workspaces.archivedSessionIds = ['s2']
  for (const listener of listeners.workspaces) listener()
  const snapshot = controller.getSnapshot()
  assert.equal(snapshot.view, 'workspaces')
  assert.equal(snapshot.workspace, undefined)
  // The Workspace that was entered is selected again, on the page that holds it.
  assert.equal(snapshot.page, 2)
  assert.equal(snapshot.selected, 1)
  assert.equal(ids(controller)[snapshot.selected], 'w2')
})

test('the session list falls back to workspaces when its workspace is removed', () => {
  const { controller, workspaces, listeners } = createHarness({
    items: [workspace('w1', 'one', '/one', ['s1']), workspace('w2', 'two', '/two', ['s2'])],
    sessions: {
      s1: session('s1', at('2026-02-01T00:00:00.000Z')),
      s2: session('s2', at('2026-02-02T00:00:00.000Z')),
    },
  })

  controller.open()
  controller.move(1)
  controller.activate()
  assert.equal(controller.getSnapshot().workspace.workspaceId, 'w1')

  workspaces.items = workspaces.items.filter(item => item.workspaceId !== 'w1')
  for (const listener of listeners.workspaces) listener()
  assert.equal(controller.getSnapshot().view, 'workspaces')
  assert.deepEqual(ids(controller), ['w2'])
  assert.equal(controller.getSnapshot().selected, 0)
})

test('a pending or failed workspace list disables switching', () => {
  const loading = createHarness({
    items: [workspace('w1', 'one', '/one', ['s1'])],
    sessions: { s1: session('s1', at('2026-02-01T00:00:00.000Z')) },
    phase: 'pending',
  })
  loading.controller.open()
  assert.equal(loading.controller.getSnapshot().status, 'loading')
  loading.controller.activate()
  assert.deepEqual(loading.opened, [])
  assert.equal(loading.controller.getSnapshot().open, true)

  const failed = createHarness({
    items: [workspace('w1', 'one', '/one', ['s1'])],
    sessions: { s1: session('s1', at('2026-02-01T00:00:00.000Z')) },
    state: 'error',
  })
  failed.controller.open()
  assert.equal(failed.controller.getSnapshot().status, 'error')
  failed.controller.activate()
  assert.deepEqual(failed.opened, [])
  assert.equal(failed.controller.getSnapshot().open, true)
})

/** Expand a plain React element tree built by the fake createElement. */
function renderTree(node) {
  if (node === null || node === undefined || node === false) return null
  if (typeof node === 'string' || typeof node === 'number') return String(node)
  if (Array.isArray(node)) return node.map(renderTree).filter(part => part !== null)
  if (typeof node.type === 'function') return renderTree(node.type(node.props ?? {}))
  return {
    type: node.type,
    props: node.props ?? {},
    children: (node.children ?? []).map(renderTree).filter(part => part !== null),
  }
}

/** Every element of one type anywhere in the rendered tree. */
function findAll(node, type) {
  if (node === null || typeof node !== 'object') return []
  const found = node.type === type ? [node] : []
  if (Array.isArray(node)) return node.flatMap(child => findAll(child, type))
  return found.concat((node.children ?? []).flatMap(child => findAll(child, type)))
}

/** The visible text of a rendered subtree. */
function textOf(node) {
  if (node === null || node === undefined) return ''
  if (typeof node === 'string') return node
  if (Array.isArray(node)) return node.map(textOf).join('')
  return (node.children ?? []).map(textOf).join('')
}

/** Render the registered component from the controller's current snapshot. */
function renderPalette(harness) {
  const injected = harness.registrations[0].options.inject()
  return renderTree(
    harness.registrations[0].component({
      ...injected,
      useSessionStatus: selector => selector(harness.sessionStatuses),
    }),
  )
}

/** The palette card of a rendered tree. */
function cardOf(tree) {
  return findAll(tree, 'div').find(node => node.props['data-mint-palette'] !== undefined)
}

/** The option rows of a rendered tree. */
function optionRows(tree) {
  return findAll(tree, 'div').filter(node => node.props.role === 'option')
}

/** Whether a rendered palette shows its pagination footer. */
function hasFooter(harness) {
  return findAll(renderPalette(harness), 'div').some(node => node.props['data-mint-pagination'] !== undefined)
}

/** One key event for the card's onKeyDown, counting the prevented and stopped calls. */
function keyEvent(key, extra = {}) {
  const event = {
    key,
    repeat: false,
    metaKey: false,
    ctrlKey: false,
    prevented: 0,
    stopped: 0,
    preventDefault() {
      event.prevented += 1
    },
    stopPropagation() {
      event.stopped += 1
    },
    ...extra,
  }
  return event
}

test('renders the workspace view with the filter input and no new session button', () => {
  const harness = createHarness({
    items: [workspace('w1', 'one', '/one', ['s1'])],
    sessions: { s1: session('s1', at('2026-02-01T00:00:00.000Z')) },
  })
  harness.controller.open()
  const tree = renderPalette(harness)
  const inputs = findAll(tree, 'input')
  assert.equal(inputs.length, 1)
  assert.equal(inputs[0].props.value, '')
  assert.equal(inputs[0].props.placeholder, 'placeholder')
  assert.equal(findAll(tree, 'button').length, 0)
  assert.equal(textOf(tree).includes('one'), true)
})

test('renders the session list with a filter input, a New session button and the Cmd/Ctrl + Enter hint', () => {
  const harness = createHarness({
    items: [workspace('w1', 'one', '/one', ['s1', 's2'])],
    sessions: {
      s1: session('s1', at('2026-02-01T00:00:00.000Z'), { displayTitle: 'Older talk' }),
      s2: session('s2', at('2026-02-02T00:00:00.000Z'), { displayTitle: 'Newer talk', running: true }),
    },
  })
  harness.controller.open()
  harness.controller.activate()
  const tree = renderPalette(harness)

  const inputs = findAll(tree, 'input')
  assert.equal(inputs.length, 1)
  assert.equal(inputs[0].props.value, '')
  assert.equal(inputs[0].props.placeholder, 'sessionPlaceholder')
  assert.equal(inputs[0].props['aria-label'], 'sessionAriaLabel')
  const buttons = findAll(tree, 'button')
  assert.equal(buttons.length, 1)
  assert.equal(textOf(buttons[0]), '+ newSession')
  assert.equal(buttons[0].props.tabIndex, -1)
  const text = textOf(tree)
  assert.equal(text.includes('newSessionHint:{"keys":"⌘"}'), true)
  assert.equal(text.includes('backHint'), true)
  assert.equal(text.includes('Newer talk'), true)
  assert.equal(text.includes('Older talk'), true)
  // Newest first: the running, current session heads the list.
  assert.equal(text.indexOf('Newer talk') < text.indexOf('Older talk'), true)
})

test('highlights matched characters in a filtered session title', () => {
  const harness = createHarness({
    items: [workspace('w1', 'one', '/one', ['s1', 's2'])],
    sessions: {
      s1: session('s1', at('2026-02-01T00:00:00.000Z'), { displayTitle: 'mint release' }),
      s2: session('s2', at('2026-02-02T00:00:00.000Z'), { displayTitle: 'other talk' }),
    },
  })
  harness.controller.open()
  harness.controller.activate()
  harness.controller.setQuery('release')

  const tree = renderPalette(harness)
  const hits = findAll(tree, 'span').filter(
    node => node.props.style && node.props.style.color === 'var(--mint-signal-text)',
  )
  assert.equal(hits.map(textOf).join(''), 'release')
  const rows = optionRows(tree)
  assert.equal(rows.length, 1)
  assert.equal(textOf(rows[0]).includes('mint release'), true)
})

test('Cmd/Ctrl + Enter in the session view starts a new session and Esc goes back', () => {
  const harness = createHarness({
    items: [workspace('w1', 'one', '/one', ['s1'])],
    sessions: { s1: session('s1', at('2026-02-01T00:00:00.000Z')) },
  })
  harness.controller.open()
  harness.controller.activate()

  // Escape leaves the session list and keeps the panel open.
  let card = cardOf(renderPalette(harness))
  assert.notEqual(card, undefined)
  const escape = keyEvent('Escape')
  card.props.onKeyDown(escape)
  assert.equal(harness.controller.getSnapshot().view, 'workspaces')
  assert.equal(harness.controller.getSnapshot().open, true)
  assert.equal(escape.prevented, 1)
  assert.equal(escape.stopped, 1)

  // At the workspace level Escape closes the panel.
  card = cardOf(renderPalette(harness))
  card.props.onKeyDown(keyEvent('Escape'))
  assert.equal(harness.controller.getSnapshot().open, false)

  // Cmd + Enter in the session list starts a new session in its workspace.
  harness.controller.open()
  harness.controller.activate()
  card = cardOf(renderPalette(harness))
  card.props.onKeyDown(keyEvent('Enter', { metaKey: true }))
  assert.deepEqual(harness.opened, [{ kind: 'new-session', id: 'w1' }])
  assert.equal(harness.controller.getSnapshot().open, false)

  // A held Enter must not activate twice; the repeat is consumed without effect.
  harness.controller.open()
  harness.controller.activate()
  card = cardOf(renderPalette(harness))
  const repeat = keyEvent('Enter', { repeat: true })
  card.props.onKeyDown(repeat)
  assert.equal(harness.controller.getSnapshot().view, 'sessions')
  assert.equal(harness.opened.length, 1)
  assert.equal(repeat.prevented, 1)
  assert.equal(repeat.stopped, 1)
})

test('keys pressed during IME composition reach the search input untouched', () => {
  const harness = createHarness({
    items: [workspace('w1', 'one', '/one', ['s1', 's2'])],
    sessions: {
      s1: session('s1', at('2026-02-01T00:00:00.000Z')),
      s2: session('s2', at('2026-02-02T00:00:00.000Z')),
    },
  })
  const { controller, opened } = harness
  controller.open()
  controller.activate()

  const card = cardOf(renderPalette(harness))
  const events = [
    keyEvent('Enter', { isComposing: true }),
    keyEvent('Escape', { nativeEvent: { keyCode: 229 } }),
    keyEvent('ArrowDown', { nativeEvent: { isComposing: true } }),
    keyEvent('ArrowRight', { keyCode: 229 }),
  ]
  for (const event of events) {
    card.props.onKeyDown(event)
    assert.equal(event.prevented, 0)
    assert.equal(event.stopped, 0)
  }

  const snapshot = controller.getSnapshot()
  assert.equal(snapshot.open, true)
  assert.equal(snapshot.view, 'sessions')
  assert.equal(snapshot.selected, 0)
  assert.equal(snapshot.page, 1)
  assert.deepEqual(opened, [])
})

/** `count` workspaces without sessions, ordered by an increasing creation time. */
function numberedWorkspaces(count) {
  return Array.from({ length: count }, (_, index) => {
    const number = index + 1
    return workspace(
      `w${number}`,
      `Workspace ${number}`,
      `/workspace/${number}`,
      [],
      new Date(at('2026-01-01T00:00:00.000Z') + number * 1000).toISOString(),
    )
  })
}

/** 12 workspaces with one session each, so entering and leaving one is possible. */
function workspacesWithSessions(count) {
  const items = []
  const sessions = {}
  for (let number = 1; number <= count; number += 1) {
    const updatedAt = at('2026-01-01T00:00:00.000Z') + number * 1000
    items.push(
      workspace(
        `w${number}`,
        `Workspace ${number}`,
        `/workspace/${number}`,
        [`s${number}`],
        new Date(updatedAt).toISOString(),
      ),
    )
    sessions[`s${number}`] = session(`s${number}`, updatedAt)
  }
  return { items, sessions }
}

test('pages the workspace list nine at a time and never wraps', () => {
  const items = numberedWorkspaces(20)
  const orderedIds = items.map(item => item.workspaceId).reverse()
  const { controller } = createHarness({ items })

  controller.open()
  let snapshot = controller.getSnapshot()
  assert.equal(snapshot.page, 1)
  assert.equal(snapshot.pageCount, 3)
  assert.equal(snapshot.itemCount, 20)
  assert.equal(snapshot.total, 20)
  assert.deepEqual(ids(controller), orderedIds.slice(0, 9))
  assert.equal(controller.prevPage(), false)
  assert.equal(controller.getSnapshot().page, 1)

  assert.equal(controller.nextPage(), true)
  snapshot = controller.getSnapshot()
  assert.equal(snapshot.page, 2)
  assert.equal(snapshot.selected, 0)
  assert.deepEqual(ids(controller), orderedIds.slice(9, 18))

  assert.equal(controller.nextPage(), true)
  snapshot = controller.getSnapshot()
  assert.equal(snapshot.page, 3)
  assert.deepEqual(ids(controller), orderedIds.slice(18))
  assert.equal(controller.nextPage(), false)
  assert.equal(controller.getSnapshot().page, 3)

  assert.equal(controller.goToPage(1), true)
  assert.equal(controller.getSnapshot().page, 1)
  assert.equal(controller.goToPage(4), false)
  assert.equal(controller.goToPage(1), false)
})

test('a page change selects the first row and movement stays inside that page', () => {
  const { controller, opened } = createHarness({ items: numberedWorkspaces(10) })
  controller.open()

  assert.equal(controller.move(8), true)
  assert.equal(controller.getSnapshot().selected, 8)
  assert.equal(controller.move(1), false)
  assert.equal(controller.nextPage(), true)

  const snapshot = controller.getSnapshot()
  assert.equal(snapshot.page, 2)
  assert.equal(snapshot.selected, 0)
  assert.equal(snapshot.pageCount, 2)
  assert.equal(snapshot.itemCount, 10)
  // Page 2 holds only the oldest workspace; arrow movement cannot leave this page.
  assert.equal(ids(controller).length, 1)
  assert.equal(controller.move(-1), false)
  assert.equal(controller.move(1), false)
  assert.equal(controller.nextPage(), false)

  controller.activate()
  assert.deepEqual(opened, [{ kind: 'new-session', id: 'w1' }])
  assert.equal(controller.getSnapshot().open, false)
})

test('a query change resets to page one while going back restores the workspace page', () => {
  const { controller } = createHarness(workspacesWithSessions(12))
  controller.open()

  controller.nextPage()
  controller.move(1)
  const entered = ids(controller)[1]
  assert.equal(entered, 'w2')
  controller.activate()
  assert.equal(controller.getSnapshot().view, 'sessions')
  assert.equal(controller.getSnapshot().workspace.workspaceId, 'w2')
  assert.equal(controller.getSnapshot().page, 1)

  controller.back()
  let snapshot = controller.getSnapshot()
  assert.equal(snapshot.view, 'workspaces')
  assert.equal(snapshot.page, 2)
  assert.equal(snapshot.selected, 1)
  assert.equal(ids(controller)[snapshot.selected], 'w2')

  // Any query edit starts from the first page of the newly filtered list.
  controller.setQuery('Workspace')
  snapshot = controller.getSnapshot()
  assert.equal(snapshot.page, 1)
  assert.equal(snapshot.selected, 0)
  assert.equal(snapshot.itemCount, 12)
  assert.equal(ids(controller).length, 9)
})

test('the session list pages too and activates the row on its current page', () => {
  const sessionIdList = Array.from({ length: 11 }, (_, index) => `s${index + 1}`)
  const sessions = {}
  for (let number = 1; number <= 11; number += 1) {
    sessions[`s${number}`] = session(`s${number}`, at('2026-01-01T00:00:00.000Z') + number * 1000)
  }
  const { controller, opened } = createHarness({
    items: [workspace('w1', 'one', '/one', sessionIdList)],
    sessions,
  })

  controller.open()
  controller.activate()
  assert.deepEqual(sessionIds(controller), ['s11', 's10', 's9', 's8', 's7', 's6', 's5', 's4', 's3'])

  assert.equal(controller.nextPage(), true)
  assert.deepEqual(sessionIds(controller), ['s2', 's1'])
  controller.move(1)
  controller.activate()
  assert.deepEqual(opened, [{ kind: 'session', id: 's1' }])
})

test('session filtering resets paging and activates rows from the filtered pages', () => {
  const sessionIdList = Array.from({ length: 12 }, (_, index) => `s${index + 1}`)
  const sessions = {}
  for (let number = 1; number <= 12; number += 1) {
    sessions[`s${number}`] = session(`s${number}`, at('2026-01-01T00:00:00.000Z') + number * 1000, {
      displayTitle: number === 12 ? 'unrelated' : `alpha ${number}`,
    })
  }
  const { controller, opened } = createHarness({
    items: [workspace('w1', 'one', '/one', sessionIdList)],
    sessions,
  })

  controller.open()
  controller.activate()
  controller.nextPage()
  controller.move(1)
  controller.setQuery('alpha')

  const snapshot = controller.getSnapshot()
  assert.equal(snapshot.page, 1)
  assert.equal(snapshot.selected, 0)
  assert.equal(snapshot.itemCount, 11)
  assert.equal(snapshot.pageCount, 2)
  assert.deepEqual(sessionIds(controller), ['s11', 's10', 's9', 's8', 's7', 's6', 's5', 's4', 's3'])

  assert.equal(controller.nextPage(), true)
  assert.deepEqual(sessionIds(controller), ['s2', 's1'])
  controller.move(1)
  controller.activate()
  assert.deepEqual(opened, [{ kind: 'session', id: 's1' }])
})

test('live list changes clamp the page and selection to the remaining rows', () => {
  const { controller, workspaces, listeners } = createHarness({ items: numberedWorkspaces(20) })
  controller.open()
  controller.nextPage()
  controller.nextPage()
  controller.move(1)
  assert.equal(controller.getSnapshot().page, 3)
  assert.equal(controller.getSnapshot().selected, 1)

  workspaces.items = workspaces.items.slice(0, 10)
  for (const listener of listeners.workspaces) listener()
  let snapshot = controller.getSnapshot()
  assert.equal(snapshot.page, 2)
  assert.equal(snapshot.pageCount, 2)
  assert.equal(snapshot.itemCount, 10)
  assert.equal(snapshot.selected, 0)
  assert.equal(ids(controller).length, 1)

  workspaces.items = []
  for (const listener of listeners.workspaces) listener()
  snapshot = controller.getSnapshot()
  assert.equal(snapshot.page, 1)
  assert.equal(snapshot.pageCount, 0)
  assert.equal(snapshot.itemCount, 0)
  assert.equal(snapshot.selected, 0)
  assert.deepEqual(ids(controller), [])
})

test('renders only the current page and a footer for every list that has rows', () => {
  const harness = createHarness({ items: numberedWorkspaces(10) })
  harness.controller.open()
  let tree = renderPalette(harness)
  assert.equal(optionRows(tree).length, 9)
  assert.equal(textOf(tree).includes('pagination:{"current":1,"total":2,"totalItems":10}'), true)

  harness.controller.nextPage()
  tree = renderPalette(harness)
  assert.equal(optionRows(tree).length, 1)
  assert.equal(textOf(tree).includes('pagination:{"current":2,"total":2,"totalItems":10}'), true)
  assert.equal(textOf(tree).includes('Workspace 1'), true)

  const single = createHarness({ items: numberedWorkspaces(1) })
  single.controller.open()
  assert.equal(textOf(renderPalette(single)).includes('pagination:{"current":1,"total":1,"totalItems":1}'), true)

  const empty = createHarness({ items: [] })
  empty.controller.open()
  assert.equal(hasFooter(empty), false)

  const loading = createHarness({ items: numberedWorkspaces(10), phase: 'pending' })
  loading.controller.open()
  assert.equal(hasFooter(loading), false)

  const unmatched = createHarness({ items: numberedWorkspaces(10) })
  unmatched.controller.open()
  unmatched.controller.setQuery('nothing matches this')
  assert.equal(hasFooter(unmatched), false)
})

test('left and right arrows page the panel list and consume the key at both boundaries', () => {
  const harness = createHarness({ items: numberedWorkspaces(10) })
  harness.controller.open()

  let right = keyEvent('ArrowRight')
  cardOf(renderPalette(harness)).props.onKeyDown(right)
  assert.equal(harness.controller.getSnapshot().page, 2)
  assert.equal(right.prevented, 1)
  assert.equal(right.stopped, 1)

  // At the last page the key is still consumed, but the page does not wrap.
  right = keyEvent('ArrowRight')
  cardOf(renderPalette(harness)).props.onKeyDown(right)
  assert.equal(harness.controller.getSnapshot().page, 2)
  assert.equal(right.prevented, 1)
  assert.equal(right.stopped, 1)

  const left = keyEvent('ArrowLeft')
  cardOf(renderPalette(harness)).props.onKeyDown(left)
  assert.equal(harness.controller.getSnapshot().page, 1)
  assert.equal(left.prevented, 1)
  assert.equal(left.stopped, 1)

  const first = keyEvent('ArrowLeft')
  cardOf(renderPalette(harness)).props.onKeyDown(first)
  assert.equal(harness.controller.getSnapshot().page, 1)
  assert.equal(first.prevented, 1)
  assert.equal(first.stopped, 1)
})

test('renders a blue loading spinner while running and colored dots for other session statuses', () => {
  const sessionIdList = Array.from({ length: 6 }, (_, index) => `s${index + 1}`)
  const sessions = {}
  for (let number = 1; number <= 6; number += 1) {
    sessions[`s${number}`] = session(
      `s${number}`,
      at('2026-01-01T00:00:00.000Z') + number * 1000,
      number === 1 ? { running: true } : {},
    )
  }
  const sessionStatuses = new Map([
    ['s6', { running: true, completionUnread: true, completionFailed: false }],
    [
      's5',
      {
        running: true,
        pendingInteraction: { kind: 'approval' },
        completionUnread: false,
        completionFailed: false,
      },
    ],
    ['s4', { running: false, completionUnread: true, completionFailed: false }],
    ['s3', { running: false, completionUnread: true, completionFailed: true }],
    ['s2', { running: false, completionUnread: false, completionFailed: false }],
  ])
  const harness = createHarness({
    items: [workspace('w1', 'one', '/one', sessionIdList)],
    sessions,
    sessionStatuses,
  })
  harness.controller.open()
  harness.controller.activate()
  const tree = renderPalette(harness)

  const rows = optionRows(tree)
  assert.equal(rows.length, 6)
  const toneOf = row => {
    const marker = findAll(row, 'span').find(node => node.props['data-mint-session-status'] !== undefined)
    return marker === undefined ? undefined : marker.props['data-mint-session-status']
  }
  // Order: s6, s5, s4, s3, s2, s1. Pending outranks running; running outranks unread completion.
  assert.deepEqual(rows.map(toneOf), ['running', 'attention', 'completed', 'failed', undefined, 'running'])

  const markers = findAll(tree, 'span').filter(node => node.props['data-mint-session-status'] !== undefined)
  assert.equal(markers.length, 5)
  const colors = {
    running: 'var(--dsw-alias-state-business-primary, #2563eb)',
    attention: 'var(--dsw-alias-state-warn-primary)',
    completed: 'var(--dsw-alias-state-success-primary)',
    failed: 'var(--dsw-alias-state-error-primary)',
  }
  const solidMarkers = markers.filter(node => node.props['data-mint-session-spinner'] === undefined)
  const spinners = markers.filter(node => node.props['data-mint-session-spinner'] !== undefined)
  assert.equal(solidMarkers.length, 3)
  assert.equal(spinners.length, 2)
  for (const marker of solidMarkers) {
    const tone = marker.props['data-mint-session-status']
    assert.equal(marker.props.style.background, colors[tone])
    const label = tone === 'failed' ? 'statusFailed' : tone
    assert.equal(marker.props.title, label)
    assert.equal(marker.props['aria-label'], label)
    assert.equal(marker.props.role, 'img')
  }
  for (const spinner of spinners) {
    assert.equal(spinner.props.style.color, colors.running)
    assert.equal(spinner.props.role, 'img')
    assert.equal(spinner.props.title, 'running')
    assert.equal(spinner.props['aria-label'], 'running')
    const ring = findAll(spinner, 'span').find(node => node.props['data-mint-session-spinner-ring'] !== undefined)
    const arcs = findAll(spinner, 'span').filter(node => node.props['data-mint-session-spinner-arc'] !== undefined)
    const halo = findAll(spinner, 'span').find(node => node.props['data-mint-session-spinner-halo'] !== undefined)
    assert.notEqual(ring, undefined)
    assert.notEqual(halo, undefined)
    assert.equal(halo.props['aria-hidden'], 'true')
    assert.equal(arcs.length, 1)
  }
  const css = textOf(findAll(tree, 'style')[0])
  assert.equal(css.includes('@keyframes mint-session-spinner-spin'), true)
  assert.equal(css.includes('animation: mint-session-spinner-spin 0.8s linear infinite'), true)
  assert.equal(css.includes('prefers-reduced-motion: reduce'), true)
  assert.equal(css.includes('forced-colors: active'), true)
})

test('shows a failed session red after its completion was read', () => {
  const harness = createHarness({
    items: [workspace('w1', 'one', '/one', ['s1'])],
    sessions: { s1: session('s1', at('2026-02-01T00:00:00.000Z')) },
    sessionStatuses: new Map([['s1', { running: false, completionUnread: false, completionFailed: false }]]),
    reading: { s1: { failed: true } },
  })
  harness.controller.open()
  harness.controller.activate()
  assert.equal(harness.controller.getSnapshot().sessions[0].lastTurnFailed, true)
  assert.equal(harness.readingState.listeners.size, 1)

  let tree = renderPalette(harness)
  let marker = findAll(tree, 'span').find(node => node.props['data-mint-session-status'] !== undefined)
  assert.equal(marker.props['data-mint-session-status'], 'failed')
  assert.equal(marker.props.style.background, 'var(--dsw-alias-state-error-primary)')
  assert.equal(marker.props.title, 'statusFailed')

  // A later successful turn ends the failure state and leaves a green completion reminder.
  harness.readingState.set({ s1: { failed: false } })
  harness.sessionStatuses.set('s1', { running: false, completionUnread: true, completionFailed: false })
  tree = renderPalette(harness)
  marker = findAll(tree, 'span').find(node => node.props['data-mint-session-status'] !== undefined)
  assert.equal(marker.props['data-mint-session-status'], 'completed')
  assert.equal(marker.props.style.background, 'var(--dsw-alias-state-success-primary)')

  harness.controller.close()
  assert.equal(harness.readingState.listeners.size, 0)
})

test('renders nothing while the panel is closed', () => {
  const harness = createHarness({
    items: [workspace('w1', 'one', '/one', ['s1'])],
    sessions: { s1: session('s1', at('2026-02-01T00:00:00.000Z')) },
  })
  assert.equal(renderPalette(harness), null)

  harness.controller.open()
  assert.notEqual(renderPalette(harness), null)

  harness.controller.close()
  assert.equal(renderPalette(harness), null)
})

test('clicking a row selects and activates it in one step', () => {
  const harness = createHarness({
    items: [workspace('w1', 'one', '/one', ['s1']), workspace('w2', 'two', '/two', [])],
    sessions: { s1: session('s1', at('2026-02-01T00:00:00.000Z')) },
  })
  harness.controller.open()
  // w1 holds the newer session, so w2 is the second row.
  const rows = optionRows(renderPalette(harness))
  assert.deepEqual(
    rows.map(row => row.props['aria-selected']),
    [true, false],
  )

  rows[1].props.onClick()
  assert.deepEqual(harness.opened, [{ kind: 'new-session', id: 'w2' }])
  assert.equal(harness.controller.getSnapshot().open, false)
})

test('renders session rows when no reading record source exists', () => {
  const harness = createHarness({
    items: [workspace('w1', 'one', '/one', ['s1'])],
    sessions: { s1: session('s1', at('2026-02-01T00:00:00.000Z')) },
    sessionStatuses: new Map([['s1', { running: false, completionUnread: true, completionFailed: false }]]),
    noReading: true,
  })
  harness.controller.open()
  harness.controller.activate()

  assert.equal(harness.controller.getSnapshot().sessions[0].lastTurnFailed, false)
  assert.equal(harness.readingState.listeners.size, 0)
  const tree = renderPalette(harness)
  assert.equal(optionRows(tree).length, 1)
  const marker = findAll(tree, 'span').find(node => node.props['data-mint-session-status'] !== undefined)
  assert.equal(marker.props['data-mint-session-status'], 'completed')
})

test('renders scoped instrument chrome with motion and focus hooks', () => {
  const harness = createHarness({
    items: [workspace('w1', 'one', '/one', ['s1'])],
    sessions: { s1: session('s1', at('2026-02-01T00:00:00.000Z')) },
  })
  harness.controller.open()
  let tree = renderPalette(harness)
  let card = cardOf(tree)
  assert.equal(card.props['data-mint-view'], 'workspaces')

  const css = textOf(findAll(tree, 'style')[0])
  for (const token of [
    '[data-mint-palette]',
    'data-mint-row-beam',
    'data-mint-row-highlight',
    'data-mint-search-row',
    '[data-mint-search-row]:focus-within',
    'border-bottom-color: var(--mint-signal)',
    'data-mint-new-session',
    '@keyframes mint-palette-in',
    '@keyframes mint-view-forward',
    '@keyframes mint-view-back',
    '@keyframes mint-loading-bar',
    'prefers-reduced-motion: reduce',
    'forced-colors: active',
    '--mint-signal-text',
    'color-mix(in srgb, var(--mint-signal) 70%, var(--mint-ink) 30%)',
    'will-change: auto',
    ":not([aria-selected='true']):hover",
  ]) {
    assert.equal(css.includes(token), true, token)
  }
  assert.equal(css.includes('transition: all'), false)
  assert.equal(css.includes(':root'), false)
  assert.equal(css.includes('[data-mint-palette]::before'), false)
  assert.equal(/\[data-mint-palette\]\s*\{[^}]*linear-gradient/.test(css), false)
  assert.equal(css.includes('linear-gradient'), false)
  assert.equal(/\n\s*body\s*[{,]/.test(css), false)
  assert.equal(/input::placeholder\s*\{[^}]*opacity/.test(css), false)

  const searchRow = findAll(tree, 'div').find(node => node.props['data-mint-search-row'] !== undefined)
  assert.notEqual(searchRow, undefined)
  assert.equal(
    findAll(searchRow, 'span').some(node => node.props['data-mint-focus-rail'] !== undefined),
    false,
  )
  const keyHint = findAll(searchRow, 'span').find(node => node.props['data-mint-key-hint'] !== undefined)
  assert.notEqual(keyHint, undefined)
  assert.equal(keyHint.props['aria-hidden'], 'true')
  assert.equal(findAll(tree, 'svg')[0].props['data-mint-search-icon'] !== undefined, true)
  assert.equal(findAll(tree, 'input')[0].props.style.outline, undefined)

  harness.controller.activate()
  tree = renderPalette(harness)
  card = cardOf(tree)
  assert.equal(card.props['data-mint-view'], 'sessions')
  const viewBody = findAll(tree, 'div').find(node => node.props['data-mint-view-body'] !== undefined)
  assert.notEqual(viewBody, undefined)
  assert.equal(['none', 'forward', 'back'].includes(viewBody.props['data-mint-direction']), true)
  const button = findAll(tree, 'button')[0]
  assert.equal(button.props['data-mint-new-session'] !== undefined, true)
})

test('renders aligned session status slots and signal row layers', () => {
  const harness = createHarness({
    items: [workspace('w1', 'one', '/one', ['s1', 's2'])],
    sessions: {
      s1: session('s1', at('2026-02-02T00:00:00.000Z'), { displayTitle: 'Running talk', running: true }),
      s2: session('s2', at('2026-02-01T00:00:00.000Z'), { displayTitle: 'Quiet talk' }),
    },
  })
  harness.controller.open()
  harness.controller.activate()
  const tree = renderPalette(harness)
  const rows = optionRows(tree)
  assert.equal(rows.length, 2)
  for (const row of rows) {
    assert.equal(row.props['data-mint-row'], 'session')
    assert.notEqual(
      findAll(row, 'span').find(node => node.props['data-mint-row-beam'] !== undefined),
      undefined,
    )
    assert.notEqual(
      findAll(row, 'span').find(node => node.props['data-mint-row-highlight'] !== undefined),
      undefined,
    )
  }
  assert.deepEqual(
    rows.map(row => row.props['aria-selected']),
    [true, false],
  )

  const slots = rows.map(row => findAll(row, 'span').find(node => node.props['data-mint-status-slot'] !== undefined))
  assert.equal(
    slots.every(node => node !== undefined),
    true,
  )
  assert.equal(slots[0].props['aria-hidden'], undefined)
  assert.equal(slots[1].props['aria-hidden'], 'true')
  assert.notEqual(
    findAll(slots[0], 'span').find(node => node.props['data-mint-session-status'] === 'running'),
    undefined,
  )

  harness.controller.back()
  const workspaceRow = optionRows(renderPalette(harness))[0]
  assert.equal(workspaceRow.props['data-mint-row'], 'workspace')
  assert.equal(
    findAll(workspaceRow, 'span').some(node => node.props['data-mint-status-slot'] !== undefined),
    false,
  )
})

test('renders a page rail only when the list has more than one page', () => {
  const harness = createHarness({ items: numberedWorkspaces(10) })
  harness.controller.open()
  let tree = renderPalette(harness)
  let rail = findAll(tree, 'span').find(node => node.props['data-mint-page-rail'] !== undefined)
  assert.notEqual(rail, undefined)
  assert.equal(rail.props['aria-hidden'], 'true')
  let thumb = findAll(rail, 'span').find(node => node.props['data-mint-page-thumb'] !== undefined)
  assert.equal(thumb.props.style.width, 'calc(100% / 2)')
  assert.equal(thumb.props.style.transform, 'translateX(0%)')
  assert.equal(textOf(tree).includes('pagination:{"current":1,"total":2,"totalItems":10}'), true)

  harness.controller.nextPage()
  tree = renderPalette(harness)
  rail = findAll(tree, 'span').find(node => node.props['data-mint-page-rail'] !== undefined)
  thumb = findAll(rail, 'span').find(node => node.props['data-mint-page-thumb'] !== undefined)
  assert.equal(thumb.props.style.transform, 'translateX(100%)')
  assert.equal(textOf(tree).includes('pagination:{"current":2,"total":2,"totalItems":10}'), true)

  for (const count of [1, 0]) {
    const short = createHarness({ items: numberedWorkspaces(count) })
    short.controller.open()
    assert.equal(
      findAll(renderPalette(short), 'span').some(node => node.props['data-mint-page-rail'] !== undefined),
      false,
    )
  }
})

test('renders loading signal bars only in the loading state', () => {
  const loading = createHarness({ items: numberedWorkspaces(2), phase: 'pending' })
  loading.controller.open()
  let tree = renderPalette(loading)
  const bars = findAll(tree, 'span').find(node => node.props['data-mint-loading-bars'] !== undefined)
  assert.notEqual(bars, undefined)
  assert.equal(bars.props['aria-hidden'], 'true')
  assert.equal(findAll(bars, 'span').filter(node => node.props['data-mint-loading-bar'] !== undefined).length, 3)
  const status = findAll(tree, 'div').find(node => node.props.role === 'status' && textOf(node) === 'loading')
  assert.notEqual(status, undefined)
  assert.equal(status.props['aria-live'], 'polite')

  const ready = createHarness({ items: numberedWorkspaces(2) })
  ready.controller.open()
  assert.equal(
    findAll(renderPalette(ready), 'span').some(node => node.props['data-mint-loading-bars'] !== undefined),
    false,
  )

  const error = createHarness({ items: numberedWorkspaces(2), state: 'error' })
  error.controller.open()
  tree = renderPalette(error)
  assert.equal(textOf(tree).includes('failed'), true)
  assert.equal(
    findAll(tree, 'span').some(node => node.props['data-mint-loading-bars'] !== undefined),
    false,
  )
})
