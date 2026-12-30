import assert from 'node:assert/strict'
import { test } from 'node:test'
import { createServer } from 'node:net'
import { createServer as httpServer } from 'node:http'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as delay } from 'node:timers/promises'
import { apply } from '../lib/index.js'
import { buildPythonEnv, createPythonResolver, createTurnQueue, extractionSettings, managedPylibsDir, resolveApiKey, resolvePython } from '../lib/runtime-helpers.js'
import { createAdminDispatcher } from '../lib/admin-service.js'
import { openPendingStore } from '../lib/pending-store.js'
import { createQQBridge } from '../lib/qq/bridge.js'
import { injectBoardEnhancement, validateProxyTarget } from '../lib/board-routes.js'

function folder(t) {
  const dir = mkdtempSync(join(tmpdir(), 'hippo-临时测试-'))
  t.after(() => rmSync(dir, { force: true, recursive: true, maxRetries: 5 }))
  return dir
}

test('offline settings round-trip, alias masking, partial saves, explicit clear and broken YAML', async t => {
  const dir = folder(t)
  const path = join(dir, 'config.yaml')
  const key = 'sk-' + 'example-12345678'
  writeFileSync(path, 'upstream:\n  api_key: "' + key + '"\n  model: custom\ncustom: {a: 42}\n')
  const dispatch = createAdminDispatcher({ dbPath: join(dir, 'mem.db'), python: '' })
  const [a, b] = await Promise.all([
    dispatch('config_save', { config: { extract: { every_n_turns: 3 } } }),
    dispatch('config_save', { config: { pack: { memory_tokens: 900 } } }),
  ])
  const state = await dispatch('config_get')
  assert.equal(JSON.stringify([a, b, state]).includes(key), false)
  assert.equal(state.apiKeyInConfig, true)
  assert.equal(state.config.deepseek.model, 'custom')
  assert.equal(state.config.custom.a, 42)
  assert.equal(state.config.extract.every_n_turns, 3)
  assert.equal(state.config.pack.memory_tokens, 900)
  assert.equal(state.defaults.extract.every_n_turns, 5)
  const reset = await dispatch('config_reset', { keepApiKey: true })
  assert.equal(reset.apiKeyInConfig, true)
  assert.equal(reset.config.deepseek.api_key, '')
  assert.equal((await dispatch('config_save', { config: {}, clearApiKey: true })).apiKeyInConfig, false)
  assert.equal(readFileSync(path, 'utf8').includes(key), false)
  writeFileSync(path, 'bad: [')
  assert.equal((await dispatch('config_save', { config: {} })).ok, false)
  assert.equal(readFileSync(path, 'utf8'), 'bad: [')
})

test('disabled extraction and third-party URLs never receive DSH credentials', async t => {
  const dir = folder(t)
  const path = join(dir, 'config.yaml')
  const config = { dbPath: join(dir, 'mem.db') }
  let called = 0
  const ctx = { get() { called++; return { resolve: () => ({ value: 'host-key' }) } } }
  writeFileSync(path, 'extract: {enabled: false}\ndeepseek: {api_key: local-key}')
  assert.equal((await extractionSettings(ctx, { ...config, apiKey: 'direct' }, path, {})).key, '')
  writeFileSync(path, 'xujie: {economy: false}\ndeepseek: {base_url: "http://localhost:8888"}')
  assert.equal((await extractionSettings(ctx, config, path, {})).key, '')
  writeFileSync(path, '# api_key: ignored\ndeepseek: {api_key: local-key}')
  assert.equal((await extractionSettings(ctx, config, path, {})).key, '')
  writeFileSync(path, 'xujie: {economy: false}\ndeepseek: {api_key: local-key}')
  assert.equal((await extractionSettings(ctx, config, path, {})).key, 'local-key')
  if (!process.env.HIPPO_API_KEY && !process.env.DEEPSEEK_API_KEY) assert.equal(resolveApiKey(config), 'local-key')
  assert.equal(called, 0)
})

test('runtime discovery shares pending work and caches results until explicit refresh', async t => {
  let probes = 0
  const discover = createPythonResolver({}, '', join(folder(t), 'mem.db'), async () => { probes++; return 0 })
  const all = await Promise.all([discover(), discover(), discover()])
  assert.ok(all.every(x => x.installed))
  await discover()
  assert.equal(probes, 1)
  await discover(true)
  assert.equal(probes, 2)
})

