import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { readFile } from 'node:fs/promises'
import { createAdminDispatcher, runAdminHelper } from '../lib/admin-service.js'
import { buildPythonEnv, managedPylibsDir } from '../lib/runtime-helpers.js'
import { __test } from '../lib/index.js'

const python = __test.resolvePython({})
process.env.PYTHONPATH = buildPythonEnv(process.env, managedPylibsDir()).PYTHONPATH || ''

test('admin-helper 完整往返：配置读写、人设、记忆 CRUD、召回模拟、预算、体检、计划与导出', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'hippo-admin-'))
  const dbPath = join(dir, 'mem.db')
  const configPath = join(dir, 'config.yaml')
  let restartedCount = 0

  const dispatch = createAdminDispatcher({
    python,
    dbPath,
    configPath,
    getRuntimeInfo: () => ({ pluginVersion: '1.2.0', ready: true, port: 8766 }),
    restartKernel: async () => { restartedCount += 1; return true },
  })

  try {
    // 1. config_get & config_save (masks api_key, preserves existing key, triggers kernel restart)
    const cfg0 = await dispatch('config_get')
    assert.equal(cfg0.ok, true)
    assert.equal(cfg0.config.extract.every_n_turns, 5)
    assert.equal(cfg0.runtime.pluginVersion, '1.2.0')

    const saved = await dispatch('config_save', {
      config: {
        extract: { every_n_turns: 3, prescreen_mode: 'off' },
        deepseek: { api_key: 'sk-' + 'test-' + 'a'.repeat(10) + 'abcd' },
        rank: { w_keyword: 0.65 },
      },
    })
    assert.equal(saved.ok, true)
    assert.equal(saved.restarted, true)
    assert.equal(restartedCount, 1)
    assert.equal(saved.config.extract.every_n_turns, 3)
    assert.equal(saved.config.extract.prescreen_mode, 'off')
    assert.equal(saved.config.rank.w_keyword, 0.65)
    assert.equal(saved.config.deepseek.api_key, '', '不应把明文 API key 返回给前端')
    assert.equal(saved.apiKeyInConfig, true)
    assert.match(saved.apiKeyMasked, /^sk-t\*+abcd$/)

    // Subsequent save without api_key preserves previously saved api_key
    const saved2 = await dispatch('config_save', {
      config: { pack: { memory_tokens: 800 } },
    })
    assert.equal(saved2.ok, true)
    assert.equal(saved2.apiKeyInConfig, true)
    assert.equal(saved2.config.pack.memory_tokens, 800)

    // Invalid config value is rejected cleanly
    const invalid = await dispatch('config_save', {
      config: { extract: { prescreen_mode: 'invalid_mode' } },
    })
    assert.equal(invalid.ok, false)
    assert.match(invalid.error, /校验失败/)

    // 2. persona_get & persona_save
    const p0 = await dispatch('persona_get')
    assert.equal(p0.ok, true)
    const p1 = await dispatch('persona_save', { text: '# 测试人设\n喜欢喝手冲咖啡。' })
    assert.equal(p1.ok, true)
    assert.ok(p1.tokens > 0)

    // 3. remember -> pin -> update_event -> recall_test -> export -> delete_event
    const rem = await dispatch('remember', {
      text: '我平时最喜欢喝冰燕麦拿铁，不加糖。',
      summary: '喜欢喝无糖冰燕麦拿铁',
      keywords: '咖啡 燕麦拿铁 不加糖',
      session: 's1',
      pinned: false,
    })
    assert.equal(rem.ok, true)
    assert.ok(rem.id > 0)

    const pinned = await dispatch('pin', { id: rem.id, pinned: true })
    assert.equal(pinned.ok, true)
    assert.equal(pinned.pinned, true)

    const updated = await dispatch('update_event', {
      id: rem.id,
      summary: '偏爱无糖冰燕麦拿铁',
      keywords: '咖啡 拿铁 燕麦 无糖',
    })
    assert.equal(updated.ok, true)
    assert.equal(updated.summary, '偏爱无糖冰燕麦拿铁')

    const recall = await dispatch('recall_test', { query: '我平时爱喝什么咖啡？', session: 's1' })
    assert.equal(recall.ok, true)
    assert.ok(recall.packedText.includes('偏爱无糖冰燕麦拿铁'))

    const expMd = await dispatch('export_memories', { format: 'markdown' })
    assert.equal(expMd.ok, true)
    assert.match(expMd.filename, /\.md$/)
    assert.ok(expMd.content.includes('偏爱无糖冰燕麦拿铁'))

    const expJson = await dispatch('export_memories', { format: 'json' })
    assert.equal(expJson.ok, true)
    const parsedExp = JSON.parse(expJson.content)
    assert.equal(parsedExp.events.length, 1)

    // 4. budget_status & budget_reset
    const bud = await dispatch('budget_status')
    assert.equal(bud.ok, true)
    assert.equal(typeof bud.limit, 'number')
    const budReset = await dispatch('budget_reset')
    assert.equal(budReset.ok, true)

    // 5. vitals, add_plan, dismiss_plan
    const plan = await dispatch('add_plan', {
      session: 's1',
      content: '提醒喝水',
      dueAt: Math.floor(Date.now() / 1000) + 3600,
    })
    assert.equal(plan.ok, true)
    const vitals = await dispatch('vitals', { session: 's1' })
    assert.equal(vitals.ok, true)
    assert.equal(vitals.plans.length, 1)
    assert.equal(typeof vitals.affect.joy, 'number')
    const dismissed = await dispatch('dismiss_plan', { id: plan.id })
    assert.equal(dismissed.ok, true)

    // 6. doctor & vacuum
    const doc = await dispatch('doctor')
    assert.equal(doc.ok, true)
    assert.ok(Array.isArray(doc.checks) && doc.checks.length >= 4)
    const vac = await dispatch('vacuum')
    assert.equal(vac.ok, true)

    // 7. delete_event (archive) & config_reset
    const del = await dispatch('delete_event', { id: rem.id, hard: false })
    assert.equal(del.ok, true)
    assert.equal(del.mode, 'archived')

    const reset = await dispatch('config_reset', { keepApiKey: true })
    assert.equal(reset.ok, true)
    assert.equal(reset.config.extract.every_n_turns, 5)
    assert.equal(reset.apiKeyInConfig, true)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})

