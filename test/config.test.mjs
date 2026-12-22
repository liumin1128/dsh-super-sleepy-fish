import test from 'node:test'
import assert from 'node:assert/strict'
import os from 'node:os'
import path from 'node:path'
import { normalizeConfig, expandPath } from '../lib/config.js'

test('normalizeConfig builds resolved durations and default data paths', () => {
  const config = normalizeConfig({ dataDir: '/tmp/fish-config-test', timezone: 'Asia/Shanghai', daytimeNapMinMinutes: 5, daytimeNapMaxMinutes: 120 }, { DSH_HOME: '/tmp/fish-dsh-home' })
  assert.equal(config.dataDir, '/tmp/fish-config-test')
  assert.equal(config.workspaceDir, '/tmp/fish-config-test/workspace')
  assert.equal(config.fixedSleepStartMinutes, 60)
  assert.equal(config.fixedSleepEndMinutes, 540)
  assert.equal(config.idleSleepDelayMs, 180000)
  assert.equal(config.daytimeNapMinMs, 300000)
  assert.equal(config.daytimeNapMaxMs, 7200000)
  assert.equal(config.bossAwayThresholdSeconds, 300)
  assert.equal(config.respectBossFocus, true)
  assert.equal(config.headlessChromePath, '')
  assert.ok(config.photoRoots.length > 0)
  assert.match(config.qqbotPrefsPath, /\.dsh-qqbot\/model-prefs\.json$/u)
})

test('default data directory lives under DSH home and expands tilde', () => {
  const prevHome = process.env.HOME
  assert.equal(expandPath('~/fish', '/home/alice'), '/home/alice/fish')
  const config = normalizeConfig({ timezone: 'UTC' }, { DSH_HOME: '/opt/dsh-home' })
  assert.equal(config.dataDir, path.join('/opt/dsh-home', 'super-sleepy-fish'))
  assert.equal(prevHome, process.env.HOME)
})

test('invalid tunables fail with descriptive config errors', () => {
  assert.throws(() => normalizeConfig({ fixedSleepStart: '25:00' }, {}), /fixedSleepStart/u)
  assert.throws(() => normalizeConfig({ fixedSleepStart: '01:00', fixedSleepEnd: '01:00' }, {}), /must differ/u)
  assert.throws(() => normalizeConfig({ daytimeNapMinMinutes: 30, daytimeNapMaxMinutes: 10 }, {}), /daytimeNapMaxMinutes/u)
  assert.throws(() => normalizeConfig({ notebookKeepChars: 5000, notebookArchiveAtChars: 4000 }, {}), /notebookKeepChars/u)
  assert.throws(() => normalizeConfig({ timezone: 'Mars/Olympus' }, {}), /timezone/u)
  assert.throws(() => normalizeConfig({ modelProvider: 'deepseek', model: '' }, {}), /together/u)
  assert.throws(() => normalizeConfig({ photoRoots: '~/Pictures' }, {}), /photoRoots/u)
  assert.throws(() => normalizeConfig({ bossAwayThresholdSeconds: 10 }, {}), /bossAwayThresholdSeconds/u)
  assert.throws(() => normalizeConfig({ respectBossFocus: 'yes' }, {}), /respectBossFocus/u)
  assert.throws(() => normalizeConfig({ headlessChromePath: 42 }, {}), /headlessChromePath/u)
})

test('model pair, boss open id and photo roots are kept when valid', () => {
  const config = normalizeConfig({
    timezone: 'Asia/Shanghai',
    dataDir: '/tmp/fish-config-test-2',
    modelProvider: 'deepseek',
    model: 'deepseek-chat',
    bossOpenId: 'OPENID',
    respectBossFocus: false,
    bossAwayThresholdSeconds: 120,
    headlessChromePath: '~/bin/chrome',
    photoRoots: ['~/Pictures/My Photos', '/tmp/other-photos'],
  }, {})
  assert.equal(config.modelProvider, 'deepseek')
  assert.equal(config.model, 'deepseek-chat')
  assert.equal(config.bossOpenId, 'OPENID')
  assert.equal(config.respectBossFocus, false)
  assert.equal(config.bossAwayThresholdSeconds, 120)
  assert.equal(config.headlessChromePath, path.join(os.homedir(), 'bin', 'chrome'))
  assert.equal(config.photoRoots[0], path.join(os.homedir(), 'Pictures', 'My Photos'))
  assert.equal(config.photoRoots[1], '/tmp/other-photos')
})
