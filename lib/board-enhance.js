(() => {
  'use strict'

  if (window.__hippoBoardEnhanced) return
  window.__hippoBoardEnhanced = true

  const REPO_URL = 'https://github.com/Shoren-Syi/dsh-plugin-xujie-memory'
  const STAR_PROMPT_KEY = 'hippo.star_prompt.v1'
  const IS_DSH_BOARD = location.pathname === '/api/hippo.board'

  // ------------------------------------------------------------ 1. 透明代理兜底
  // 在 DSH 内嵌 iframe（/api/hippo.board）里，原看板对 /stats、/backup、/maintain、/qq/* 的
  // 相对路径请求会打到 DSH 自身端口。统一转发到宿主认证通道 /api/hippo.proxy。
  const PROXY_PREFIXES = ['/stats', '/backup', '/backups', '/restore', '/maintain', '/extract', '/qq/']
  const origFetch = window.fetch.bind(window)
  let latestSnapshot = null
  let lastClickedId = null

  if (IS_DSH_BOARD) {
    window.fetch = async (input, init) => {
      const urlStr = typeof input === 'string' ? input : (input && input.url) || ''
      if (urlStr === '/api/hippo.board.data') {
        const res = await origFetch(input, init)
        try {
          const cloned = res.clone()
          cloned.json().then((d) => { if (d && d.ok) latestSnapshot = d }).catch(() => {})
        } catch { /* ignore */ }
        return res
      }
      if (urlStr.startsWith('/') && !urlStr.startsWith('/api/hippo.')) {
        const hit = PROXY_PREFIXES.some((p) => urlStr === p || urlStr.startsWith(p + '?') || urlStr.startsWith(p + '/'))
        if (hit) {
          const proxied = `/api/hippo.proxy?path=${encodeURIComponent(urlStr)}`
          return origFetch(proxied, init)
        }
      }
      return origFetch(input, init)
    }
  }

  function isEn() {
    try { return localStorage.getItem('hippo.board.lang') === 'en' } catch { return false }
  }

  function esc(s) {
    return String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]))
  }

  async function callAdmin(action, params = {}) {
    const res = await origFetch('/api/hippo.admin', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ action, params }),
    })
    const data = await res.json().catch(() => null)
    if (!data) throw new Error(`HTTP ${res.status}`)
    return data
  }

  function triggerBoardRefresh() {
    const btn = document.getElementById('btnRefresh')
    if (btn) btn.click()
  }

  function downloadText(filename, content, mime = 'text/plain; charset=utf-8') {
    const blob = new Blob([content], { type: mime })
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = filename
    document.body.appendChild(a)
    a.click()
    a.remove()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }

  // ------------------------------------------------------------ 2. 样式注入
  const CSS = `
.hx-dock {
  position: absolute; left: 22px; top: 92px; z-index: 4;
  display: flex; flex-wrap: wrap; gap: 6px; pointer-events: auto;
}
.hx-pill {
  display: inline-flex; align-items: center; gap: 5px;
  height: 32px; padding: 0 11px; border-radius: 999px;
  border: 1px solid rgba(151, 187, 199, .26);
  background: rgba(13, 21, 31, .82); color: #dcebf2;
  font: 500 12px/1 inherit; cursor: pointer; backdrop-filter: blur(10px);
  transition: border-color .15s ease, background .15s ease;
}
.hx-pill:hover:not(:disabled) { border-color: #75dfd0; background: rgba(25, 48, 60, .92); color: #fff; }
.hx-pill:disabled { opacity: .45; cursor: default; }
.hx-pill.star { border-color: rgba(231, 181, 82, .45); color: #fde6a8; }
.hx-pill.star:hover { border-color: #f3c96b; background: rgba(65, 50, 22, .85); }

.hx-toast {
  position: fixed; left: 50%; top: 18px; transform: translateX(-50%); z-index: 9998;
  padding: 8px 14px; border-radius: 10px;
  border: 1px solid rgba(117, 223, 208, .42); background: rgba(12, 22, 32, .95);
  color: #e9f6fa; font-size: 13px; box-shadow: 0 12px 32px rgba(0,0,0,.45);
  backdrop-filter: blur(10px); max-width: 90vw;
}
.hx-toast.err { border-color: rgba(255, 135, 135, .55); color: #ffb5b5; }

.hx-modal-bg {
  position: fixed; inset: 0; z-index: 9990;
  background: rgba(5, 9, 15, .68); backdrop-filter: blur(6px);
  display: grid; place-items: center; padding: 18px;
}
.hx-modal {
  width: min(560px, 100%); max-height: 85vh; overflow: auto;
  border: 1px solid rgba(151, 187, 199, .3); border-radius: 14px;
  background: linear-gradient(160deg, #101b27, #0a1119 70%);
  color: #edf5f7; padding: 16px 18px; box-shadow: 0 24px 64px rgba(0,0,0,.55);
  display: flex; flex-direction: column; gap: 12px;
}
.hx-modal-head { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
.hx-modal-head h3 { margin: 0; font-size: 16px; font-weight: 600; }
.hx-x {
  border: 0; background: transparent; color: #adbec7; font-size: 18px;
  width: 32px; height: 32px; border-radius: 8px; cursor: pointer;
}
.hx-x:hover { background: rgba(255,255,255,.08); color: #fff; }
.hx-field { display: flex; flex-direction: column; gap: 4px; font-size: 12.5px; color: #ccdce1; }
.hx-input, .hx-textarea, .hx-select {
  width: 100%; border: 1px solid rgba(151, 187, 199, .26); border-radius: 8px;
  background: #0c141d; color: #edf5f7; padding: 8px 10px; font: inherit; outline: none;
}
.hx-input:focus, .hx-textarea:focus, .hx-select:focus { border-color: #75dfd0; }
.hx-textarea { min-height: 88px; resize: vertical; }
.hx-row { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
.hx-btn {
  display: inline-flex; align-items: center; justify-content: center; gap: 5px;
  padding: 7px 13px; border-radius: 8px; border: 1px solid rgba(151, 187, 199, .28);
  background: #12202d; color: #edf5f7; font-size: 12.5px; font-weight: 500; cursor: pointer;
  text-decoration: none;
}
.hx-btn:hover:not(:disabled) { border-color: #75dfd0; background: #1a303c; }
.hx-btn.primary { background: #3b8791; border-color: transparent; color: #fff; }
.hx-btn.primary:hover:not(:disabled) { background: #4c9ca5; }
.hx-btn.danger { border-color: rgba(255, 135, 135, .45); color: #ff9c9c; }
.hx-btn.star { background: linear-gradient(135deg, #e7b552, #d48e39); border-color: transparent; color: #1b1408; font-weight: 600; }
.hx-pre {
  margin: 0; padding: 10px; border-radius: 8px; background: #0a1017;
  border: 1px solid rgba(151, 187, 199, .2); font: 12px/1.55 ui-monospace, Consolas, monospace;
  white-space: pre-wrap; word-break: break-word; max-height: 220px; overflow: auto; color: #cfe2ec;
}
.hx-detail-bar {
  display: flex; flex-wrap: wrap; gap: 6px; margin: 0 0 12px;
  padding: 8px; border-radius: 9px; border: 1px solid rgba(151, 187, 199, .2);
  background: rgba(16, 27, 37, .75);
}
.hx-detail-btn {
  padding: 5px 10px; border-radius: 7px; border: 1px solid rgba(151, 187, 199, .25);
  background: rgba(237, 245, 247, .05); color: #e2eff5; font-size: 12px; cursor: pointer;
}
.hx-detail-btn:hover { border-color: #75dfd0; background: rgba(117, 223, 208, .14); }
.hx-detail-btn.danger { border-color: rgba(255, 135, 135, .4); color: #ff9c9c; }
.hx-detail-btn.active { border-color: #efc683; color: #f6d59b; background: rgba(239, 198, 131, .14); }

.hx-affect-grid { display: grid; grid-template-columns: repeat(2, 1fr); gap: 8px; }
.hx-affect-cell { padding: 7px 9px; border-radius: 8px; background: rgba(255,255,255,.04); border: 1px solid rgba(151,187,199,.16); }
.hx-bar { height: 5px; border-radius: 99px; background: rgba(255,255,255,.1); overflow: hidden; margin-top: 4px; }
.hx-bar-fill { height: 100%; background: #75dfd0; border-radius: 99px; }

.hx-star-pop {
  position: fixed; left: 22px; bottom: 138px; z-index: 9995;
  width: min(360px, calc(100vw - 32px));
  border: 1px solid rgba(231, 181, 82, .45); border-radius: 14px;
  background: rgba(14, 22, 32, .95); color: #edf5f7; padding: 14px 16px;
  box-shadow: 0 18px 46px rgba(0,0,0,.5); backdrop-filter: blur(12px);
  display: flex; flex-direction: column; gap: 9px;
  animation: hxPop .28s ease;
}
@keyframes hxPop { from { opacity: 0; transform: translateY(12px) scale(.97); } to { opacity: 1; transform: translateY(0) scale(1); } }
.hx-star-title { font-size: 14px; font-weight: 600; color: #fde6a8; }
.hx-star-body { margin: 0; font-size: 12.5px; line-height: 1.62; color: rgba(226,236,245,.88); }
@media (max-width: 760px) {
  .hx-dock { top: auto; bottom: 48px; left: 12px; }
  .hx-star-pop { left: 12px; bottom: 138px; }
}
`
  const styleEl = document.createElement('style')
  styleEl.id = 'hippo-board-enhance-css'
  styleEl.textContent = CSS
  document.head.appendChild(styleEl)

  let toastTimer = null
  function showToast(msg, isErr = false) {
    let el = document.getElementById('hxToast')
    if (!el) {
      el = document.createElement('div')
      el.id = 'hxToast'
      document.body.appendChild(el)
    }
    el.className = `hx-toast${isErr ? ' err' : ''}`
    el.textContent = msg
    el.hidden = false
    clearTimeout(toastTimer)
    toastTimer = setTimeout(() => { el.hidden = true }, 3600)
  }

  // ------------------------------------------------------------ 3. 首次进入温和点星引导
  function showFirstVisitStarPrompt() {
    try {
      if (localStorage.getItem(STAR_PROMPT_KEY) === '1') return
    } catch { return }

    const dismiss = () => {
      try { localStorage.setItem(STAR_PROMPT_KEY, '1') } catch { /* ignore */ }
      const existing = document.getElementById('hxStarPop')
      if (existing) existing.remove()
    }

    setTimeout(() => {
      try { if (localStorage.getItem(STAR_PROMPT_KEY) === '1') return } catch { return }
      if (document.getElementById('hxStarPop')) return
      const en = isEn()
      const pop = document.createElement('div')
      pop.id = 'hxStarPop'
      pop.className = 'hx-star-pop'
      pop.setAttribute('role', 'dialog')
      pop.setAttribute('aria-label', en ? 'Greeting from Star-Hippo' : '来自小海马的问候')
      pop.innerHTML = `
        <div class="hx-modal-head">
          <span class="hx-star-title">${en ? '✨ Star-Hippo just woke up and waves hello' : '✨ 小海马刚刚醒来，向你挥挥手'}</span>
          <button type="button" class="hx-x" id="hxStarClose" aria-label="Close">×</button>
        </div>
        <p class="hx-star-body">${en
          ? 'Hi there! Xujie Memory runs 100% locally and is open-source & free. If it helps keep moments you never want to lose, a tiny ⭐ on GitHub would mean the world to our little hippo. No rush at all — feel free to explore first!'
          : '嗨，初次见面！叙界记忆纯本地运行、开源免费，会安静地替你收好那些不想随上下文滑走的瞬间。如果用着顺手，欢迎去 GitHub 给小海马点一颗小小的 ⭐，算作给它的星光夜宵；先体验一阵子再决定也完全没关系～'}</p>
        <div class="hx-row">
          <a class="hx-btn star" id="hxStarGo" href="${REPO_URL}" target="_blank" rel="noopener noreferrer">${en ? '⭐ Star on GitHub' : '⭐ 去给小海马一颗星'}</a>
          <button type="button" class="hx-btn" id="hxStarSkip">${en ? 'Maybe later' : '先逛逛，以后再说'}</button>
        </div>
      `
      document.body.appendChild(pop)
      pop.querySelector('#hxStarClose')?.addEventListener('click', dismiss)
      pop.querySelector('#hxStarSkip')?.addEventListener('click', dismiss)
      pop.querySelector('#hxStarGo')?.addEventListener('click', dismiss)
      const onKey = (e) => { if (e.key === 'Escape') { dismiss(); window.removeEventListener('keydown', onKey) } }
      window.addEventListener('keydown', onKey)
    }, 1200)
  }

  // ------------------------------------------------------------ 4. 模态框工具
  function openModal(title, bodyHtml, onMount) {
    const old = document.getElementById('hxModalBg')
    if (old) old.remove()
    const bg = document.createElement('div')
    bg.id = 'hxModalBg'
    bg.className = 'hx-modal-bg'
    bg.innerHTML = `
      <div class="hx-modal" role="dialog" aria-label="${esc(title)}">
        <div class="hx-modal-head">
          <h3>${esc(title)}</h3>
          <button type="button" class="hx-x" id="hxModalX" aria-label="Close">×</button>
        </div>
        <div id="hxModalBody" style="display:flex;flex-direction:column;gap:10px">${bodyHtml}</div>
      </div>
    `
    const close = () => {
      bg.remove()
      window.removeEventListener('keydown', onKey)
    }
    const onKey = (e) => { if (e.key === 'Escape') close() }
    bg.addEventListener('click', (e) => { if (e.target === bg) close() })
    bg.querySelector('#hxModalX')?.addEventListener('click', close)
    window.addEventListener('keydown', onKey)
    document.body.appendChild(bg)
    if (typeof onMount === 'function') onMount(bg.querySelector('#hxModalBody'), close)
  }

  // ------------------------------------------------------------ 5. 工作台功能弹窗
  function openRememberModal() {
    const en = isEn()
    openModal(en ? '🌱 Plant a Memory' : '🌱 手动种下一条记忆', `
      <label class="hx-field"><span>${en ? 'Memory Content' : '记忆内容（原文）'}</span>
        <textarea class="hx-textarea" id="hxRemText" placeholder="${en ? 'Write a preference, promise, or fact to remember…' : '写下想让 AI 牢记的偏好、约定或背景事实…'}"></textarea>
      </label>
      <label class="hx-field"><span>${en ? 'Summary (optional)' : '精简摘要（可选，留空自动截取）'}</span>
        <input class="hx-input" id="hxRemSum" />
      </label>
      <label class="hx-field"><span>${en ? 'Keywords (space separated, optional)' : '关键词（空格分隔，可选）'}</span>
        <input class="hx-input" id="hxRemKw" placeholder="${en ? 'coffee oat-milk' : '咖啡 燕麦奶 少糖'}" />
      </label>
      <label class="hx-row" style="font-size:13px;cursor:pointer">
        <input type="checkbox" id="hxRemPin" checked />
        <span>${en ? 'Pin as cherished memory (never decays)' : '钉住为珍藏记忆（永不衰减）'}</span>
      </label>
      <div class="hx-row">
        <button type="button" class="hx-btn primary" id="hxRemSubmit">${en ? 'Save Memory' : '✨ 写入星图'}</button>
      </div>
    `, (root, close) => {
      root.querySelector('#hxRemSubmit')?.addEventListener('click', async (e) => {
        const btn = e.currentTarget
        const text = root.querySelector('#hxRemText')?.value.trim() || ''
        if (!text) return showToast(en ? 'Please enter content' : '请先填写记忆内容', true)
        btn.disabled = true
        try {
          const res = await callAdmin('remember', {
            text,
            summary: root.querySelector('#hxRemSum')?.value.trim() || '',
            keywords: root.querySelector('#hxRemKw')?.value.trim() || '',
            pinned: Boolean(root.querySelector('#hxRemPin')?.checked),
          })
          if (!res.ok) throw new Error(res.error || '写入失败')
          showToast(en ? `Memory #${res.id} planted` : `✨ 已种下记忆 #${res.id}`)
          close()
          triggerBoardRefresh()
        } catch (err) {
          showToast(err.message || '写入失败', true)
          btn.disabled = false
        }
      })
    })
  }

  function openRecallModal() {
    const en = isEn()
    openModal(en ? '🔍 Recall Playground & Prompt Inspector' : '🔍 记忆召回模拟器 & 注入透视镜', `
      <div class="hx-row">
        <input class="hx-input" id="hxRecQ" style="flex:1" placeholder="${en ? 'Type a user question to test recall…' : '输入一句测试话，看看 AI 会想起什么…'}" />
        <button type="button" class="hx-btn primary" id="hxRecGo">${en ? 'Test' : '模拟召回'}</button>
      </div>
      <div id="hxRecOut" style="display:flex;flex-direction:column;gap:8px">
        <p style="margin:0;font-size:12px;color:#adbec7">${en ? 'Inspect exact L2 ranking scores and the assembled System Prompt.' : '输入问题即可透视 L1→L2→L3 命中明细与最终拼进系统提示词的真实记忆块。'}</p>
      </div>
    `, (root) => {
      const run = async () => {
        const q = root.querySelector('#hxRecQ')?.value.trim() || ''
        if (!q) return
        const out = root.querySelector('#hxRecOut')
        out.innerHTML = `<p style="margin:0;font-size:12px;color:#adbec7">${en ? 'Searching…' : '正在检索并模拟装配…'}</p>`
        try {
          const res = await callAdmin('recall_test', { query: q })
          if (!res.ok) throw new Error(res.error || '模拟失败')
          const list = (res.items || []).map((it) => `
            <div style="padding:7px 9px;border-radius:8px;border:1px solid rgba(151,187,199,.18);background:rgba(255,255,255,.03)">
              <div style="display:flex;justify-content:space-between;gap:8px;font-size:12px">
                <strong>#${it.id} [${esc(it.tier)}${it.pinned ? '·PIN' : ''}]</strong>
                <span style="color:#8ee9da">score ${it.score} · kw ${it.kwHit}</span>
              </div>
              <div style="font-size:12.5px;margin-top:3px">${esc(it.summary)}</div>
            </div>`).join('')
          out.innerHTML = `
            <div class="hx-row" style="font-size:12px;color:#8ee9da">
              <span>⏱ ${res.elapsedMs}ms</span>
              <span>· 候选 ${res.candidates} / 命中 ${res.matched}</span>
              <span>· 装配 ${res.totalTokens} tokens</span>
            </div>
            ${list || `<p style="margin:0;font-size:12px;color:#adbec7">${en ? 'No direct event hits (facts/raw fallback may still apply).' : '未直接命中事件（可能由长期事实或原话兜底）。'}</p>`}
            <div style="font-size:12px;color:#adbec7">${en ? 'Assembled System Prompt Block:' : '实际注入的记忆文本预览：'}</div>
            <pre class="hx-pre">${esc(res.packedText || (en ? '(empty)' : '（本轮无注入文本）'))}</pre>
          `
        } catch (err) {
          out.innerHTML = `<p style="margin:0;color:#ff9c9c;font-size:12.5px">${esc(err.message || '模拟失败')}</p>`
        }
      }
      root.querySelector('#hxRecGo')?.addEventListener('click', run)
      root.querySelector('#hxRecQ')?.addEventListener('keydown', (e) => { if (e.key === 'Enter') void run() })
    })
  }

  async function openVitalsModal() {
    const en = isEn()
    openModal(en ? '💫 Hippocampus Vitals, Plans & Budget' : '💫 海马体生命体征、计划与预算',
      `<p style="margin:0;font-size:12px;color:#adbec7">${en ? 'Loading…' : '正在读取状态…'}</p>`,
      async (root) => {
        try {
          const [vRes, bRes] = await Promise.all([
            callAdmin('vitals'),
            callAdmin('budget_status'),
          ])
          if (!vRes.ok) throw new Error(vRes.error || '读取失败')
          const aff = vRes.affect || {}
          const moodLabels = en
            ? [['joy', 'Joy'], ['sadness', 'Sadness'], ['anger', 'Anger'], ['fear', 'Fear'], ['disgust', 'Disgust'], ['surprise', 'Surprise']]
            : [['joy', '愉悦'], ['sadness', '低落'], ['anger', '烦躁'], ['fear', '担忧'], ['disgust', '排斥'], ['surprise', '惊喜']]
          const affHtml = moodLabels.map(([k, lbl]) => {
            const val = Math.min(100, Math.max(0, Number(aff[k] || 0)))
            return `<div class="hx-affect-cell">
              <div style="display:flex;justify-content:space-between;font-size:12px"><span>${lbl}</span><strong>${val}</strong></div>
              <div class="hx-bar"><div class="hx-bar-fill" style="width:${val}%"></div></div>
            </div>`
          }).join('')

          const budgetHtml = bRes?.ok ? `
            <div style="padding:9px 11px;border-radius:9px;border:1px solid rgba(151,187,199,.22);background:rgba(255,255,255,.03)">
              <div style="display:flex;justify-content:space-between;font-size:12px">
                <span>${en ? 'Today Budget' : '今日预算'} (${esc(bRes.day)})</span>
                <strong>${bRes.used.toLocaleString()} / ${bRes.limit ? bRes.limit.toLocaleString() : '∞'} · KV ${bRes.cacheHitRate}%</strong>
              </div>
              <div class="hx-bar"><div class="hx-bar-fill" style="width:${Math.min(100, bRes.pct)}%;background:${bRes.degraded ? '#ff8787' : '#75dfd0'}"></div></div>
            </div>` : ''

          const plansHtml = (vRes.plans || []).length
            ? vRes.plans.map((p) => {
                const when = p.due_at ? new Date(p.due_at * 1000).toLocaleString() : '—'
                return `<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;padding:6px 9px;border-radius:8px;background:rgba(255,255,255,.03);border:1px solid rgba(151,187,199,.16)">
                  <div><div style="font-size:12.5px">${esc(p.content)}</div><div style="font-size:11px;color:#adbec7">⏰ ${esc(when)}</div></div>
                  <button type="button" class="hx-detail-btn" data-dismiss-plan="${p.id}">${en ? 'Done' : '完成'}</button>
                </div>`
              }).join('')
            : `<p style="margin:0;font-size:12px;color:#adbec7">${en ? 'No upcoming plans.' : '暂无待唤醒计划'}</p>`

          const curHtml = (vRes.curiosity || []).length
            ? vRes.curiosity.slice(0, 6).map((c) => `
                <div style="padding:6px 9px;border-radius:8px;background:rgba(255,255,255,.03);border:1px solid rgba(151,187,199,.16);font-size:12px">
                  <span style="color:#efc683">[${esc(c.status)}]</span> ${esc(c.question)}
                </div>`).join('')
            : `<p style="margin:0;font-size:12px;color:#adbec7">${en ? 'Curiosity queue is empty.' : '好奇队列当前为空'}</p>`

          root.innerHTML = `
            ${budgetHtml}
            <div style="font-size:12px;color:#adbec7">${en ? '6-Dim Affect State' : '六维情绪状态'}（${esc(vRes.session)}）</div>
            <div class="hx-affect-grid">${affHtml}</div>
            <div style="font-size:12px;color:#adbec7;margin-top:4px">${en ? 'Upcoming Plans' : '待唤醒约定计划'}</div>
            <div id="hxPlanList" style="display:flex;flex-direction:column;gap:6px">${plansHtml}</div>
            <div class="hx-row">
              <input class="hx-input" id="hxNewPlan" style="flex:1" placeholder="${en ? 'Add a plan (reminds in 1h)…' : '新增一条计划（默认 1 小时后提醒）…'}" />
              <button type="button" class="hx-btn" id="hxAddPlanBtn">${en ? '+ Add' : '+ 添加'}</button>
            </div>
            <div style="font-size:12px;color:#adbec7;margin-top:4px">${en ? 'Curiosity Queue' : '小海马的好奇队列'}</div>
            <div style="display:flex;flex-direction:column;gap:5px">${curHtml}</div>
          `
          root.querySelectorAll('[data-dismiss-plan]').forEach((btn) => {
            btn.addEventListener('click', async () => {
              const pid = Number(btn.getAttribute('data-dismiss-plan'))
              const r = await callAdmin('dismiss_plan', { id: pid })
              if (r.ok) { showToast(en ? 'Plan marked done' : '已标记计划完成'); openVitalsModal() }
            })
          })
          root.querySelector('#hxAddPlanBtn')?.addEventListener('click', async () => {
            const txt = root.querySelector('#hxNewPlan')?.value.trim() || ''
            if (!txt) return
            const r = await callAdmin('add_plan', { content: txt, session: vRes.session, dueAt: Math.floor(Date.now() / 1000) + 3600 })
            if (r.ok) { showToast(en ? 'Plan added' : '已添加计划'); openVitalsModal() }
            else showToast(r.error || '添加失败', true)
          })
        } catch (err) {
          root.innerHTML = `<p style="margin:0;color:#ff9c9c">${esc(err.message || '读取失败')}</p>`
        }
      })
  }

  function openExportModal() {
    const en = isEn()
    openModal(en ? '📥 Export Memories' : '📥 导出本地记忆档案', `
      <p style="margin:0;font-size:13px;color:#ccdce1">${en
        ? 'Your memories live 100% locally. Export them anytime as a readable Markdown memoir or structured JSON archive.'
        : '你的记忆完全属于本地，随时可以一键带走：导出为可读的 Markdown 回忆录，或结构化 JSON 档案。'}</p>
      <div class="hx-row">
        <button type="button" class="hx-btn primary" id="hxExpMd">📄 ${en ? 'Export Markdown' : '导出 Markdown 回忆录'}</button>
        <button type="button" class="hx-btn" id="hxExpJson">📦 ${en ? 'Export JSON' : '导出 JSON 档案'}</button>
      </div>
    `, (root, close) => {
      const go = async (format) => {
        try {
          const res = await callAdmin('export_memories', { format })
          if (!res.ok) throw new Error(res.error || '导出失败')
          downloadText(res.filename, res.content, res.mime)
          showToast(en ? `Downloaded ${res.filename}` : `📥 已导出 ${res.filename}`)
          close()
        } catch (err) {
          showToast(err.message || '导出失败', true)
        }
      }
      root.querySelector('#hxExpMd')?.addEventListener('click', () => void go('markdown'))
      root.querySelector('#hxExpJson')?.addEventListener('click', () => void go('json'))
    })
  }

  // ------------------------------------------------------------ 6. 详情页交互增强（钉住/编辑/删除/解决存疑/合并或遗忘实体）
  function resolveActiveDetailRecord(body) {
    if (!latestSnapshot) return null
    const contentEl = body.querySelector('.content')
    const mainText = (contentEl?.textContent || '').trim()

    if (lastClickedId) {
      const [kind, rawId] = String(lastClickedId).split(':')
      if (kind === 'event') {
        const e = (latestSnapshot.events || []).find((x) => String(x.id) === rawId)
        if (e && (e.summary || e.raw_preview || '').trim() === mainText) return { kind: 'event', record: e }
      }
      if (kind === 'doubt') {
        const d = (latestSnapshot.doubts || []).find((x) => String(x.id) === rawId)
        if (d && String(d.question || '').trim() === mainText) return { kind: 'doubt', record: d }
      }
      if (kind === 'entity') {
        const en = (latestSnapshot.entities || []).find((x) => String(x.id) === rawId)
        if (en && String(en.canonical || '').trim() === mainText) return { kind: 'entity', record: en }
      }
    }

    if (!mainText) return null
    const ev = (latestSnapshot.events || []).find((x) => (x.summary || x.raw_preview || '').trim() === mainText)
    if (ev) return { kind: 'event', record: ev }
    const db = (latestSnapshot.doubts || []).find((x) => String(x.question || '').trim() === mainText)
    if (db) return { kind: 'doubt', record: db }
    const ent = (latestSnapshot.entities || []).find((x) => String(x.canonical || '').trim() === mainText)
    if (ent) return { kind: 'entity', record: ent }
    return null
  }

  function enhanceDetailView() {
    const body = document.getElementById('inspBody')
    if (!body || !body.querySelector('#btnBack') || body.querySelector('.hx-detail-bar')) return
    const resolved = resolveActiveDetailRecord(body)
    if (!resolved) return
    const en = isEn()
    const bar = document.createElement('div')
    bar.className = 'hx-detail-bar'

    if (resolved.kind === 'event') {
      const ev = resolved.record
      bar.innerHTML = `
        <button type="button" class="hx-detail-btn${ev.pinned ? ' active' : ''}" data-act="pin">${ev.pinned ? (en ? '📌 Unpin' : '📌 取消钉住') : (en ? '📌 Pin' : '📌 钉住珍藏')}</button>
        <button type="button" class="hx-detail-btn" data-act="edit">${en ? '✏️ Edit' : '✏️ 编辑摘要'}</button>
        <button type="button" class="hx-detail-btn danger" data-act="archive">${en ? '🗑️ Archive' : '🗑️ 归档移除'}</button>
      `
      bar.querySelector('[data-act="pin"]')?.addEventListener('click', async () => {
        const r = await callAdmin('pin', { id: ev.id, pinned: !ev.pinned })
        if (r.ok) {
          showToast(r.pinned ? (en ? 'Pinned!' : '📌 已钉住为珍藏记忆') : (en ? 'Unpinned' : '已取消钉住'))
          triggerBoardRefresh()
        } else showToast(r.error || '操作失败', true)
      })
      bar.querySelector('[data-act="edit"]')?.addEventListener('click', () => {
        openModal(en ? `✏️ Edit Event #${ev.id}` : `✏️ 编辑记忆 #${ev.id}`, `
          <label class="hx-field"><span>${en ? 'Summary' : '摘要'}</span>
            <textarea class="hx-textarea" id="hxEdSum">${esc(ev.summary || '')}</textarea>
          </label>
          <label class="hx-field"><span>${en ? 'Keywords' : '关键词（空格分隔）'}</span>
            <input class="hx-input" id="hxEdKw" value="${esc(ev.keywords || '')}" />
          </label>
          <div class="hx-row"><button type="button" class="hx-btn primary" id="hxEdSave">${en ? 'Save' : '保存修改'}</button></div>
        `, (root, close) => {
          root.querySelector('#hxEdSave')?.addEventListener('click', async () => {
            const summary = root.querySelector('#hxEdSum')?.value.trim() || ''
            const keywords = root.querySelector('#hxEdKw')?.value.trim() || ''
            const r = await callAdmin('update_event', { id: ev.id, summary, keywords })
            if (r.ok) { showToast(en ? 'Updated' : '✅ 已更新记忆摘要'); close(); triggerBoardRefresh() }
            else showToast(r.error || '修改失败', true)
          })
        })
      })
      bar.querySelector('[data-act="archive"]')?.addEventListener('click', async () => {
        if (!window.confirm(en ? `Archive memory #${ev.id}?` : `确定归档并从记忆星图移除 #${ev.id} 吗？`)) return
        const r = await callAdmin('delete_event', { id: ev.id, hard: false })
        if (r.ok) {
          showToast(en ? 'Archived' : '🗑️ 已归档移除')
          document.getElementById('btnBack')?.click()
          triggerBoardRefresh()
        } else showToast(r.error || '操作失败', true)
      })
    } else if (resolved.kind === 'doubt') {
      const db = resolved.record
      bar.innerHTML = `
        <button type="button" class="hx-detail-btn" data-act="resolve">${en ? '✅ Resolve Doubt' : '✅ 标记已解决 / 补充答案'}</button>
      `
      bar.querySelector('[data-act="resolve"]')?.addEventListener('click', () => {
        openModal(en ? '✅ Resolve Doubt' : '✅ 解决存疑问题', `
          <p style="margin:0;font-size:13px;color:#efc683">${esc(db.question)}</p>
          <label class="hx-field"><span>${en ? 'Optional answer (saved as a memory)' : '补充答案（可选，填写后会同时存入记忆）'}</span>
            <textarea class="hx-textarea" id="hxDoubtAns" placeholder="${en ? 'Leave blank to just dismiss' : '留空则仅标记已解决'}"></textarea>
          </label>
          <div class="hx-row"><button type="button" class="hx-btn primary" id="hxDoubtGo">${en ? 'Confirm' : '确认解决'}</button></div>
        `, (root, close) => {
          root.querySelector('#hxDoubtGo')?.addEventListener('click', async () => {
            const answer = root.querySelector('#hxDoubtAns')?.value.trim() || ''
            const r = await callAdmin('resolve_doubt', { id: db.id, answer, session: db.session || 'main' })
            if (r.ok) {
              showToast(en ? 'Doubt resolved' : '✅ 存疑已解决')
              close()
              document.getElementById('btnBack')?.click()
              triggerBoardRefresh()
            } else showToast(r.error || '操作失败', true)
          })
        })
      })
    } else if (resolved.kind === 'entity') {
      const ent = resolved.record
      const others = (latestSnapshot?.entities || []).filter((x) => x.id !== ent.id)
      bar.innerHTML = `
        ${others.length ? `<button type="button" class="hx-detail-btn" data-act="merge">${en ? '🔗 Merge Into…' : '🔗 合并到其他人物'}</button>` : ''}
        <button type="button" class="hx-detail-btn danger" data-act="forget">${en ? '🧹 Forget Entity' : '🧹 一键遗忘此人物'}</button>
      `
      bar.querySelector('[data-act="merge"]')?.addEventListener('click', () => {
        const opts = others.map((o) => `<option value="${o.id}">${esc(o.canonical)} (#${o.id})</option>`).join('')
        openModal(en ? `🔗 Merge "${ent.canonical}"` : `🔗 合并重复人物「${ent.canonical}」`, `
          <label class="hx-field"><span>${en ? 'Merge into target entity:' : '将其事实、特征与关联事件合并到：'}</span>
            <select class="hx-select" id="hxMergeDst">${opts}</select>
          </label>
          <div class="hx-row"><button type="button" class="hx-btn primary" id="hxMergeGo">${en ? 'Merge' : '确认合并'}</button></div>
        `, (root, close) => {
          root.querySelector('#hxMergeGo')?.addEventListener('click', async () => {
            const dstId = Number(root.querySelector('#hxMergeDst')?.value)
            const r = await callAdmin('merge_entities', { srcId: ent.id, dstId })
            if (r.ok) {
              showToast(en ? 'Entities merged' : '🔗 人物已合并')
              close()
              document.getElementById('btnBack')?.click()
              triggerBoardRefresh()
            } else showToast(r.error || '合并失败', true)
          })
        })
      })
      bar.querySelector('[data-act="forget"]')?.addEventListener('click', async () => {
        if (!window.confirm(en
          ? `Forget "${ent.canonical}" and erase their facts, traits, and linked events?`
          : `确定彻底遗忘「${ent.canonical}」吗？将清除其事实、人物特征并归档关联事件。`)) return
        const r = await callAdmin('forget_entity', { id: ent.id, archiveEvents: true })
        if (r.ok) {
          showToast(en ? `Forgot ${ent.canonical}` : `🧹 已遗忘「${ent.canonical}」`)
          document.getElementById('btnBack')?.click()
          triggerBoardRefresh()
        } else showToast(r.error || '遗忘失败', true)
      })
    }

    const head = body.querySelector('.detail-head')
    if (head && head.nextSibling) body.insertBefore(bar, head.nextSibling)
    else body.prepend(bar)
  }

  // ------------------------------------------------------------ 7. 挂载工作台工具条
  function mountDock() {
    const stage = document.querySelector('.stage')
    if (!stage || document.getElementById('hxDock')) return
    const en = isEn()
    const dock = document.createElement('div')
    dock.id = 'hxDock'
    dock.className = 'hx-dock'
    dock.innerHTML = `
      <button type="button" class="hx-pill" id="hxBtnRemember">${en ? '+ Remember' : '🌱 + 记住'}</button>
      <button type="button" class="hx-pill" id="hxBtnExtract">${en ? '⚡ Extract Now' : '⚡ 立即抽取'}</button>
      <button type="button" class="hx-pill" id="hxBtnRecall">${en ? '🔍 Recall Test' : '🔍 召回模拟'}</button>
      <button type="button" class="hx-pill" id="hxBtnVitals">${en ? '💫 Vitals & Plans' : '💫 情绪与计划'}</button>
      <button type="button" class="hx-pill" id="hxBtnExport">${en ? '📥 Export' : '📥 导出'}</button>
      <a class="hx-pill star" href="${REPO_URL}" target="_blank" rel="noopener noreferrer">⭐ GitHub</a>
    `
    stage.appendChild(dock)
    dock.querySelector('#hxBtnRemember')?.addEventListener('click', openRememberModal)
    dock.querySelector('#hxBtnRecall')?.addEventListener('click', openRecallModal)
    dock.querySelector('#hxBtnVitals')?.addEventListener('click', () => void openVitalsModal())
    dock.querySelector('#hxBtnExport')?.addEventListener('click', openExportModal)
    dock.querySelector('#hxBtnExtract')?.addEventListener('click', async (e) => {
      const btn = e.currentTarget
      btn.disabled = true
      try {
        const res = await callAdmin('extract_now', { force: true })
        showToast(res.ok ? (res.started ? (en ? 'Extraction started' : '⚡ 已触发后台抽取，稍后自动更新星图') : (en ? 'No pending turns' : '当前没有待抽取的新对话')) : (res.error || '触发失败'), !res.ok)
      } catch (err) {
        showToast(err.message || '触发失败', true)
      } finally {
        btn.disabled = false
      }
    })
  }

  function boot() {
    mountDock()
    showFirstVisitStarPrompt()
    document.addEventListener('click', (e) => {
      const row = e.target?.closest?.('.row[data-id]')
      if (row) lastClickedId = row.getAttribute('data-id')
    }, true)
    const inspBody = document.getElementById('inspBody')
    if (inspBody && typeof MutationObserver !== 'undefined') {
      const obs = new MutationObserver(() => enhanceDetailView())
      obs.observe(inspBody, { childList: true })
    }
  }

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', boot)
  } else {
    boot()
  }
})()
