import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import vm from 'node:vm'
import { registerBoardRoutes, validateProxyTarget, injectBoardEnhancement } from '../lib/board-routes.js'

test('board routes return real data, fail closed, inject enhancement, and dispose', async () => {
  const routes = new Map()
  const connection = { fetch: { register(route) {
    routes.set(route.path, route)
    return async () => routes.delete(route.path)
  } } }
  let available = true
  const dispose = registerBoardRoutes(connection, {
    fetchBoard: async () => '<html><title>记忆看板</title><body>ok</body></html>',
    load: async () => { if (!available) throw new Error('internal secret'); return { ok: true, counts: { events: 7 } } },
    proxyKernel: async ({ method, path }) => ({ status: 200, contentType: 'application/json', bodyText: JSON.stringify({ ok: true, method, path }) }),
    admin: async (action, params) => ({ ok: true, action, params }),
  })

  const page = await routes.get('/api/hippo.board').fetch()
  assert.equal(page.status, 200)
  const pageText = await page.text()
  assert.match(pageText, /记忆看板/)
  assert.match(pageText, /\/api\/hippo\.board\.ext\.js/)

  const ext = await routes.get('/api/hippo.board.ext.js').fetch()
  assert.equal(ext.status, 200)
  assert.match(await ext.text(), /hxBtnReview/)
  const review = await routes.get('/api/hippo.review').fetch()
  assert.equal(review.headers.get('cache-control'), 'no-store')
  assert.match(await review.text(), /hippo\.review\.js/)
  const reviewScript = await (await routes.get('/api/hippo.review.js').fetch()).text()
  assert.doesNotMatch(reviewScript, /innerHTML/)
  assert.match(reviewScript, /evaluate_personal/)
  new vm.Script(reviewScript)

  assert.equal((await (await routes.get('/api/hippo.board.data').fetch()).json()).counts.events, 7)

  // Proxy allowlist works for permitted routes and rejects disallowed ones
  const okProxy = await routes.get('/api/hippo.proxy').fetch({
    method: 'GET',
    url: 'http://127.0.0.1/api/hippo.proxy?path=%2Fstats',
  })
  assert.equal(okProxy.status, 200)
  assert.equal((await okProxy.json()).path, '/stats')

  const badProxy = await routes.get('/api/hippo.proxy').fetch({
    method: 'GET',
    url: 'http://127.0.0.1/api/hippo.proxy?path=%2Fetc%2Fpasswd',
  })
  assert.equal(badProxy.status, 400)

  // Admin RPC route dispatches actions cleanly
  const adminRes = await routes.get('/api/hippo.admin').fetch({
    method: 'POST',
    json: async () => ({ action: 'runtime_info', params: { x: 1 } }),
  })
  assert.equal(adminRes.status, 200)
  assert.deepEqual(await adminRes.json(), { ok: true, action: 'runtime_info', params: { x: 1 } })

  available = false
  const failure = await routes.get('/api/hippo.board.data').fetch()
  assert.equal(failure.status, 503)
  assert.doesNotMatch(await failure.text(), /internal secret/)

  await dispose()
  assert.equal(routes.size, 0)
})

test('validateProxyTarget strictly enforces allowlist and blocks traversal/SSRF', () => {
  assert.equal(validateProxyTarget('/stats', 'GET'), '/stats')
  assert.equal(validateProxyTarget('/restore?name=mem.db', 'POST'), '/restore?name=mem.db')
  assert.equal(validateProxyTarget('/qq/settings', 'DELETE'), '/qq/settings')
  assert.equal(validateProxyTarget('/stats', 'POST'), null)
  assert.equal(validateProxyTarget('//evil.com/stats', 'GET'), null)
  assert.equal(validateProxyTarget('/../stats', 'GET'), null)
  assert.equal(validateProxyTarget('http://evil.com/stats', 'GET'), null)
  assert.equal(validateProxyTarget('/unknown', 'GET'), null)
})

test('injectBoardEnhancement is idempotent', () => {
  const once = injectBoardEnhancement('<html><body>hi</body></html>')
  const twice = injectBoardEnhancement(once)
  assert.equal(once, twice)
  assert.match(once, /\/api\/hippo\.board\.ext\.js.*<\/body>/s)
})

test('client registers DSH panel, sidebar launcher, settings section, and settings icon', async () => {
  const source = await readFile(new URL('../lib/client.js', import.meta.url), 'utf8')
  let plugin
  const react = {
    Fragment: Symbol('Fragment'),
    createElement: (type, props, ...children) => ({ type, props, children }),
    useState: (init) => [typeof init === 'function' ? init() : init, () => {}],
    useEffect: () => {},
    useCallback: (fn) => fn,
    useMemo: (fn) => fn(),
    useRef: (v) => ({ current: v }),
  }
  vm.runInNewContext(source, { window: { __ModuleLoader__: { load: ({ factory }) => { plugin = factory(() => react) } } } })
  const registrations = []
  plugin.apply({
    slots: {
      inject: (_slot, callback) => callback(),
      register: (spec, component) => registrations.push({ spec, component }),
    },
  })
  assert.equal(registrations.length, 4)
  assert.equal(registrations[0].spec.name, 'main')
  assert.equal(registrations[0].component().props.src, '/api/hippo.board')
  assert.equal(registrations[1].spec.name, 'sidebar.panellist')
  assert.equal(registrations[1].spec.label, '记忆')
  assert.equal(registrations[2].spec.name, 'settings.section')
  assert.equal(registrations[2].spec.label, '海马体记忆')
  assert.equal(registrations[3].spec.name, 'settings.section.icon')
  assert.equal(registrations[3].spec.id, registrations[2].spec.id)
})