test('runAdminHelper rejects unknown actions cleanly', async () => {
  const res = await runAdminHelper({ python, dbPath: '/tmp/unused.db', action: 'drop_database' })
  assert.equal(res.ok, false)
  assert.match(res.error, /不支持的操作/)
})

test('settings and board expose project links without automatic first-visit popups', async () => {
  const [clientSrc, boardExtSrc, readmeSrc] = await Promise.all([
    readFile(new URL('../lib/client.js', import.meta.url), 'utf8'),
    readFile(new URL('../lib/board-enhance.js', import.meta.url), 'utf8'),
    readFile(new URL('../README.md', import.meta.url), 'utf8'),
  ])
  assert.doesNotMatch(clientSrc, /hippo\.star_prompt\.v1|GentleStarModal/)
  assert.doesNotMatch(boardExtSrc, /hippo\.star_prompt\.v1|showFirstVisitStarPrompt/)
  assert.match(clientSrc, /https:\/\/github\.com\/Shoren-Syi\/dsh-plugin-xujie-memory/)
  assert.match(boardExtSrc, /https:\/\/github\.com\/Shoren-Syi\/dsh-plugin-xujie-memory/)
  // README.md uses absolute GitHub raw URLs for npmjs.com parity
  assert.doesNotMatch(readmeSrc, /src="docs\//)
  assert.doesNotMatch(readmeSrc, /\]\(docs\//)
  assert.match(readmeSrc, /https:\/\/raw\.githubusercontent\.com\/Shoren-Syi\/dsh-plugin-xujie-memory\/master\/docs\/assets\/hero-banner-zh\.svg/)
})

test('未安装 hippo-proxy 时优雅降级为纯 Node 配置/人设/体检模式，不抛 yaml Traceback', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'hippo-fallback-'))
  const dbPath = join(dir, 'mem.db')
  const configPath = join(dir, 'config.yaml')
  const dispatch = createAdminDispatcher({
    python: '/nonexistent/bare-python',
    dbPath,
    configPath,
    getRuntimeInfo: () => ({ pluginVersion: '1.2.1', ready: false, kernelInstalled: false, python: '/nonexistent/bare-python' }),
  })
  try {
    const cfg = await dispatch('config_get')
    assert.equal(cfg.ok, true)
    assert.equal(cfg.fallbackMode, true)
    assert.equal(cfg.kernelInstalled, false)
    assert.equal(cfg.config.extract.every_n_turns, 5)

    const saved = await dispatch('config_save', {
      config: { extract: { every_n_turns: 4 }, deepseek: { api_key: 'sk-' + 'fallback-99998888' } },
    })
    assert.equal(saved.ok, true)
    assert.equal(saved.config.extract.every_n_turns, 4)
    assert.equal(saved.apiKeyInConfig, true)
    assert.equal(saved.config.deepseek.api_key, '')

    const pSave = await dispatch('persona_save', { text: '# 降级测试人设' })
    assert.equal(pSave.ok, true)
    const pGet = await dispatch('persona_get')
    assert.equal(pGet.text, '# 降级测试人设')

    const doc = await dispatch('doctor')
    assert.equal(doc.ok, true)
    assert.equal(doc.kernelInstalled, false)
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
})
