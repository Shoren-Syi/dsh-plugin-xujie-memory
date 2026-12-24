import { readFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const LIB_DIR = dirname(fileURLToPath(import.meta.url))
const DEFAULT_ENHANCE_PATH = join(LIB_DIR, 'board-enhance.js')
const ENHANCE_TAG = '<script src="/api/hippo.board.ext.js" defer></script>'

const PROXY_ALLOWLIST = new Map([
  ['/health', new Set(['GET'])],
  ['/stats', new Set(['GET'])],
  ['/backup', new Set(['POST'])],
  ['/backups', new Set(['GET'])],
  ['/restore', new Set(['POST'])],
  ['/maintain', new Set(['POST'])],
  ['/extract', new Set(['POST'])],
  ['/qq/settings/active', new Set(['GET'])],
  ['/qq/settings', new Set(['POST', 'DELETE'])],
  ['/qq/budget/configure', new Set(['POST'])],
  ['/qq/budget/status', new Set(['GET'])],
])

export function injectBoardEnhancement(html) {
  const text = String(html || '')
  if (!text || text.includes('/api/hippo.board.ext.js')) return text
  const idx = text.lastIndexOf('</body>')
  if (idx >= 0) {
    return `${text.slice(0, idx)}${ENHANCE_TAG}\n${text.slice(idx)}`
  }
  return `${text}\n${ENHANCE_TAG}\n`
}

export function validateProxyTarget(rawTarget, method) {
  const m = String(method || 'GET').toUpperCase()
  const raw = String(rawTarget || '').trim()
  if (!raw.startsWith('/') || raw.startsWith('//') || raw.includes('\\') || raw.includes('..')) {
    return null
  }
  let parsed
  try {
    parsed = new URL(raw, 'http://127.0.0.1')
  } catch {
    return null
  }
  if (parsed.origin !== 'http://127.0.0.1') return null
  const allowedMethods = PROXY_ALLOWLIST.get(parsed.pathname)
  if (!allowedMethods || !allowedMethods.has(m)) return null
  return `${parsed.pathname}${parsed.search}`
}

async function readJsonBody(request) {
  if (!request) return null
  if (typeof request.json === 'function') {
    try {
      return await request.json()
    } catch {
      return null
    }
  }
  if (typeof request.text === 'function') {
    try {
      const txt = await request.text()
      return txt ? JSON.parse(txt) : null
    } catch {
      return null
    }
  }
  return null
}

/** Register only on DSH Connection's owner-authenticated Fetch channel. */
export function registerBoardRoutes(
  connection,
  { boardPath, fetchBoard, load, proxyKernel, admin, enhancePath = DEFAULT_ENHANCE_PATH } = {},
) {
  const routes = [
    {
      path: '/api/hippo.board', methods: ['GET'], requestBody: 'buffered',
      fetch: async () => {
        try {
          const html = typeof fetchBoard === 'function'
            ? await fetchBoard()
            : await readFile(boardPath, 'utf8')
          return new Response(injectBoardEnhancement(html), {
            headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' },
          })
        } catch {
          return new Response('记忆看板暂不可用', { status: 503 })
        }
      },
    },
    {
      path: '/api/hippo.board.ext.js', methods: ['GET'], requestBody: 'buffered',
      fetch: async () => {
        try {
          const js = await readFile(enhancePath, 'utf8')
          return new Response(js, {
            headers: {
              'content-type': 'application/javascript; charset=utf-8',
              'cache-control': 'no-store',
              'x-content-type-options': 'nosniff',
            },
          })
        } catch {
          return new Response('', {
            status: 200,
            headers: { 'content-type': 'application/javascript; charset=utf-8', 'cache-control': 'no-store' },
          })
        }
      },
    },
    {
      path: '/api/hippo.board.data', methods: ['GET'], requestBody: 'buffered',
      fetch: async () => {
        try {
          return Response.json(await load(), { headers: { 'cache-control': 'no-store' } })
        } catch {
          return Response.json({ ok: false, error: '记忆内核暂不可用' }, { status: 503 })
        }
      },
    },
    {
      path: '/api/hippo.proxy', methods: ['GET', 'POST', 'DELETE'], requestBody: 'buffered',
      fetch: async (request) => {
        if (typeof proxyKernel !== 'function') {
          return Response.json({ ok: false, error: '内核代理未启用' }, { status: 503 })
        }
        const method = String(request?.method || 'GET').toUpperCase()
        let targetRaw = ''
        try {
          const url = new URL(String(request?.url || ''), 'http://127.0.0.1')
          targetRaw = url.searchParams.get('path') || ''
        } catch {
          targetRaw = ''
        }
        const target = validateProxyTarget(targetRaw, method)
        if (!target) {
          return Response.json({ ok: false, error: '不允许的内核路径或方法' }, { status: 400 })
        }
        let bodyText
        if (method !== 'GET' && method !== 'DELETE' && typeof request?.text === 'function') {
          try {
            bodyText = await request.text()
          } catch {
            bodyText = undefined
          }
        }
        try {
          const upstream = await proxyKernel({ method, path: target, bodyText })
          return new Response(upstream.bodyText, {
            status: upstream.status,
            headers: {
              'content-type': upstream.contentType || 'application/json; charset=utf-8',
              'cache-control': 'no-store',
            },
          })
        } catch {
          return Response.json({ ok: false, error: '记忆内核暂不可用' }, { status: 503 })
        }
      },
    },
    {
      path: '/api/hippo.admin', methods: ['POST'], requestBody: 'buffered',
      fetch: async (request) => {
        if (typeof admin !== 'function') {
          return Response.json({ ok: false, error: '管理接口未启用' }, { status: 503 })
        }
        const payload = await readJsonBody(request)
        if (!payload || typeof payload !== 'object' || typeof payload.action !== 'string') {
          return Response.json({ ok: false, error: '请求体必须包含合法的 action' }, { status: 400 })
        }
        try {
          const result = await admin(payload.action, payload.params || {})
          return Response.json(result, {
            status: result?.ok === false && result?.status ? result.status : 200,
            headers: { 'cache-control': 'no-store' },
          })
        } catch {
          return Response.json({ ok: false, error: '管理操作执行失败' }, { status: 500 })
        }
      },
    },
  ]
  const dispose = []
  try {
    for (const route of routes) dispose.push(connection.fetch.register(route))
  } catch (error) {
    for (const remove of dispose) void remove()
    throw error
  }
  return async () => { await Promise.all(dispose.map(remove => remove())) }
}