test('concurrent queue overflow does not remove the next turn, 422 does not block subsequent turns', async () => {
  const calls = []
  let release
  const wait = new Promise(resolve => { release = resolve })
  const q = createTurnQueue({
    max: 2,
    send: async item => {
      calls.push(item.id)
      if (item.id === 1) await wait
      if (item.id === 2) throw Object.assign(new Error('422'), { permanent: true })
    },
  })
  q.push({ id: 1 })
  q.push({ id: 2 })
  const job = q.flush()
  q.push({ id: 3 })
  release()
  await job
  await q.stop()
  assert.deepEqual(calls, [1, 2, 3])
  assert.equal(q.size, 0)
})

test('multiple live profiles never replay each other’s pending files', t => {
  const db = join(folder(t), 'mem.db')
  const open = () => openPendingStore(db, assert.fail)
  const a = open()
  const first = { session: 's1', role: 'user', text: 'a', at: 1 }
  a.save([first])
  const b = open()
  assert.deepEqual(b.initial, [])
  b.save([{ ...first, text: 'b' }])
  a.close()
  const c = open()
  assert.deepEqual(c.initial, [first])
  c.save([])
  c.close()
  b.close()
  const d = open()
  assert.equal(d.initial[0].text, 'b')
  d.close()
})

test('QQ bridge poller is single-instance and disposed exactly once', async () => {
  let created = 0, cleared = 0
  const bridge = createQQBridge({
    timer: () => ++created, clearTimer: () => ++cleared,
    fetchJson: async () => ({ ok: true, settings: null }), createRuntime: async () => null,
  })
  bridge.start()
  bridge.start()
  await bridge.dispose()
  await bridge.dispose()
  bridge.start()
  assert.equal(created, 1)
  assert.equal(cleared, 1)
})

