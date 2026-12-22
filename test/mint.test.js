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
  updatedAt: createdAt,
})

/** Epoch milliseconds of one ISO date; session and workspace times are compared directly. */
const at = iso => Date.parse(iso)

const session = (id, updatedAt, extra = {}) => ({
  id,
  updatedAt,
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
    pinnedSessionIds: [],
    state: options.state ?? 'idle',
    phase: options.phase ?? 'ready',
    error: null,
  }
  const sessions = { ids: [], byId: options.sessions ?? {}, phase: 'ready', projectionsBySession: {} }
  const listeners = { workspaces: new Set(), sessions: new Set() }
  const opened = []
  const commands = []
  const registrations = []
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
      describeBinding: () =>
        options.describe ?? {
          binding: { code: 'KeyM', modifiers: ['alt'] },
          keys: ['⌥', 'M'],
          issue: null,
          conflicts: [],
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
          listeners.sessions.add(listener)
          return () => listeners.sessions.delete(listener)
        },
      },
    },
    workspaces: {
      list: {
        getSnapshot: () => workspaces,
        subscribe: listener => {
          listeners.workspaces.add(listener)
          return () => listeners.workspaces.delete(listener)
        },
      },
    },
    uiWorkspace: {
      openSession: id => {
        opened.push({ kind: 'session', id })
      },
      openWorkspace: async id => {
        if (options.openWorkspaceFails === true) throw new Error('workspace create refused')
        opened.push({ kind: 'workspace', id })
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
  const controller = registrations[0].options.inject().controller
  return { ctx, controller, workspaces, sessions, listeners, opened, commands, registrations }
}

const ids = controller => controller.getSnapshot().entries.map(entry => entry.row.workspaceId)

test('registers one Desktop-only Alt+M command that toggles the panel', () => {
  const { commands, controller, registrations } = createHarness({
    items: [workspace('w1', 'mint', '/repo/mint', ['s1'])],
    sessions: { s1: session('s1', 10) },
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

test('marks the workspace of the session on screen and counts unarchived sessions', () => {
  const { controller } = createHarness({
    items: [workspace('w1', 'one', '/one', ['s1', 's2', 's3', 'missing'])],
    sessions: {
      s1: session('s1', at('2026-02-01T00:00:00.000Z')),
      s2: session('s2', at('2026-02-02T00:00:00.000Z'), { retainedBy: { mainView: 1 } }),
      s3: session('s3', at('2026-02-03T00:00:00.000Z')),
    },
    archived: ['s3'],
  })

  controller.open()
  const [entry] = controller.getSnapshot().entries
  assert.equal(entry.row.isCurrent, true)
  assert.equal(entry.row.sessionCount, 2)
  assert.equal(entry.row.targetSessionId, 's2')
})

test('targets the most recently updated unarchived session, first one on a tie', () => {
  const { controller } = createHarness({
    items: [workspace('w1', 'one', '/one', ['s1', 's2', 's3']), workspace('w2', 'two', '/two', ['s4'])],
    sessions: {
      s1: session('s1', at('2026-02-01T00:00:00.000Z')),
      s2: session('s2', at('2026-02-01T00:00:00.000Z')),
      s3: session('s3', at('2026-03-01T00:00:00.000Z')),
      s4: session('s4', at('2026-02-01T00:00:00.000Z')),
    },
    archived: ['s3', 's4'],
  })

  controller.open()
  const [first, second] = controller.getSnapshot().entries
  assert.equal(first.row.workspaceId, 'w1')
  // s1 and s2 tie on recency, so the earlier member of the workspace wins.
  assert.equal(first.row.targetSessionId, 's1')
  assert.equal(first.row.sessionCount, 2)
  assert.equal(second.row.targetSessionId, undefined)
  assert.equal(second.row.sessionCount, 0)
})

test('Enter opens the target session, closes the panel and keeps DSH in charge of focus', async () => {
  const { controller, opened } = createHarness({
    items: [workspace('w1', 'one', '/one', ['s1'])],
    sessions: { s1: session('s1', 10) },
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
  await controller.activate()
  await flush()

  assert.deepEqual(opened, [{ kind: 'session', id: 's1' }])
  assert.equal(controller.getSnapshot().open, false)
  assert.equal(focused.count, 0)
})

test('a workspace without a usable session falls back to opening the workspace', async () => {
  const { controller, opened } = createHarness({
    items: [workspace('w1', 'one', '/one', ['s1'])],
    sessions: { s1: session('s1', 10) },
    archived: ['s1'],
  })

  controller.open()
  await controller.activate()

  assert.deepEqual(opened, [{ kind: 'workspace', id: 'w1' }])
})

test('a refused workspace open is reported without reopening the panel', async () => {
  const { controller, opened } = createHarness({
    items: [workspace('w1', 'one', '/one', [])],
    openWorkspaceFails: true,
  })

  controller.open()
  await controller.activate()

  assert.deepEqual(opened, [])
  assert.equal(controller.getSnapshot().open, false)
})

test('a second Enter while switching is ignored', async () => {
  const { controller, opened } = createHarness({
    items: [workspace('w1', 'one', '/one', ['s1'])],
    sessions: { s1: session('s1', 10) },
  })

  controller.open()
  const first = controller.activate()
  const second = controller.activate()
  await Promise.all([first, second])

  assert.deepEqual(opened, [{ kind: 'session', id: 's1' }])
})

test('arrow keys do not wrap around and a new query resets the selection', () => {
  const { controller } = createHarness({
    items: [workspace('w1', 'one', '/one', ['s1']), workspace('w2', 'two', '/two', ['s2'])],
    sessions: {
      s1: session('s1', at('2026-02-02T00:00:00.000Z')),
      s2: session('s2', at('2026-02-01T00:00:00.000Z')),
    },
  })

  controller.open()
  assert.equal(controller.getSnapshot().selected, 0)
  assert.equal(controller.move(-1), false)
  assert.equal(controller.getSnapshot().selected, 0)
  assert.equal(controller.move(1), true)
  assert.equal(controller.getSnapshot().selected, 1)
  assert.equal(controller.move(1), false)
  assert.equal(controller.getSnapshot().selected, 1)

  controller.setQuery('one')
  assert.equal(controller.getSnapshot().selected, 0)
  assert.deepEqual(ids(controller), ['w1'])
})

test('pointer selection is ignored right after a keyboard step', async () => {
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

  await new Promise(resolve => setTimeout(resolve, 220))
  controller.hover(0)
  assert.equal(controller.getSnapshot().selected, 0)

  controller.select(1)
  assert.equal(controller.getSnapshot().selected, 1)
})

test('closing restores the focus the panel took, and a click outside closes it', async () => {
  const { controller } = createHarness({
    items: [workspace('w1', 'one', '/one', ['s1'])],
    sessions: { s1: session('s1', 10) },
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

test('a pending or failed workspace list disables switching', async () => {
  const loading = createHarness({
    items: [workspace('w1', 'one', '/one', ['s1'])],
    sessions: { s1: session('s1', 10) },
    phase: 'pending',
  })
  loading.controller.open()
  assert.equal(loading.controller.getSnapshot().status, 'loading')
  await loading.controller.activate()
  assert.deepEqual(loading.opened, [])
  assert.equal(loading.controller.getSnapshot().open, true)

  const failed = createHarness({
    items: [workspace('w1', 'one', '/one', ['s1'])],
    sessions: { s1: session('s1', 10) },
    state: 'error',
  })
  failed.controller.open()
  assert.equal(failed.controller.getSnapshot().status, 'error')
  await failed.controller.activate()
  assert.deepEqual(failed.opened, [])
})
