import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import {
  ACTIVITY_IDS,
  DEFAULT_ACTIVITIES,
  DEFAULT_SETTINGS,
  mergeSettings,
  normalizeLoadedSettings,
  PERSONA_MAX_CHARS,
  SettingsStore,
  SettingsValidationError,
} from '../lib/settings.js'

test('default settings enable every autonomous activity with energy 30 and an empty persona', () => {
  assert.equal(DEFAULT_SETTINGS.energy, 30)
  assert.equal(DEFAULT_SETTINGS.personaPrompt, '')
  assert.equal(PERSONA_MAX_CHARS, 10000)
  assert.equal(ACTIVITY_IDS.length, 6)
  assert.deepEqual(Object.keys(DEFAULT_ACTIVITIES), [...ACTIVITY_IDS])
  assert.ok(Object.values(DEFAULT_ACTIVITIES).every(Boolean))
})

test('mergeSettings validates and merges persona, energy and activity toggles', () => {
  const next = mergeSettings(DEFAULT_SETTINGS, {
    personaPrompt: '  说话像一颗软糖，但别丢掉安全边界。 \n',
    energy: 87,
    activities: { 'watch-video': false, 'read-dsh-chats': true },
  })
  assert.equal(next.personaPrompt, '说话像一颗软糖，但别丢掉安全边界。')
  assert.equal(next.energy, 87)
  assert.equal(next.activities['watch-video'], false)
  assert.equal(next.activities['read-dsh-chats'], true)
  assert.equal(next.activities['view-photos'], true)
  assert.equal(DEFAULT_SETTINGS.energy, 30, 'merge must not mutate the default settings')
  assert.equal(DEFAULT_ACTIVITIES['watch-video'], true)
})

test('invalid settings are rejected with descriptive codes', () => {
  assert.throws(() => mergeSettings(DEFAULT_SETTINGS, null), (error) => error instanceof SettingsValidationError && error.code === 'settings-shape')
  assert.throws(() => mergeSettings(DEFAULT_SETTINGS, { nope: 1 }), (error) => error.code === 'unknown-field')
  assert.throws(() => mergeSettings(DEFAULT_SETTINGS, { personaPrompt: 42 }), (error) => error.code === 'invalid-persona')
  assert.throws(() => mergeSettings(DEFAULT_SETTINGS, { personaPrompt: 'x'.repeat(PERSONA_MAX_CHARS + 1) }), (error) => error.code === 'invalid-persona')
  const longest = mergeSettings(DEFAULT_SETTINGS, { personaPrompt: ` ${'x'.repeat(PERSONA_MAX_CHARS)} ` })
  assert.equal(longest.personaPrompt.length, 10000, '10000 characters must be accepted after trimming')
  for (const energy of [-1, 101, 30.5, '30', null]) {
    assert.throws(() => mergeSettings(DEFAULT_SETTINGS, { energy }), (error) => error.code === 'invalid-energy')
  }
  assert.throws(() => mergeSettings(DEFAULT_SETTINGS, { activities: [] }), (error) => error.code === 'invalid-activities')
  assert.throws(() => mergeSettings(DEFAULT_SETTINGS, { activities: { unknown: true } }), (error) => error.code === 'unknown-activity')
  assert.throws(() => mergeSettings(DEFAULT_SETTINGS, { activities: { 'watch-video': 'yes' } }), (error) => error.code === 'invalid-activity-value')
})

test('normalizeLoadedSettings is tolerant while settings files are saved and reloaded', async () => {
  const parsed = normalizeLoadedSettings({
    personaPrompt: ' 只做温柔的小鱼 ',
    energy: 101,
    activities: { 'view-photos': false, 'watch-video': 'bad', extra: false },
  })
  assert.equal(parsed.personaPrompt, '只做温柔的小鱼')
  assert.equal(parsed.energy, 30, 'an invalid stored energy falls back to the default')
  assert.equal(parsed.activities['view-photos'], false)
  assert.equal(parsed.activities['watch-video'], true)
  assert.equal('extra' in parsed.activities, false)

  const dir = await fs.mkdtemp(path.join(os.tmpdir(), 'fish-settings-'))
  try {
    const file = path.join(dir, 'settings.json')
    const store = new SettingsStore(file, { now: () => 123456789 })
    assert.equal((await store.init()).missing, true)
    assert.equal(store.getSnapshot().energy, 30)
    const saved = await store.savePatch({ energy: 0, activities: { 'watch-video': false } })
    assert.equal(saved.energy, 0)
    assert.equal(saved.updatedAt, 123456789)
    assert.equal(saved.activities['watch-video'], false)
    const raw = JSON.parse(await fs.readFile(file, 'utf8'))
    assert.equal(raw.energy, 0)
    assert.equal(raw.activities['watch-video'], false)
    const second = new SettingsStore(file)
    await second.init()
    assert.equal(second.getSnapshot().energy, 0)
    assert.equal(second.getSnapshot().activities['watch-video'], false)

    await fs.writeFile(file, '{not json', 'utf8')
    const recovered = new SettingsStore(file)
    const result = await recovered.init()
    assert.equal(result.recovered, true)
    assert.equal(recovered.getSnapshot().energy, 30)
  } finally {
    await fs.rm(dir, { recursive: true, force: true })
  }
})