test('the board passes explicit record identity and refreshes changes without count changes', () => {
  const html = injectBoardEnhancement('<body><script>body.innerHTML = head + main + meta + extra;const changed = fp !== state.fingerprint;</script></body>')
  assert.match(html, /body\.hippoDetail = \{ kind, record/)
  assert.match(html, /manual === true/)
  assert.equal(validateProxyTarget('/restore?name=mem-20261101-010203.db', 'POST'), '/restore?name=mem-20261101-010203.db')
  for (const name of ['foo%2Fbar.db', 'C%3Afile.db', 'a.db&name=b.db', 'a.yml']) {
    assert.equal(validateProxyTarget('/restore?name=' + name, 'POST'), null)
  }
})

function mount(config) {
  const callbacks = new Map(), routes = new Map(), dispose = []
  const ctx = {
    on: (name, cb) => callbacks.set(name, cb),
    inject: (keys, cb) => { if (keys.includes('connection')) cb(ctx) },
    effect: fn => dispose.push(fn()),
    connection: { fetch: { register: route => { routes.set(route.path, route); return () => routes.delete(route.path) } } },
  }
  apply(ctx, config)
  const rpc = async (action, params) => (await routes.get('/api/hippo.admin').fetch({
    json: async () => ({ action, params }),
  })).json()
  return {
    callbacks, rpc, routes,
    async close() { for (const fn of dispose.reverse()) await fn() },
  }
}

test('real kernel: unavailable port → durable replay on restart, no extraction, newest assembly wins', { timeout: 30000 }, async t => {
  const dir = folder(t)
  const dbPath = join(dir, 'mem.db')
  writeFileSync(join(dir, 'config.yaml'), 'extract:\n  enabled: false\n')
  const pythonPath = resolvePython()
  const prev = process.env.PYTHONPATH
  process.env.PYTHONPATH = buildPythonEnv(process.env, managedPylibsDir()).PYTHONPATH || ''
  t.after(() => {
    if (prev == null) delete process.env.PYTHONPATH
    else process.env.PYTHONPATH = prev
  })
  const occupied = createServer()
  await new Promise(resolve => occupied.listen(0, '127.0.0.1', resolve))
  const cfg = { dbPath, port: occupied.address().port, pythonPath, apiKey: 'must-not-be-used' }
  const first = mount(cfg)
  const event = first.callbacks.get('session/event')
  event({ header: { id: 's1' } }, { type: 'user/message', data: { content: 'first' } })
  event('s1', { type: 'assistant/message', data: { message: { content: 'second' } } })
  event('s1', { type: 'user/message', data: { source: { kind: 'runtime-context' }, content: 'ignore' } })
  await first.close()
  await new Promise(resolve => occupied.close(resolve))
  const host = mount(cfg)
  t.after(() => host.close())
  const data = await (await host.routes.get('/api/hippo.board.data').fetch()).json()
  assert.equal(data.ok, true)
  for (let i = 0; i < 80 && (await host.rpc('runtime_info')).pendingTurns; i++) await delay(50)
  const snapshot = await (await host.routes.get('/api/hippo.board.data').fetch()).json()
  assert.equal(snapshot.counts.turns, 2)
  assert.equal(snapshot.turns[0].session, 's1')
  assert.equal(snapshot.extraction_configured, false)
  assert.equal((await host.rpc('extract_now')).ok, false)
  const inbox = host.callbacks.get('agent/inbox/inserted')
  const prompt = host.callbacks.get('system-prompt/assemble')
  const agent = { session: { id: 's1' } }
  const render = async () => (await prompt({}, { agent }, async () => ({
    sections: [{ name: 'hippocampus-deepseek', text: '' }],
  }))).sections[0].text
  const realFetch = globalThis.fetch
  let finish
  const old = new Promise(resolve => { finish = resolve })
  t.mock.method(globalThis, 'fetch', async (url, init) => {
    if (!url.endsWith('/assemble')) return realFetch(url, init)
    const text = JSON.parse(init.body).text
    if (text === 'old') await old
    if (text === 'failure') return Response.json({ ok: false })
    return Response.json({ ok: true, text })
  })
  inbox({ agent, message: { content: 'old' } })
  inbox({ agent, message: { content: 'new' } })
  assert.equal(await render(), 'new')
  finish()
  await delay(10)
  assert.equal(await render(), 'new')
  inbox({ agent, message: { content: 'failure' } })
  assert.equal(await render(), '')
})

test('DSH events → local model fixture → stored event → literal prompt; disabling extraction stops calls', { timeout: 35000 }, async t => {
  const requests = []
  const server = httpServer(async (req, res) => {
    const chunks = []
    for await (const c of req) chunks.push(c)
    requests.push({ path: req.url, auth: req.headers.authorization, body: JSON.parse(Buffer.concat(chunks)) })
    const content = JSON.stringify({
      events: [{ raw: '我住在深圳', summary: '用户住在深圳', keywords: ['深圳'], entities: [], time_hint: '', arousal: 0.1 }],
      facts: [{ entity: '用户', key: 'city', value: '深圳' }], traits: [], plans: [], doubts: [], affect_delta: {},
    })
    res.setHeader('content-type', 'application/json')
    res.end(JSON.stringify({ id: 'local', model: 'fixture', object: 'chat.completion', created: 1,
      choices: [{ index: 0, message: { role: 'assistant', content }, finish_reason: 'stop' }],
      usage: { prompt_tokens: 500, completion_tokens: 80 } }))
  })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  const dir = folder(t)
  const previous = process.env.PYTHONPATH
  const bypass = process.env.NO_PROXY
  process.env.PYTHONPATH = buildPythonEnv(process.env, managedPylibsDir()).PYTHONPATH || ''
  process.env.NO_PROXY = '127.0.0.1,localhost'
  t.after(() => {
    server.close()
    if (previous == null) delete process.env.PYTHONPATH
    else process.env.PYTHONPATH = previous
    if (bypass == null) delete process.env.NO_PROXY
    else process.env.NO_PROXY = bypass
  })
  writeFileSync(join(dir, 'config.yaml'), JSON.stringify({
    xujie: { economy: false },
    deepseek: { base_url: 'http://127.0.0.1:' + server.address().port, api_key: 'fake-local-key', extract_model: 'fixture' },
    extract: { every_n_turns: 1, first_extract_user_turns: 1, prescreen_mode: 'off', retries: 0 },
    digest: { enabled: false },
  }))
  const host = mount({ dbPath: join(dir, 'mem.db'), pythonPath: resolvePython() })
  t.after(() => host.close())
  const event = host.callbacks.get('session/event')
  const board = async () => (await host.routes.get('/api/hippo.board.data').fetch()).json()
  event('s1', { type: 'user/message', data: { content: [{ type: 'text', text: '我住在深圳' }] } })
  event('s1', { type: 'assistant/message', data: { message: { content: [
    { type: 'thinking', text: 'hidden-reasoning' }, { type: 'text', text: '好的，记下了。' },
  ] } } })
  let snap = await board()
  for (let i = 0; i < 60 && !snap.events?.length; i++) { await delay(100); snap = await board() }
  assert.equal(requests.length, 1)
  assert.equal(requests[0].path, '/v1/chat/completions')
  assert.equal(requests[0].auth, 'Bearer fake-local-key')
  assert.equal(requests[0].body.model, 'fixture')
  assert.doesNotMatch(JSON.stringify(requests), /hidden-reasoning/)
  assert.equal(snap.events[0].summary, '用户住在深圳')
  const agent = { session: 's1' }
  host.callbacks.get('agent/inbox/inserted')({ agent, message: { content: '我住在哪个城市，深圳吗？' } })
  const prompt = await host.callbacks.get('system-prompt/assemble')({}, { agent }, async () => ({
    sections: [{ name: 'hippocampus-deepseek', text: '' }],
  }))
  assert.match(prompt.sections[0].text, /深圳/)
  const saved = await host.rpc('config_save', { config: { extract: { enabled: false } } })
  assert.ok(saved.restarted)
  assert.equal(saved.runtime.extractConfigured, false)
  event('s1', { type: 'user/message', data: { content: '这段只留本地' } })
  event('s1', { type: 'assistant/message', data: { content: '明白' } })
  for (let i = 0; i < 80 && (await host.rpc('runtime_info')).pendingTurns; i++) await delay(50)
  assert.equal((await board()).counts.turns, 4)
  assert.equal((await host.rpc('extract_now')).ok, false)
  assert.equal(requests.length, 1)
})

test('cost-first defaults: ordinary dialogue, compact prompts, passive correction, no paid request', { timeout: 45000 }, async t => {
  let calls = 0
  const server = httpServer((_req, res) => { calls++; res.writeHead(403); res.end() })
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve))
  t.after(() => server.close())
  const dir = folder(t)
  const previous = process.env.PYTHONPATH
  process.env.PYTHONPATH = buildPythonEnv(process.env, managedPylibsDir()).PYTHONPATH || ''
  t.after(() => {
    if (previous == null) delete process.env.PYTHONPATH
    else process.env.PYTHONPATH = previous
  })
  writeFileSync(join(dir, 'config.yaml'), JSON.stringify({
    deepseek: { base_url: 'http://127.0.0.1:' + server.address().port, api_key: 'fake-billing-key' },
    extract: { every_n_turns: 1, first_extract_user_turns: 1, prescreen_mode: 'off', retries: 0 },
  }))
  const host = mount({ dbPath: join(dir, 'mem.db'), pythonPath: resolvePython(), apiKey: 'fake-plugin-key' })
  t.after(() => host.close())
  const agent = { session: 's-local' }
  const push = (role, content) => host.callbacks.get('session/event')(agent.session, {
    type: role + '/message', data: { content },
  })
  const waitQueue = async () => {
    for (let i = 0; i < 150 && (await host.rpc('runtime_info')).pendingTurns; i++) await delay(45)
    assert.equal((await host.rpc('runtime_info')).pendingTurns, 0)
  }
  const prompt = async (query, active = true) => {
    host.callbacks.get('agent/inbox/inserted')({ agent, message: { content: query } })
    return (await host.callbacks.get('system-prompt/assemble')({}, { agent }, async () => ({
      sections: [{ name: 'hippocampus-deepseek', text: '', retire: !active }],
    }))).sections[0].text
  }
  const chat = async (query, reply) => {
    push('user', query)
    const text = await prompt(query)
    push('assistant', reply)
    await waitQueue()
    return text
  }
  const first = await host.rpc('feedback_get')
  assert.equal(first.options?.economy, true, JSON.stringify(first))
  assert.equal((await host.rpc('runtime_info')).extractConfigured, false)
  assert.equal((await host.rpc('runtime_info')).extractLocal, true)
  assert.equal(await chat('我住在杭州。', '好，记住了。'), '')
  assert.match(await chat('我住在哪个城市？', '你现在住在杭州。'), /杭州/)
  await chat('记错了，不是杭州，是苏州。', '明白，现在是苏州。')
  const after = await chat('我住在哪里？', '你现在住在苏州。')
  assert.match(after, /苏州/)
  assert.doesNotMatch(after, /杭州/)
  assert.equal(await chat('谢谢', '不客气。'), '')
  const history = await host.rpc('feedback_get')
  assert.equal(history.labels.length, 0)
  assert.equal(history.statistics.corrections, 1, JSON.stringify(history))
  assert.equal(history.recent.length, 5)
  assert.ok(history.statistics.tokens > 0 && history.statistics.tokens <= 200 * 5)
  assert.equal(history.statistics.localNotes, 2)
  assert.equal(history.recent[1].items.length, 1)
  assert.equal(history.recent[1].items[0].summary.includes('苏州'), true)
  await prompt('我住哪儿来着？', false)
  assert.equal((await host.rpc('feedback_get')).recent.length, 5)
  const res = await host.rpc('config_save', { config: { xujie: { history: false, prompt_tokens: 100 } } })
  assert.ok(res.restarted)
  assert.equal(res.config.xujie.history, false)
  assert.match(await chat('我住在哪个城市？', '苏州。'), /苏州/)
  assert.equal((await host.rpc('feedback_get')).recent.length, 5)
  assert.equal((await host.rpc('extract_now')).ok, false)
  assert.equal(calls, 0)
})
