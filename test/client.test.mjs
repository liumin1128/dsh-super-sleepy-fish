import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import vm from 'node:vm'
import { fileURLToPath } from 'node:url'

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)))

function loadClient() {
  const source = fs.readFileSync(path.join(root, 'client.js'), 'utf8')
  let captured = null
  const react = {
    createElement() {},
    useSyncExternalStore() {},
    useId() {},
    useRef() {},
    useState() {},
    useCallback() {},
    useEffect() {},
  }
  const document = {
    createElement() { return { dataset: {}, remove() {} } },
    head: { appendChild() {} },
    addEventListener() {},
    removeEventListener() {},
    visibilityState: 'visible',
  }
  const sandbox = {
    window: { __ModuleLoader__: { load(definition) { captured = definition } } },
    require(id) {
      if (id === 'react') return react
      throw new Error(`unexpected client require: ${id}`)
    },
    document,
    setTimeout,
    clearTimeout,
    setInterval,
    clearInterval,
    console,
  }
  vm.createContext(sandbox)
  vm.runInContext(source, sandbox)
  assert.ok(captured, 'client module should register through __ModuleLoader__')
  const module = captured.factory(sandbox.require)
  const registrations = []
  let dictionaries = null
  let styleAdded = false
  const ctx = {
    effect(fn) { fn() },
    locale: {
      register(_namespace, value) { dictionaries = value },
      bind() { return (key, params) => params === undefined ? key : key.replace(/\{(\w+)\}/g, (whole, name) => name in params ? String(params[name]) : whole) },
      subscribe() { return () => {} },
      getSnapshot() { return { active: 'zh' } },
    },
    slots: {
      inject(_name, factory) { factory() },
      register(options) { registrations.push(options); return () => {} },
    },
  }
  const originalCreate = sandbox.document.createElement
  sandbox.document.createElement = () => {
    styleAdded = true
    return originalCreate()
  }
  module.apply(ctx)
  return { captured, module, dictionaries, registrations, styleAdded }
}

test('client module registers the fish sidebar panel and main page', () => {
  const { captured, module, registrations, styleAdded } = loadClient()
  assert.equal(captured.id, 'dsh-super-sleepy-fish')
  assert.deepEqual([...module.inject], ['slots', 'locale'])
  assert.equal(styleAdded, true)
  const sidebar = registrations.find((entry) => entry.name === 'sidebar.panellist')
  const main = registrations.find((entry) => entry.name === 'main')
  assert.ok(sidebar)
  assert.equal(sidebar.id, 'fish-life')
  assert.equal(sidebar.order, 30)
  assert.equal(typeof sidebar.label, 'function')
  assert.equal(sidebar.label(), 'panel.label')
  assert.ok(main)
  assert.equal(main.key, 'fish-life')
  assert.equal(typeof main.inject, 'function')
  const injected = main.inject()
  assert.equal(typeof injected.t, 'function')
  assert.equal(typeof injected.subscribeLocale, 'function')
  assert.equal(typeof injected.getLocaleSnapshot, 'function')
})

test('client dictionaries have matching Chinese and English keys', () => {
  const { dictionaries } = loadClient()
  assert.ok(dictionaries)
  const zh = Object.keys(dictionaries.zh).sort()
  const en = Object.keys(dictionaries.en).sort()
  assert.deepEqual(zh, en)
  assert.equal(dictionaries.zh['panel.label'], '超级困的大肥鱼')
  assert.equal(dictionaries.en['panel.label'], 'Super-sleepy big fish')
  assert.equal(dictionaries.zh['tab.notebook'], '记事本')
  assert.equal(dictionaries.en['tab.history'], 'History')
  assert.equal(dictionaries.zh['tab.settings'], '设置')
  assert.equal(dictionaries.en['tab.settings'], 'Settings')
  assert.equal(dictionaries.zh['kind.photo'], '照片')
  assert.equal(dictionaries.en['kind.photo'], 'Photo')
  for (const key of ['photo.group', 'photo.open', 'photo.alt']) {
    assert.equal(typeof dictionaries.zh[key], 'string', `missing zh ${key}`)
    assert.equal(typeof dictionaries.en[key], 'string', `missing en ${key}`)
  }
  for (const id of ['watch-video', 'read-dsh-chats', 'view-photos', 'journal', 'contact-boss', 'explore']) {
    for (const suffix of ['label', 'desc']) {
      const key = `settings.activity.${id}.${suffix}`
      assert.equal(typeof dictionaries.zh[key], 'string', `missing zh ${key}`)
      assert.equal(typeof dictionaries.en[key], 'string', `missing en ${key}`)
    }
  }
})

test('every literal t() key in the client exists in both dictionaries', () => {
  const { dictionaries } = loadClient()
  const source = fs.readFileSync(path.join(root, 'client.js'), 'utf8')
  const used = new Set([...source.matchAll(/\bt\('([^']+)'/g)].map((match) => match[1]))
  const missing = [...used].filter((key) => !(key in dictionaries.zh) || !(key in dictionaries.en))
  assert.deepEqual(missing, [])
  for (const prefix of ['phone.state.', 'phone.desc.', 'kind.', 'now.source.', 'status.sleep.']) {
    const keys = Object.keys(dictionaries.zh).filter((key) => key.startsWith(prefix))
    assert.ok(keys.length > 0, `expected ${prefix} keys`)
    for (const key of keys) assert.ok(key in dictionaries.en, `missing English ${key}`)
  }
})
