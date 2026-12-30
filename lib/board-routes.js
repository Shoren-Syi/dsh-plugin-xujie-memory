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

// Upstream counts include archived events, retired facts and resolved doubts.
// Keep raw totals available to API callers, but label the visible snapshot.
export function boardSnapshot(snapshot, extraction = {}) {
  if (!snapshot?.ok || !snapshot.counts) return snapshot
  const counts = { ...snapshot.counts }
  const tiers = { hot: 0, warm: 0, cold: 0 }
  for (const key of ['events', 'facts', 'entities', 'doubts']) {
    if (Array.isArray(snapshot[key])) counts[key] = snapshot[key].length
  }
  for (const event of snapshot.events || []) {
    const tier = ['hot', 'warm', 'cold'][event.tier - 1]
    if (tier) tiers[tier]++
  }
  return {
    ...snapshot, counts, tiers, storedCounts: snapshot.counts, storedTiers: snapshot.tiers,
    extraction_enabled: extraction.enabled !== false, extraction_local: Boolean(extraction.local && extraction.enabled),
  }
}

export function injectBoardEnhancement(html) {
  const text = String(html || '')
  if (!text || text.includes('/api/hippo.board.ext.js')) return text
  // The kernel renders its board in a private script closure. Pass the exact
  // record to the toolbar (canvas, search and list share renderDetail). Never
  // infer a destructive action's target from non-unique display text.
  const adapted = text
    .replace('body.innerHTML = head + main + meta + extra;',
      'body.hippoDetail = { kind, record, entities: d.entities }; $&')
    .replace('const changed = fp !== state.fingerprint;',
      'const changed = manual === true || fp !== state.fingerprint;')
    .replace('function backToList() {', 'function backToList() { if (engine) engine.resetView();')
    .replace('if (q) return q.replace', 'if (location.pathname === "/api/hippo.board") return ""; if (q) return q.replace')
    .replace('d.extraction_configured === false ? t.noKeyWarn : ""',
      'd.extraction_enabled === false ? (LANG === "en" ? "Extraction paused · local recording only" : "已关闭自动抽取，仅在本地保存原文") : d.extraction_local ? (LANG === "en" ? "Local memory · no paid extraction" : "本地记忆 · 无付费抽取") : d.extraction_configured === false ? t.noKeyWarn : ""')
    .replace('extractStatus.hidden = d.extraction_configured !== false;', '$& document.documentElement.dataset.local = d.extraction_local ? "1" : "0";')
    .replace('esc(t.emptyNoKey)', 'esc(state.data.extraction_local ? (LANG === "en" ? "Chat as usual. Relevant details are organized locally." : "正常聊天即可，值得记住的细节会自动出现在这里。") : (LANG === "en" ? "Add a memory or enable extraction in settings." : "可手动添加记忆，或在海马体记忆设置中配置抽取。"))')
    .replace('esc(t.overview)', 'esc(LANG === "en" ? "In view" : "当前视图")')
    .replace('en ? "No API Key" : "未配置 API key"', 'state.data?.extraction_local ? (en ? "Local memory" : "本机整理") : (en ? "Extraction paused" : "抽取未启用")')
    .replace('d.turns_pending ? (en ?', 'state.data?.extraction_local ? (en ? "Local notes are saved as you chat" : "本地模式随对话实时整理") : d.turns_pending ? (en ?')
    .replace('en ? "Pending Turns" : "待抽取对话"', 'state.data?.extraction_local ? (en ? "Remote extraction paused" : "未送往模型的对话") : (en ? "Pending Turns" : "待抽取对话")')
    .replace('d.digest_enabled ?', 'd.digest_enabled && d.extract_configured ?')
  const idx = adapted.lastIndexOf('</body>')
  if (idx >= 0) {
    return `${adapted.slice(0, idx)}${ENHANCE_TAG}\n${adapted.slice(idx)}`
  }
  return `${adapted}\n${ENHANCE_TAG}\n`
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
  if (parsed.pathname === '/restore') {
    const names = parsed.searchParams.getAll('name')
    if (names.length !== 1 || !/^[a-zA-Z0-9_-]+\.db$/.test(names[0])) return null
  }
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

export function renderBoardSetupHtml() {
  return `<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>叙界记忆 · 启动引导</title>
<style>
  * { box-sizing: border-box; }
  html, body { height: 100%; margin: 0; }
  body {
    background: radial-gradient(80% 70% at 50% 42%, #132233 0%, #080d14 68%, #05080d 100%);
    color: #edf5f7;
    font-family: ui-sans-serif, system-ui, -apple-system, "Segoe UI", "PingFang SC", "Microsoft YaHei", sans-serif;
    display: grid; place-items: center; padding: 24px;
  }
  .card {
    width: min(520px, 100%); border-radius: 16px; padding: 26px 28px;
    border: 1px solid rgba(151, 187, 199, .26);
    background: rgba(12, 20, 30, .86); backdrop-filter: blur(12px);
    box-shadow: 0 24px 60px rgba(0,0,0,.48);
    display: flex; flex-direction: column; gap: 14px;
  }
  .eyebrow { margin: 0; font-size: 11px; letter-spacing: .16em; color: #75dfd0; font-weight: 600; }
  h1 { margin: 0; font-size: 20px; font-weight: 600; }
  p { margin: 0; font-size: 13.5px; line-height: 1.65; color: #c5d6df; }
  .cmd {
    padding: 10px 12px; border-radius: 9px;
    background: rgba(255,255,255,.04); border: 1px solid rgba(151,187,199,.2);
    font: 12px/1.6 ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
    color: #a9d6e5; word-break: break-all; user-select: all;
  }
  .row { display: flex; flex-wrap: wrap; gap: 10px; align-items: center; }
  .btn {
    display: inline-flex; align-items: center; justify-content: center; gap: 6px;
    padding: 9px 15px; border-radius: 9px; border: 1px solid rgba(151,187,199,.3);
    background: #12212e; color: #edf5f7; font-size: 13px; font-weight: 500;
    cursor: pointer; text-decoration: none;
  }
  .btn[hidden] { display: none; }
  .btn:hover:not(:disabled) { border-color: #75dfd0; background: #1a303c; }
  .btn:disabled { opacity: .55; cursor: default; }
  .btn.primary { background: #3b8791; border-color: transparent; color: #fff; }
  .btn.primary:hover:not(:disabled) { background: #4c9ca5; }
  .btn.star { background: linear-gradient(135deg, #e7b552, #d48e39); border-color: transparent; color: #1b1408; font-weight: 600; }
  .status { font-size: 12.5px; color: #8ee9da; min-height: 20px; }
  .status.err { color: #ff9c9c; }
</style>
</head>
<body>
<main class="card">
  <p class="eyebrow">HIPPOCAMPUS · SETUP</p>
  <h1 id="title">✨ 小海马正在准备记忆星海…</h1>
  <p id="desc">正在检查本地 Python 运行时与 <code>hippo-proxy</code> 记忆内核状态。</p>
  <div class="status" id="status"></div>
  <div class="row">
    <button type="button" class="btn primary" id="btnInstall">🚀 一键安装并启动内核</button>
    <button type="button" class="btn" id="btnReload">🔄 刷新看板</button>
    <a class="btn star" href="https://github.com/Shoren-Syi/dsh-plugin-xujie-memory" target="_blank" rel="noopener noreferrer">⭐ GitHub</a>
  </div>
  <div class="cmd" id="cmd">pip install "hippo-proxy @ git+https://github.com/Shoren-Syi/hippo-proxy.git@02139b5f760ca0a7735dac5715f1ea154ff34466"</div>
</main>
<script>
(() => {
  const titleEl = document.getElementById('title')
  const descEl = document.getElementById('desc')
  const statusEl = document.getElementById('status')
  const btnInstall = document.getElementById('btnInstall')
  const btnReload = document.getElementById('btnReload')

  async function admin(action, params = {}) {
    const r = await fetch('/api/hippo.admin', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ action, params }),
    })
    return r.json()
  }

  let checks = 0
  async function check() {
    try {
      const info = await admin('runtime_info')
      if (!info?.ok) throw new Error('无法读取内核状态')
      if (info.kernelInstalled) {
        btnInstall.hidden = true
        document.getElementById('cmd').hidden = true
        if (info.ready || info.autoStart === false || ++checks > 8) {
          titleEl.textContent = info.ready ? '内核已连接，看板加载失败' : '内核尚未启动'
          descEl.textContent = '请刷新看板，或在设置 → 海马体记忆中重启内核并检查运行日志。'
          statusEl.textContent = info.autoStart === false ? '已关闭自动启动' : ''
          return
        }
        titleEl.textContent = '记忆内核正在启动'
        descEl.textContent = '正在等待本地服务就绪…'
        setTimeout(async () => {
          try {
            const state = await admin('runtime_info')
            if (state.ready) { location.reload(); return }
          } catch { /* next check reports connection state */ }
          void check()
        }, 2000)
      } else {
        titleEl.textContent = '需要安装海马体内核（hippo-proxy）'
        descEl.textContent = info.python
          ? '当前 Python（' + info.python + '）尚未安装内核。安装位置为 ' + info.pylibsDir
          : '未找到 Python 3.11 或更高版本，请安装 Python 或在插件配置中设置 pythonPath。'
      }
    } catch {
      titleEl.textContent = '🫧 记忆内核暂未就绪'
      descEl.textContent = '请稍候点击「刷新看板」，或前往 DSH 设置 →「海马体记忆」运行一键安装与体检。'
    }
  }

  btnInstall.addEventListener('click', async () => {
    btnInstall.disabled = true
    statusEl.className = 'status'
    statusEl.textContent = '⏳ 正在下载并安装 hippo-proxy 及其依赖（首次约需 30~90 秒，请耐心等待）…'
    try {
      const res = await admin('install_kernel')
      if (res?.ok && res.restarted) {
        statusEl.textContent = '✅ 安装成功！正在进入记忆星图…'
        setTimeout(() => location.reload(), 800)
      } else {
        statusEl.className = 'status err'
        statusEl.textContent = res?.installed ? '内核已安装但未启动，请检查设置页的体检结果。' : res?.error || '安装失败，请尝试手动运行下方 pip 命令'
        btnInstall.disabled = false
      }
    } catch (e) {
      statusEl.className = 'status err'
      statusEl.textContent = '安装请求异常：' + (e?.message || e)
      btnInstall.disabled = false
    }
  })

  btnReload.addEventListener('click', () => location.reload())
  void check()
})()
</script>
</body>
</html>`
}

/** Register only on DSH Connection's owner-authenticated Fetch channel. */
export function registerBoardRoutes(
  connection,
  { boardPath, fetchBoard, load, proxyKernel, admin, enhancePath = DEFAULT_ENHANCE_PATH } = {},
) {
  const routes = [
    ...['review.html', 'review.js'].map(file => ({
      path: file.endsWith('.js') ? '/api/hippo.review.js' : '/api/hippo.review',
      methods: ['GET'], requestBody: 'buffered',
      fetch: async () => new Response(await readFile(join(LIB_DIR, file), 'utf8'), {
        headers: {
          'content-type': file.endsWith('.js') ? 'application/javascript; charset=utf-8' : 'text/html; charset=utf-8',
          'cache-control': 'no-store', 'x-content-type-options': 'nosniff',
          'content-security-policy': "default-src 'none'; script-src 'self'; style-src 'unsafe-inline'; connect-src 'self'; base-uri 'none'; object-src 'none'",
        },
      }),
    })),
    {
      path: '/api/hippo.board', methods: ['GET'], requestBody: 'buffered',
      fetch: async () => {
        try {
          const html = typeof fetchBoard === 'function'
            ? await fetchBoard()
            : await readFile(boardPath, 'utf8')
          if (!html?.trim() || html.includes('<h1>board.html 缺失</h1>')) throw new Error('Missing board')
          return new Response(injectBoardEnhancement(html), {
            headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' },
          })
        } catch {
          return new Response(renderBoardSetupHtml(), {
            status: 200,
            headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff' },
          })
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
        if (!payload || typeof payload !== 'object' || typeof payload.action !== 'string' ||
            (payload.params !== undefined && (!payload.params || typeof payload.params !== 'object' || Array.isArray(payload.params)))) {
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
