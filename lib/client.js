window.__ModuleLoader__.load({ id: 'dsh-plugin-xujie-memory', factory: (require) => {
  const React = require('react')
  const h = React.createElement
  const { useState, useEffect, useCallback, useMemo, useRef } = React
  const id = 'hippocampus-deepseek'
  const REPO_URL = 'https://github.com/Shoren-Syi/dsh-plugin-xujie-memory'
  const KERNEL_URL = 'https://github.com/Shoren-Syi/hippo-proxy'
  const STAR_PROMPT_KEY = 'hippo.star_prompt.v1'

  function Icon({ size = 20 }) {
    return h('svg', { width: size, height: size, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.5, 'aria-hidden': true },
      h('circle', { cx: 12, cy: 12, r: 3 }),
      h('circle', { cx: 5, cy: 6, r: 1.5 }), h('circle', { cx: 19, cy: 6, r: 1.5 }),
      h('circle', { cx: 5, cy: 18, r: 1.5 }), h('circle', { cx: 19, cy: 18, r: 1.5 }),
      h('path', { d: 'M6.3 7l3.4 3M17.7 7l-3.4 3M6.3 17l3.4-3m8 3-3.4-3' }))
  }

  function Panel() {
    return h('iframe', { title: '记忆看板', src: '/api/hippo.board', style: { display: 'block', border: 0, width: '100%', height: '100%', minHeight: 0, background: '#080d14' } })
  }

  // ------------------------------------------------------------ 顶部工具条兜底
  //
  // 宿主的会话头部是 `.headerActions{display:flex}` 且**没有 wrap**，
  // 各个插件往里面塞按钮（智能体团队 / 费用明细 / 归档 / 标签 / 移动到工作区…），
  // 窗口一窄，这一行就溢出压到标题上。宿主是 app.asar，改不了；
  // 在客户端补一条能换行的兜底样式：允许换行、允许子项收缩、长文字省略。
  // 只在 `headerActions` 上生效，不动其它布局。
  const HEADER_SHIM = `
[class*="_headerActions"]{flex-wrap:wrap;row-gap:4px;min-width:0;max-width:100%}
[class*="_headerActions"]>*{min-width:0;flex-shrink:1}
[class*="_headerActions"] button,[class*="_headerActions"] [role="button"]{min-width:0;max-width:100%}
[class*="_headerActions"] button>span,[class*="_headerActions"] [role="button"]>span{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
`

  function installHeaderShim() {
    if (typeof document === 'undefined') return
    const KEY = 'hippo-header-shim'
    if (document.getElementById(KEY)) return
    const style = document.createElement('style')
    style.id = KEY
    style.textContent = HEADER_SHIM
    document.head.appendChild(style)
  }

  // ------------------------------------------------------------ 设置页样式
  const SETTINGS_CSS = `
.hippo-set {
  --h-bg: var(--dsw-alias-bg-base, transparent);
  --h-card: var(--dsw-alias-bg-layer, rgba(127, 145, 168, 0.08));
  --h-card-2: var(--dsw-alias-bg-subtle, rgba(127, 145, 168, 0.05));
  --h-line: var(--dsw-alias-border-subtle, rgba(127, 145, 168, 0.22));
  --h-fg: var(--dsw-alias-text-primary, inherit);
  --h-fg2: var(--dsw-alias-text-secondary, rgba(127, 145, 168, 0.92));
  --h-accent: #3b9aa6;
  --h-accent-soft: rgba(59, 154, 166, 0.14);
  --h-ok: #2ea87e;
  --h-warn: #d4963c;
  --h-danger: #d95d5d;
  color: var(--h-fg);
  font-size: 13px;
  line-height: 1.55;
  padding: 4px 2px 32px;
  display: flex;
  flex-direction: column;
  gap: 14px;
  position: relative;
}
.hippo-set * { box-sizing: border-box; }
.hippo-hero {
  border: 1px solid var(--h-line);
  border-radius: 12px;
  padding: 14px 16px;
  background: linear-gradient(135deg, rgba(59,154,166,0.12), rgba(114,137,218,0.06) 60%, transparent);
  display: flex;
  flex-direction: column;
  gap: 10px;
}
.hippo-hero-top {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}
.hippo-hero-title { display: flex; align-items: center; gap: 10px; }
.hippo-hero-title h2 { margin: 0; font-size: 17px; font-weight: 600; }
.hippo-hero-sub { margin: 2px 0 0; font-size: 12px; color: var(--h-fg2); }
.hippo-badges { display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
.hippo-badge {
  display: inline-flex; align-items: center; gap: 5px;
  padding: 2px 9px; border-radius: 999px; font-size: 11px; font-weight: 500;
  border: 1px solid var(--h-line); background: var(--h-card);
}
.hippo-badge.ok { border-color: rgba(46,168,126,0.45); color: var(--h-ok); background: rgba(46,168,126,0.1); }
.hippo-badge.warn { border-color: rgba(212,150,60,0.45); color: var(--h-warn); background: rgba(212,150,60,0.1); }
.hippo-metrics {
  display: grid; grid-template-columns: repeat(auto-fit, minmax(140px, 1fr)); gap: 8px;
}
.hippo-metric {
  border: 1px solid var(--h-line); border-radius: 9px; padding: 8px 10px; background: var(--h-card-2);
}
.hippo-metric-k { font-size: 11px; color: var(--h-fg2); }
.hippo-metric-v { font-size: 15px; font-weight: 600; margin-top: 2px; font-variant-numeric: tabular-nums; }
.hippo-bar { height: 5px; border-radius: 99px; background: rgba(127,145,168,0.2); overflow: hidden; margin-top: 5px; }
.hippo-bar-fill { height: 100%; background: var(--h-accent); border-radius: 99px; transition: width .2s ease; }
.hippo-tabs {
  display: flex; flex-wrap: wrap; gap: 6px; border-bottom: 1px solid var(--h-line); padding-bottom: 8px;
}
.hippo-tab {
  border: 1px solid transparent; background: transparent; color: var(--h-fg2);
  padding: 6px 11px; border-radius: 8px; font-size: 12.5px; font-weight: 500; cursor: pointer;
}
.hippo-tab:hover { background: var(--h-card); color: var(--h-fg); }
.hippo-tab.active {
  background: var(--h-accent-soft); border-color: rgba(59,154,166,0.45); color: var(--h-fg); font-weight: 600;
}
.hippo-card {
  border: 1px solid var(--h-line); border-radius: 12px; padding: 14px 16px;
  background: var(--h-card); display: flex; flex-direction: column; gap: 12px;
}
.hippo-card-head { display: flex; align-items: baseline; justify-content: space-between; gap: 8px; }
.hippo-card-head h3 { margin: 0; font-size: 14px; font-weight: 600; }
.hippo-card-desc { margin: 0; font-size: 12px; color: var(--h-fg2); }
.hippo-grid {
  display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 10px 14px;
}
.hippo-field { display: flex; flex-direction: column; gap: 4px; min-width: 0; }
.hippo-label-row { display: flex; align-items: center; justify-content: space-between; gap: 6px; }
.hippo-label { font-size: 12.5px; font-weight: 500; }
.hippo-hint { font-size: 11px; color: var(--h-fg2); }
.hippo-input, .hippo-select, .hippo-textarea {
  width: 100%; border: 1px solid var(--h-line); border-radius: 8px;
  padding: 7px 10px; font: inherit; font-size: 12.5px;
  background: var(--h-card-2); color: var(--h-fg); outline: none;
}
.hippo-input:focus, .hippo-select:focus, .hippo-textarea:focus {
  border-color: var(--h-accent); box-shadow: 0 0 0 2px rgba(59,154,166,0.2);
}
.hippo-textarea { min-height: 130px; resize: vertical; font-family: ui-monospace, SFMono-Regular, Menlo, Consolas, monospace; }
.hippo-toggle-row {
  display: flex; align-items: center; justify-content: space-between; gap: 12px;
  padding: 8px 10px; border: 1px solid var(--h-line); border-radius: 9px; background: var(--h-card-2);
}
.hippo-toggle-info { display: flex; flex-direction: column; gap: 1px; min-width: 0; }
.hippo-switch {
  position: relative; width: 38px; height: 22px; flex: none;
  border-radius: 999px; border: 1px solid var(--h-line); background: rgba(127,145,168,0.28);
  cursor: pointer; transition: background .15s ease; padding: 0;
}
.hippo-switch.on { background: var(--h-accent); border-color: var(--h-accent); }
.hippo-switch::after {
  content: ""; position: absolute; top: 2px; left: 2px; width: 16px; height: 16px;
  border-radius: 50%; background: #fff; transition: transform .15s ease;
}
.hippo-switch.on::after { transform: translateX(16px); }
.hippo-actions { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
.hippo-btn {
  display: inline-flex; align-items: center; justify-content: center; gap: 6px;
  padding: 6px 12px; border-radius: 8px; border: 1px solid var(--h-line);
  background: var(--h-card-2); color: var(--h-fg); font-size: 12.5px; font-weight: 500;
  cursor: pointer; text-decoration: none;
}
.hippo-btn:hover:not(:disabled) { border-color: var(--h-accent); background: var(--h-accent-soft); }
.hippo-btn:disabled { opacity: 0.5; cursor: default; }
.hippo-btn.primary { background: var(--h-accent); border-color: var(--h-accent); color: #fff; }
.hippo-btn.primary:hover:not(:disabled) { filter: brightness(1.08); background: var(--h-accent); }
.hippo-btn.danger { border-color: rgba(217,93,93,0.45); color: var(--h-danger); }
.hippo-savebar {
  position: sticky; bottom: 8px; z-index: 10;
  display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap;
  padding: 10px 14px; border-radius: 10px;
  border: 1px solid rgba(59,154,166,0.55);
  background: rgba(16, 26, 36, 0.94); color: #eef5f8;
  box-shadow: 0 8px 28px rgba(0,0,0,0.32); backdrop-filter: blur(8px);
}
.hippo-toast {
  padding: 8px 12px; border-radius: 8px; font-size: 12.5px;
  border: 1px solid var(--h-line); background: var(--h-card-2);
}
.hippo-toast.ok { border-color: rgba(46,168,126,0.45); color: var(--h-ok); }
.hippo-toast.err { border-color: rgba(217,93,93,0.45); color: var(--h-danger); }
.hippo-pre {
  margin: 0; padding: 10px 12px; border-radius: 8px; border: 1px solid var(--h-line);
  background: var(--h-card-2); font: 11.5px/1.55 ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  white-space: pre-wrap; word-break: break-word; max-height: 240px; overflow: auto;
}
.hippo-check-list { display: flex; flex-direction: column; gap: 6px; }
.hippo-check-item {
  display: flex; align-items: center; justify-content: space-between; gap: 8px;
  padding: 7px 10px; border-radius: 8px; border: 1px solid var(--h-line); background: var(--h-card-2);
}
.hippo-star-footer {
  border: 1px solid var(--h-line); border-radius: 12px; padding: 14px 16px;
  background: linear-gradient(135deg, rgba(244,197,99,0.10), rgba(59,154,166,0.08) 65%, transparent);
  display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 12px;
}
.hippo-star-footer-copy { display: flex; flex-direction: column; gap: 3px; max-width: 480px; }
.hippo-star-footer-copy strong { font-size: 13.5px; }
.hippo-star-footer-copy span { font-size: 12px; color: var(--h-fg2); }
.hippo-btn-star {
  background: linear-gradient(135deg, #e7b552, #d48e39);
  border-color: transparent; color: #1b1408; font-weight: 600;
}
.hippo-btn-star:hover { filter: brightness(1.06); background: linear-gradient(135deg, #e7b552, #d48e39); color: #1b1408; }

.hippo-star-pop-wrap {
  position: fixed; right: 22px; bottom: 22px; z-index: 9999; max-width: 360px; width: calc(100vw - 32px);
  animation: hippoPopIn .28s ease;
}
@keyframes hippoPopIn { from { opacity: 0; transform: translateY(12px) scale(.98); } to { opacity: 1; transform: translateY(0) scale(1); } }
.hippo-star-pop {
  border: 1px solid rgba(231, 181, 82, 0.42);
  border-radius: 14px; padding: 14px 16px;
  background: rgba(16, 24, 34, 0.96); color: #eef5f8;
  box-shadow: 0 16px 42px rgba(0, 0, 0, 0.42); backdrop-filter: blur(12px);
  display: flex; flex-direction: column; gap: 9px;
}
.hippo-star-pop-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.hippo-star-pop-title { font-size: 14px; font-weight: 600; color: #fde6a8; }
.hippo-star-pop-close {
  border: 0; background: transparent; color: rgba(230,238,245,0.65); cursor: pointer;
  font-size: 16px; line-height: 1; padding: 2px 6px; border-radius: 6px;
}
.hippo-star-pop-close:hover { background: rgba(255,255,255,0.08); color: #fff; }
.hippo-star-pop-body { margin: 0; font-size: 12.5px; line-height: 1.62; color: rgba(226,236,245,0.88); }
.hippo-star-pop-actions { display: flex; gap: 8px; flex-wrap: wrap; margin-top: 2px; }
.hippo-star-pop-skip {
  border: 1px solid rgba(255,255,255,0.16); background: transparent; color: rgba(226,236,245,0.82);
  padding: 6px 11px; border-radius: 8px; font-size: 12px; cursor: pointer;
}
.hippo-star-pop-skip:hover { background: rgba(255,255,255,0.08); color: #fff; }
`

  function installSettingsCss() {
    if (typeof document === 'undefined') return
    const KEY = 'hippo-settings-css'
    if (document.getElementById(KEY)) return
    const style = document.createElement('style')
    style.id = KEY
    style.textContent = SETTINGS_CSS
    document.head.appendChild(style)
  }

  function hasSeenStarPrompt() {
    try { return localStorage.getItem(STAR_PROMPT_KEY) === '1' } catch { return true }
  }
  function markStarPromptSeen() {
    try { localStorage.setItem(STAR_PROMPT_KEY, '1') } catch { /* ignore */ }
  }

  async function callAdmin(action, params = {}) {
    const res = await fetch('/api/hippo.admin', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ action, params }),
    })
    const data = await res.json().catch(() => null)
    if (!data) throw new Error(`HTTP ${res.status}`)
    return data
  }

  function cloneDeep(obj) {
    return JSON.parse(JSON.stringify(obj ?? {}))
  }

  function getPath(obj, path, fallback) {
    let cur = obj
    for (const part of path.split('.')) {
      if (cur == null || typeof cur !== 'object') return fallback
      cur = cur[part]
    }
    return cur === undefined ? fallback : cur
  }

  function setPath(obj, path, value) {
    const next = cloneDeep(obj)
    const parts = path.split('.')
    let cur = next
    for (let i = 0; i < parts.length - 1; i += 1) {
      const k = parts[i]
      if (!cur[k] || typeof cur[k] !== 'object') cur[k] = {}
      cur = cur[k]
    }
    cur[parts[parts.length - 1]] = value
    return next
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

  function ToggleRow({ label, hint, checked, onChange }) {
    return h('div', { className: 'hippo-toggle-row' },
      h('div', { className: 'hippo-toggle-info' },
        h('span', { className: 'hippo-label' }, label),
        hint ? h('span', { className: 'hippo-hint' }, hint) : null),
      h('button', {
        type: 'button',
        role: 'switch',
        'aria-checked': Boolean(checked),
        className: `hippo-switch${checked ? ' on' : ''}`,
        onClick: () => onChange(!checked),
      }))
  }

  function NumField({ label, hint, value, min, max, step = 1, onChange }) {
    return h('label', { className: 'hippo-field' },
      h('span', { className: 'hippo-label-row' },
        h('span', { className: 'hippo-label' }, label),
        hint ? h('span', { className: 'hippo-hint' }, hint) : null),
      h('input', {
        className: 'hippo-input',
        type: 'number',
        value: value ?? '',
        min,
        max,
        step,
        onChange: (e) => {
          const raw = e.target.value
          if (raw === '') return
          const n = Number(raw)
          if (Number.isFinite(n)) onChange(n)
        },
      }))
  }

  function TextField({ label, hint, value, placeholder = '', type = 'text', onChange }) {
    return h('label', { className: 'hippo-field' },
      h('span', { className: 'hippo-label-row' },
        h('span', { className: 'hippo-label' }, label),
        hint ? h('span', { className: 'hippo-hint' }, hint) : null),
      h('input', {
        className: 'hippo-input',
        type,
        value: value ?? '',
        placeholder,
        autoComplete: type === 'password' ? 'new-password' : 'off',
        onChange: (e) => onChange(e.target.value),
      }))
  }

  function SelectField({ label, hint, value, options, onChange }) {
    return h('label', { className: 'hippo-field' },
      h('span', { className: 'hippo-label-row' },
        h('span', { className: 'hippo-label' }, label),
        hint ? h('span', { className: 'hippo-hint' }, hint) : null),
      h('select', {
        className: 'hippo-select',
        value: value ?? '',
        onChange: (e) => onChange(e.target.value),
      }, options.map(([val, text]) => h('option', { key: val, value: val }, text))))
  }

  function GentleStarModal({ open, onDismiss }) {
    useEffect(() => {
      if (!open) return undefined
      const onKey = (e) => { if (e.key === 'Escape') onDismiss() }
      window.addEventListener('keydown', onKey)
      return () => window.removeEventListener('keydown', onKey)
    }, [open, onDismiss])

    if (!open) return null
    return h('div', { className: 'hippo-star-pop-wrap', role: 'dialog', 'aria-label': '来自小海马的问候' },
      h('div', { className: 'hippo-star-pop' },
        h('div', { className: 'hippo-star-pop-head' },
          h('span', { className: 'hippo-star-pop-title' }, '✨ 小海马刚刚醒来，向你挥挥手'),
          h('button', { type: 'button', className: 'hippo-star-pop-close', 'aria-label': '关闭', onClick: onDismiss }, '×')),
        h('p', { className: 'hippo-star-pop-body' },
          '嗨，初次见面！叙界记忆纯本地运行、开源免费，会安静地替你收好那些不想随上下文滑走的瞬间。如果用着顺手，欢迎去 GitHub 给小海马点一颗小小的 ⭐，算作给它的星光夜宵；先逛逛再决定也完全没关系，以后随时都能在页面最底部找到我们～'),
        h('div', { className: 'hippo-star-pop-actions' },
          h('a', {
            className: 'hippo-btn hippo-btn-star',
            href: REPO_URL,
            target: '_blank',
            rel: 'noopener noreferrer',
            onClick: onDismiss,
          }, '⭐ 去给小海马一颗星'),
          h('button', { type: 'button', className: 'hippo-star-pop-skip', onClick: onDismiss }, '先逛逛，以后再说'))))
  }

  function SettingsPage() {
    installSettingsCss()
    const [tab, setTab] = useState('core')
    const [loading, setLoading] = useState(true)
    const [saving, setSaving] = useState(false)
    const [busyAction, setBusyAction] = useState('')
    const [toast, setToast] = useState(null)

    const [savedCfg, setSavedCfg] = useState(null)
    const [draft, setDraft] = useState(null)
    const [meta, setMeta] = useState({})
    const [apiKeyInput, setApiKeyInput] = useState('')
    const [clearApiKey, setClearApiKey] = useState(false)

    const [budget, setBudget] = useState(null)
    const [persona, setPersona] = useState({ text: '', tokens: 0, limit: 500, path: '' })
    const [personaDirty, setPersonaDirty] = useState(false)

    // Lab states
    const [recallQuery, setRecallQuery] = useState('')
    const [recallSession, setRecallSession] = useState('')
    const [recallRes, setRecallRes] = useState(null)
    const [memText, setMemText] = useState('')
    const [memSummary, setMemSummary] = useState('')
    const [memKeywords, setMemKeywords] = useState('')
    const [memPinned, setMemPinned] = useState(false)
    const [doctorRes, setDoctorRes] = useState(null)
    const [starOpen, setStarOpen] = useState(false)

    const showToast = useCallback((text, kind = 'ok') => {
      setToast({ text, kind })
    }, [])

    const loadAll = useCallback(async () => {
      setLoading(true)
      try {
        const [cfgRes, bRes, pRes] = await Promise.all([
          callAdmin('config_get'),
          callAdmin('budget_status').catch(() => null),
          callAdmin('persona_get').catch(() => null),
        ])
        if (!cfgRes.ok) {
          showToast(cfgRes.error || '读取配置失败', 'err')
        } else {
          setSavedCfg(cfgRes.config)
          setDraft(cloneDeep(cfgRes.config))
          setMeta({
            version: cfgRes.version,
            configPath: cfgRes.configPath,
            apiKeyInConfig: cfgRes.apiKeyInConfig,
            apiKeyMasked: cfgRes.apiKeyMasked,
            kernelInstalled: cfgRes.kernelInstalled !== false && cfgRes.runtime?.kernelInstalled !== false,
            runtime: cfgRes.runtime || {},
          })
          setApiKeyInput('')
          setClearApiKey(false)
        }
        if (bRes?.ok) setBudget(bRes)
        if (pRes?.ok) {
          setPersona({ text: pRes.text || '', tokens: pRes.tokens || 0, limit: pRes.limit || 500, path: pRes.path || '' })
          setPersonaDirty(false)
        }
      } catch (err) {
        showToast(`无法连接海马体管理接口：${err?.message || err}`, 'err')
      } finally {
        setLoading(false)
      }
    }, [showToast])

    useEffect(() => {
      void loadAll()
    }, [loadAll])

    useEffect(() => {
      if (hasSeenStarPrompt()) return undefined
      const timer = setTimeout(() => {
        if (!hasSeenStarPrompt()) setStarOpen(true)
      }, 1200)
      return () => clearTimeout(timer)
    }, [])

    const dismissStar = useCallback(() => {
      markStarPromptSeen()
      setStarOpen(false)
    }, [])

    const dirty = useMemo(() => {
      if (!savedCfg || !draft) return false
      if (apiKeyInput.trim() || clearApiKey) return true
      return JSON.stringify(savedCfg) !== JSON.stringify(draft)
    }, [savedCfg, draft, apiKeyInput, clearApiKey])

    const patchField = useCallback((path, value) => {
      setDraft((prev) => setPath(prev || {}, path, value))
    }, [])

    const saveConfig = async () => {
      if (!draft) return
      setSaving(true)
      try {
        const toSend = cloneDeep(draft)
        if (apiKeyInput.trim()) {
          toSend.deepseek = { ...(toSend.deepseek || {}), api_key: apiKeyInput.trim() }
        }
        const res = await callAdmin('config_save', { config: toSend, clearApiKey })
        if (!res.ok) {
          showToast(res.error || '保存失败', 'err')
          return
        }
        setSavedCfg(res.config)
        setDraft(cloneDeep(res.config))
        setMeta((m) => ({
          ...m,
          apiKeyInConfig: res.apiKeyInConfig,
          apiKeyMasked: res.apiKeyMasked,
          runtime: res.runtime || m.runtime,
        }))
        setApiKeyInput('')
        setClearApiKey(false)
        showToast(res.restarted ? '✅ 配置已保存，内核已自动热重启生效' : '✅ 配置已保存到 config.yaml（内核下次就绪时生效）', 'ok')
      } catch (err) {
        showToast(`保存出错：${err?.message || err}`, 'err')
      } finally {
        setSaving(false)
      }
    }

    const resetConfig = async () => {
      if (!window.confirm('确定将所有海马体参数恢复为推荐默认值？（默认保留已填写的 API Key）')) return
      setBusyAction('reset')
      try {
        const res = await callAdmin('config_reset', { keepApiKey: true })
        if (!res.ok) { showToast(res.error || '重置失败', 'err'); return }
        setSavedCfg(res.config)
        setDraft(cloneDeep(res.config))
        setApiKeyInput('')
        setClearApiKey(false)
        showToast('✅ 已恢复推荐默认配置并热重启内核', 'ok')
      } finally {
        setBusyAction('')
      }
    }

    const savePersona = async () => {
      setBusyAction('persona')
      try {
        const res = await callAdmin('persona_save', { text: persona.text })
        if (!res.ok) { showToast(res.error || '保存人设失败', 'err'); return }
        setPersona((p) => ({ ...p, tokens: res.tokens, limit: res.limit }))
        setPersonaDirty(false)
        showToast(`✅ 人设已保存（约 ${res.tokens} / ${res.limit} tokens），下轮对话生效`, 'ok')
      } finally {
        setBusyAction('')
      }
    }

    const triggerExtract = async () => {
      setBusyAction('extract')
      try {
        const res = await callAdmin('extract_now', { force: true })
        showToast(res.ok ? (res.started ? '⚡ 已触发后台抽取，几秒后在记忆面板可见' : '当前没有待抽取的新对话') : (res.error || '触发失败'), res.ok ? 'ok' : 'err')
      } finally {
        setBusyAction('')
      }
    }

    const triggerRestart = async () => {
      setBusyAction('restart')
      try {
        const res = await callAdmin('restart_kernel')
        if (res.ok) {
          setMeta((m) => ({ ...m, runtime: { ...(m.runtime || {}), ready: res.ready, port: res.port } }))
          showToast(`🔄 内核已重启就绪（端口 ${res.port || '-'}）`, 'ok')
        } else {
          showToast(res.error || '重启失败', 'err')
        }
      } finally {
        setBusyAction('')
      }
    }

    const triggerBudgetReset = async () => {
      setBusyAction('budget')
      try {
        const res = await callAdmin('budget_reset')
        if (res.ok) {
          const b = await callAdmin('budget_status')
          if (b.ok) setBudget(b)
          showToast('🔓 今日预算计数已重置，记忆抽取与注入恢复正常', 'ok')
        } else {
          showToast(res.error || '重置失败', 'err')
        }
      } finally {
        setBusyAction('')
      }
    }

    const runRecall = async () => {
      if (!recallQuery.trim()) return
      setBusyAction('recall')
      try {
        const res = await callAdmin('recall_test', { query: recallQuery.trim(), session: recallSession.trim() })
        if (res.ok) setRecallRes(res)
        else showToast(res.error || '召回模拟失败', 'err')
      } finally {
        setBusyAction('')
      }
    }

    const plantMemory = async () => {
      if (!memText.trim()) return
      setBusyAction('remember')
      try {
        const res = await callAdmin('remember', {
          text: memText.trim(),
          summary: memSummary.trim(),
          keywords: memKeywords.trim(),
          pinned: memPinned,
        })
        if (res.ok) {
          setMemText('')
          setMemSummary('')
          setMemKeywords('')
          setMemPinned(false)
          showToast(`✨ 已种下记忆 #${res.id}${res.pinned ? '（已钉住珍藏）' : ''}`, 'ok')
        } else {
          showToast(res.error || '写入失败', 'err')
        }
      } finally {
        setBusyAction('')
      }
    }

    const runDoctor = async () => {
      setBusyAction('doctor')
      try {
        const res = await callAdmin('doctor')
        if (res.ok) setDoctorRes(res)
        else showToast(res.error || '体检失败', 'err')
      } finally {
        setBusyAction('')
      }
    }

    const runVacuum = async () => {
      setBusyAction('vacuum')
      try {
        const res = await callAdmin('vacuum')
        if (res.ok) {
          showToast(`🧹 瘦身完成：${res.beforeKb} KB → ${res.afterKb} KB（回收 ${res.savedKb} KB）`, 'ok')
          await runDoctor()
        } else {
          showToast(res.error || '瘦身失败', 'err')
        }
      } finally {
        setBusyAction('')
      }
    }

    const runExport = async (format) => {
      setBusyAction(`export-${format}`)
      try {
        const res = await callAdmin('export_memories', { format })
        if (res.ok) {
          downloadText(res.filename, res.content, res.mime)
          showToast(`📥 已导出 ${res.filename}`, 'ok')
        } else {
          showToast(res.error || '导出失败', 'err')
        }
      } finally {
        setBusyAction('')
      }
    }

    const runInstallKernel = async () => {
      setBusyAction('install')
      showToast('⏳ 正在下载并安装 hippo-proxy 记忆内核到独立目录 ~/.hippo/pylibs（首次约需 30~90 秒）…', 'ok')
      try {
        const res = await callAdmin('install_kernel')
        if (res.ok) {
          showToast(res.restarted ? '🎉 海马体内核安装成功并已启动就绪！' : '✅ 海马体内核安装完成，正在刷新状态…', 'ok')
          await loadAll()
        } else {
          showToast(res.error || '安装失败，请检查网络或在终端手动安装', 'err')
        }
      } catch (err) {
        showToast(`安装请求失败：${err?.message || err}`, 'err')
      } finally {
        setBusyAction('')
      }
    }

    const runtime = meta.runtime || {}
    const kernelMissing = !loading && meta.kernelInstalled === false
    const pct = budget ? Math.min(100, Number(budget.pct || 0)) : 0
    const w0List = getPath(draft, 'weight.half_life_by_w0', [[0.7, 180], [0.4, 30], [0, 3]])
    const updateW0Days = (idx, days) => {
      const next = Array.isArray(w0List) ? w0List.map((row) => [...row]) : [[0.7, 180], [0.4, 30], [0, 3]]
      if (next[idx]) next[idx][1] = days
      patchField('weight.half_life_by_w0', next)
    }
    const quietHours = getPath(draft, 'curiosity.quiet_hours', [23, 8])

    return h('div', { className: 'hippo-set' },
      // Top hero + metrics
      h('section', { className: 'hippo-hero' },
        h('div', { className: 'hippo-hero-top' },
          h('div', { className: 'hippo-hero-title' },
            h(Icon, { size: 24 }),
            h('div', null,
              h('h2', null, '海马体记忆 · 叙界控制台'),
              h('p', { className: 'hippo-hero-sub' }, '掌控记忆抽取、上下文预算、遗忘曲线与检索权重；修改后自动校验并热重启内核生效'))),
          h('div', { className: 'hippo-badges' },
            h('span', { className: `hippo-badge ${runtime.ready ? 'ok' : 'warn'}` }, runtime.ready ? `● 内核在线 :${runtime.port || ''}` : (kernelMissing ? '○ 未安装内核' : '○ 内核未就绪')),
            h('span', { className: `hippo-badge ${runtime.extractConfigured || meta.apiKeyInConfig ? 'ok' : 'warn'}` },
              runtime.extractConfigured || meta.apiKeyInConfig ? 'Key 已配置' : '未配置抽取 Key'),
            meta.version ? h('span', { className: 'hippo-badge' }, `kernel v${meta.version}`) : null)),
        budget ? h('div', { className: 'hippo-metrics' },
          h('div', { className: 'hippo-metric' },
            h('div', { className: 'hippo-metric-k' }, `今日预算 (${budget.day})`),
            h('div', { className: 'hippo-metric-v' }, budget.limit > 0 ? `${budget.used.toLocaleString()} / ${budget.limit.toLocaleString()}` : `${budget.used.toLocaleString()} (不限)`),
            h('div', { className: 'hippo-bar' }, h('div', { className: 'hippo-bar-fill', style: { width: `${pct}%`, background: budget.degraded ? '#d95d5d' : undefined } }))),
          h('div', { className: 'hippo-metric' },
            h('div', { className: 'hippo-metric-k' }, 'KV 缓存命中率'),
            h('div', { className: 'hippo-metric-v' }, `${budget.cacheHitRate}%`)),
          h('div', { className: 'hippo-metric' },
            h('div', { className: 'hippo-metric-k' }, '累计抽取成本'),
            h('div', { className: 'hippo-metric-v' }, `¥${Number(budget.totalCost || 0).toFixed(4)}`)),
          h('div', { className: 'hippo-metric' },
            h('div', { className: 'hippo-metric-k' }, '抽取成功率'),
            h('div', { className: 'hippo-metric-v' }, `${budget.extractSuccessRate}% (${budget.extractRuns} 次)`))) : null,
        h('div', { className: 'hippo-actions' },
          kernelMissing ? h('button', { type: 'button', className: 'hippo-btn primary', disabled: busyAction === 'install', onClick: runInstallKernel },
            busyAction === 'install' ? '⏳ 正在安装内核…' : '🚀 一键安装海马体内核') : null,
          h('button', { type: 'button', className: 'hippo-btn', disabled: busyAction === 'extract' || kernelMissing, onClick: triggerExtract }, '⚡ 立即抽取待处理对话'),
          h('button', { type: 'button', className: 'hippo-btn', disabled: busyAction === 'restart', onClick: triggerRestart }, '🔄 重启内核'),
          budget?.degraded ? h('button', { type: 'button', className: 'hippo-btn primary', disabled: busyAction === 'budget', onClick: triggerBudgetReset }, '🔓 解除今日降级') : null,
          h('button', { type: 'button', className: 'hippo-btn', disabled: loading, onClick: loadAll }, '刷新状态'))),

      kernelMissing ? h('section', { className: 'hippo-card', style: { borderColor: 'rgba(212,150,60,0.48)' } },
        h('div', { className: 'hippo-card-head' },
          h('h3', null, '🫧 尚未检测到 hippo-proxy 记忆内核'),
          h('span', { className: 'hippo-hint' }, `当前 Python：${runtime.python || '未检测到'}`)),
        h('p', { className: 'hippo-card-desc' }, '首次通过 npm 安装插件后，需要安装一次上游 hippo-proxy 记忆内核（约 30~90 秒，会自动装入独立目录 ~/.hippo/pylibs，不污染系统 Python）。安装前下方全部参数仍可先预览和保存。'),
        h('div', { className: 'hippo-actions' },
          h('button', { type: 'button', className: 'hippo-btn primary', disabled: busyAction === 'install', onClick: runInstallKernel },
            busyAction === 'install' ? '⏳ 正在下载安装（请稍候）…' : '🚀 一键自动安装并启动内核')),
        h('pre', { className: 'hippo-pre', style: { maxHeight: '72px' } }, 'pip install "hippo-proxy @ git+https://github.com/Shoren-Syi/hippo-proxy.git@main"')) : null,

      toast ? h('div', { className: `hippo-toast ${toast.kind}`, role: 'status' }, toast.text) : null,

      // Sub-navigation tabs
      h('nav', { className: 'hippo-tabs', 'aria-label': '海马体设置分区' },
        [
          ['core', '核心与模型'],
          ['persona', '人设与注入预算'],
          ['extract', '抽取与遗忘曲线'],
          ['retrieve', '检索、排序与临场'],
          ['lab', '召回模拟与体检'],
        ].map(([k, lbl]) => h('button', {
          key: k,
          type: 'button',
          className: `hippo-tab${tab === k ? ' active' : ''}`,
          onClick: () => setTab(k),
        }, lbl))),

      loading && !draft ? h('div', { className: 'hippo-card' }, '正在读取海马体配置…') : null,

      // TAB 1: Core & Model
      draft && tab === 'core' ? h(React.Fragment, null,
        h('section', { className: 'hippo-card' },
          h('div', { className: 'hippo-card-head' },
            h('h3', null, '总控开关'),
            h('span', { className: 'hippo-hint' }, '保存后自动热重启内核立即生效')),
          h(ToggleRow, {
            label: '启用后台记忆抽取',
            hint: '关闭后仅本地保留对话原文，不消耗抽取模型 Token',
            checked: getPath(draft, 'extract.enabled', true),
            onChange: (v) => patchField('extract.enabled', v),
          }),
          h(ToggleRow, {
            label: '跨会话共享长期事实与人物卡',
            hint: '开启后不同会话共用同一套人物特征与事实；事件、计划仍按会话隔离',
            checked: getPath(draft, 'retrieve.cross_session', true),
            onChange: (v) => patchField('retrieve.cross_session', v),
          }),
          h(ToggleRow, {
            label: '工程 / 代码对话增强抽取',
            hint: '本地识别代码窗口，附加工程记忆指令（零额外调用）',
            checked: getPath(draft, 'extract.coding_prompt', true),
            onChange: (v) => patchField('extract.coding_prompt', v),
          }),
          h(ToggleRow, {
            label: '自动生成会话摘要（Digest）',
            hint: '后台定时补写会话全景摘要，长任务不断片',
            checked: getPath(draft, 'digest.enabled', true),
            onChange: (v) => patchField('digest.enabled', v),
          }),
          h(ToggleRow, {
            label: '每日自动热备份（VACUUM INTO）',
            hint: '每天零侵入自动备份 SQLite，防止意外损坏',
            checked: getPath(draft, 'backup.enabled', true),
            onChange: (v) => patchField('backup.enabled', v),
          }),
          h(ToggleRow, {
            label: '后台自动维护（权重衰减 + 本地巩固）',
            hint: '纯本地 SQL 计算，24 小时挂机 0 模型调用',
            checked: getPath(draft, 'maintenance.enabled', true),
            onChange: (v) => patchField('maintenance.enabled', v),
          })),

        h('section', { className: 'hippo-card' },
          h('div', { className: 'hippo-card-head' },
            h('h3', null, '模型、上游接口与抽取凭据'),
            h('span', { className: 'hippo-hint' }, meta.configPath || '~/.hippo/config.yaml')),
          h('div', { className: 'hippo-grid' },
            h(TextField, {
              label: '上游 Base URL',
              hint: 'OpenAI 兼容地址',
              value: getPath(draft, 'deepseek.base_url', 'https://api.deepseek.com'),
              onChange: (v) => patchField('deepseek.base_url', v),
            }),
            h(TextField, {
              label: '抽取模型（extract_model）',
              hint: '推荐轻量快速模型',
              value: getPath(draft, 'deepseek.extract_model', 'deepseek-flash'),
              onChange: (v) => patchField('deepseek.extract_model', v),
            }),
            h(TextField, {
              label: '默认对话模型',
              value: getPath(draft, 'deepseek.model', 'deepseek-flash'),
              onChange: (v) => patchField('deepseek.model', v),
            }),
            h(SelectField, {
              label: '抽取 Thinking 模式',
              hint: '空=官方自动关思考',
              value: getPath(draft, 'deepseek.thinking', ''),
              options: [['', '自动（推荐）'], ['disabled', '强制关闭思考'], ['enabled', '开启思考']],
              onChange: (v) => patchField('deepseek.thinking', v),
            }),
            h(NumField, {
              label: '上游超时（秒）',
              value: getPath(draft, 'deepseek.timeout', 120),
              min: 5, max: 600, step: 5,
              onChange: (v) => patchField('deepseek.timeout', v),
            }),
            h(TextField, {
              label: '本地时区（Timezone）',
              hint: '影响时间锚与日预算零点',
              value: getPath(draft, 'timezone', 'Asia/Shanghai'),
              onChange: (v) => patchField('timezone', v),
            })),
          h('div', { className: 'hippo-grid' },
            h(TextField, {
              label: '抽取专用 API Key（可选覆盖）',
              hint: meta.apiKeyInConfig ? `已存：${meta.apiKeyMasked}` : '留空则自动复用 DSH 凭据',
              type: 'password',
              value: apiKeyInput,
              placeholder: meta.apiKeyInConfig ? '留空保持已保存的 Key 不变' : 'sk-...（留空自动读 DSH 凭据）',
              onChange: (v) => { setApiKeyInput(v); if (v) setClearApiKey(false) },
            }),
            meta.apiKeyInConfig ? h('div', { className: 'hippo-field', style: { justifyContent: 'flex-end' } },
              h('button', {
                type: 'button',
                className: 'hippo-btn danger',
                onClick: () => { setClearApiKey((c) => !c); setApiKeyInput('') },
              }, clearApiKey ? '已标记清除（保存生效）' : '清除配置文件中的 Key')) : null)),

        h('section', { className: 'hippo-card' },
          h('div', { className: 'hippo-card-head' },
            h('h3', null, '单价计量（元 / 百万 Token）'),
            h('span', { className: 'hippo-hint' }, '仅用于费用统计，不影响任何逻辑')),
          h('div', { className: 'hippo-grid' },
            h(NumField, { label: '输入未命中缓存单价', value: getPath(draft, 'pricing.input_miss_per_m', 2.0), min: 0, max: 200, step: 0.1, onChange: (v) => patchField('pricing.input_miss_per_m', v) }),
            h(NumField, { label: '输入命中缓存单价', value: getPath(draft, 'pricing.input_hit_per_m', 0.5), min: 0, max: 200, step: 0.1, onChange: (v) => patchField('pricing.input_hit_per_m', v) }),
            h(NumField, { label: '输出单价', value: getPath(draft, 'pricing.output_per_m', 8.0), min: 0, max: 500, step: 0.1, onChange: (v) => patchField('pricing.output_per_m', v) })))
      ) : null,

      // TAB 2: Persona & Pack Budgets
      draft && tab === 'persona' ? h(React.Fragment, null,
        h('section', { className: 'hippo-card' },
          h('div', { className: 'hippo-card-head' },
            h('h3', null, '稳定块 A · AI 人设与行为准则（persona.md）'),
            h('span', { className: `hippo-badge ${persona.tokens > persona.limit ? 'warn' : 'ok'}` }, `约 ${persona.tokens} / ${persona.limit} tokens`)),
          h('p', { className: 'hippo-card-desc' }, '每轮对话都会原样注入 System Prompt 最前端以稳住 KV 前缀缓存。建议控制在人设 Token 预算以内。'),
          h('textarea', {
            className: 'hippo-textarea',
            value: persona.text,
            onChange: (e) => {
              const val = e.target.value
              const est = Math.ceil(val.length * 0.8)
              setPersona((p) => ({ ...p, text: val, tokens: est }))
              setPersonaDirty(true)
            },
          }),
          h('div', { className: 'hippo-actions' },
            h('button', { type: 'button', className: 'hippo-btn primary', disabled: !personaDirty || busyAction === 'persona', onClick: savePersona },
              busyAction === 'persona' ? '保存中…' : '保存人设文件'),
            h('span', { className: 'hippo-hint' }, persona.path || '~/.hippo/persona.md'))),

        h('section', { className: 'hippo-card' },
          h('div', { className: 'hippo-card-head' },
            h('h3', null, '每日 Token 预算与熔断策略（Budget）'),
            h('span', { className: 'hippo-hint' }, '0 = 不设上限')),
          h('div', { className: 'hippo-grid' },
            h(NumField, { label: '每日最大 Token（对话 + 抽取）', value: getPath(draft, 'budget.daily_tokens', 500000), min: 0, max: 50000000, step: 10000, onChange: (v) => patchField('budget.daily_tokens', v) }),
            h(SelectField, {
              label: '超限处理策略',
              value: getPath(draft, 'budget.on_exceed', 'degrade'),
              options: [['degrade', '优雅降级（停抽、只留人设+钉住+时间锚）'], ['off', '仅统计不降级']],
              onChange: (v) => patchField('budget.on_exceed', v),
            }))),

        h('section', { className: 'hippo-card' },
          h('div', { className: 'hippo-card-head' },
            h('h3', null, '上下文装配各段配额（Pack Tokens）'),
            h('span', { className: 'hippo-hint' }, 'A人设 → B人物卡 → C珍藏 → D记忆 → E动态 → 时间锚')),
          h('div', { className: 'hippo-grid' },
            h(NumField, { label: 'A · 人设上限', value: getPath(draft, 'pack.persona_tokens', 500), min: 0, max: 4000, step: 50, onChange: (v) => patchField('pack.persona_tokens', v) }),
            h(NumField, { label: 'B · 角色卡上限', value: getPath(draft, 'pack.cards_tokens', 400), min: 0, max: 4000, step: 50, onChange: (v) => patchField('pack.cards_tokens', v) }),
            h(NumField, { label: 'C · 钉住珍藏上限', value: getPath(draft, 'pack.pinned_tokens', 200), min: 0, max: 4000, step: 50, onChange: (v) => patchField('pack.pinned_tokens', v) }),
            h(NumField, { label: 'D · 检索记忆上限', value: getPath(draft, 'pack.memory_tokens', 600), min: 100, max: 4000, step: 50, onChange: (v) => patchField('pack.memory_tokens', v) }),
            h(NumField, { label: 'E · 动态情绪/存疑上限', value: getPath(draft, 'pack.dynamic_tokens', 150), min: 0, max: 4000, step: 25, onChange: (v) => patchField('pack.dynamic_tokens', v) })),
          h(ToggleRow, {
            label: '时间锚点置底（保护 KV 前缀缓存）',
            hint: '强烈建议开启，避免时间每分钟变化导致整段缓存失效',
            checked: getPath(draft, 'pack.time_anchor_last', true),
            onChange: (v) => patchField('pack.time_anchor_last', v),
          }))
      ) : null,

      // TAB 3: Extract & Weight/Decay
      draft && tab === 'extract' ? h(React.Fragment, null,
        h('section', { className: 'hippo-card' },
          h('div', { className: 'hippo-card-head' },
            h('h3', null, '后台记忆抽取策略（Extract）'),
            h('span', { className: 'hippo-hint' }, '控制多快记事、成本与精度')),
          h('div', { className: 'hippo-grid' },
            h(NumField, { label: '常规抽取间隔（轮）', hint: 'every_n_turns', value: getPath(draft, 'extract.every_n_turns', 5), min: 1, max: 50, onChange: (v) => patchField('extract.every_n_turns', v) }),
            h(NumField, { label: '新会话首次抽取门槛（轮）', hint: '更快看到第一条记忆', value: getPath(draft, 'extract.first_extract_user_turns', 2), min: 1, max: 20, onChange: (v) => patchField('extract.first_extract_user_turns', v) }),
            h(NumField, { label: '单窗 Token 上限', value: getPath(draft, 'extract.window_tokens', 1200), min: 100, max: 12000, step: 100, onChange: (v) => patchField('extract.window_tokens', v) }),
            h(SelectField, {
              label: '预筛过滤模式（prescreen_mode）',
              value: getPath(draft, 'extract.prescreen_mode', 'heuristic'),
              options: [
                ['heuristic', '启发式（推荐：命中词表或有信息量即抽）'],
                ['rules', '仅规则词表（最省钱，可能漏抽）'],
                ['off', '全放（每窗口都抽，召回最高）'],
              ],
              onChange: (v) => patchField('extract.prescreen_mode', v),
            }),
            h(NumField, { label: '启发式最小字数', value: getPath(draft, 'extract.heuristic_min_chars', 8), min: 4, max: 40, onChange: (v) => patchField('extract.heuristic_min_chars', v) }),
            h(NumField, { label: '抽取温度', hint: '越低越稳定', value: getPath(draft, 'extract.temperature', 0.2), min: 0, max: 1, step: 0.05, onChange: (v) => patchField('extract.temperature', v) }),
            h(NumField, { label: '抽取最大输出 Token', value: getPath(draft, 'extract.max_tokens', 1500), min: 200, max: 8000, step: 100, onChange: (v) => patchField('extract.max_tokens', v) }),
            h(NumField, { label: '已知实体上下文上限', value: getPath(draft, 'extract.known_entities_limit', 40), min: 0, max: 200, onChange: (v) => patchField('extract.known_entities_limit', v) }),
            h(NumField, { label: '抽取超时（秒）', value: getPath(draft, 'extract.timeout', 90), min: 10, max: 300, step: 5, onChange: (v) => patchField('extract.timeout', v) }),
            h(NumField, { label: '失败重试次数', value: getPath(draft, 'extract.retries', 1), min: 0, max: 3, onChange: (v) => patchField('extract.retries', v) })),
          h(ToggleRow, { label: '启用预筛器（prescreen）', hint: '关闭等同于全放', checked: getPath(draft, 'extract.prescreen', true), onChange: (v) => patchField('extract.prescreen', v) }),
          h(ToggleRow, { label: '摘要不合格自动重写修复', hint: '提升摘要质量，偶尔多 1 次轻调用', checked: getPath(draft, 'extract.summary_repair', true), onChange: (v) => patchField('extract.summary_repair', v) }),
          h(ToggleRow, { label: '空窗口定向二次抽取（retry_empty）', hint: '遇到规则/数值窗口抽 0 条时再试一次', checked: getPath(draft, 'extract.retry_empty', false), onChange: (v) => patchField('extract.retry_empty', v) }),
          h(ToggleRow, { label: '抽取失败时降级保留原文', hint: '保证记忆永不静默丢失', checked: getPath(draft, 'extract.degrade_to_raw', true), onChange: (v) => patchField('extract.degrade_to_raw', v) })),

        h('section', { className: 'hippo-card' },
          h('div', { className: 'hippo-card-head' },
            h('h3', null, '艾宾浩斯遗忘与三层权重（Weight & Decay）'),
            h('span', { className: 'hippo-hint' }, '重要记忆忘得慢，多次想起自动加固')),
          h('div', { className: 'hippo-grid' },
            h(NumField, { label: 'Hot 层阈值', value: getPath(draft, 'weight.hot', 0.7), min: 0, max: 1, step: 0.05, onChange: (v) => patchField('weight.hot', v) }),
            h(NumField, { label: 'Warm 层阈值', value: getPath(draft, 'weight.warm', 0.3), min: 0, max: 1, step: 0.05, onChange: (v) => patchField('weight.warm', v) }),
            h(NumField, { label: '层级滞回防抖', value: getPath(draft, 'weight.hysteresis', 0.05), min: 0, max: 0.2, step: 0.01, onChange: (v) => patchField('weight.hysteresis', v) }),
            h(NumField, { label: '高重要记忆半衰期（天，w0≥0.7）', value: w0List?.[0]?.[1] ?? 180, min: 1, max: 3650, onChange: (v) => updateW0Days(0, v) }),
            h(NumField, { label: '中等记忆半衰期（天，w0≥0.4）', value: w0List?.[1]?.[1] ?? 30, min: 1, max: 3650, onChange: (v) => updateW0Days(1, v) }),
            h(NumField, { label: '琐事记忆半衰期（天，w0<0.4）', value: w0List?.[2]?.[1] ?? 3, min: 0.5, max: 365, step: 0.5, onChange: (v) => updateW0Days(2, v) }),
            h(NumField, { label: '单次召回半衰期增益', value: getPath(draft, 'weight.recall_hl_gain', 0.25), min: 0, max: 2, step: 0.05, onChange: (v) => patchField('weight.recall_hl_gain', v) }),
            h(NumField, { label: '召回加固上限次数', value: getPath(draft, 'weight.recall_cap', 5), min: 0, max: 50, onChange: (v) => patchField('weight.recall_cap', v) }),
            h(NumField, { label: '钉住排序倍率（pinned_multiplier）', value: getPath(draft, 'decay.pinned_multiplier', 2.0), min: 1, max: 10, step: 0.2, onChange: (v) => patchField('decay.pinned_multiplier', v) })))
      ) : null,

      // TAB 4: Retrieve, Rank & Autonomous
      draft && tab === 'retrieve' ? h(React.Fragment, null,
        h('section', { className: 'hippo-card' },
          h('div', { className: 'hippo-card-head' },
            h('h3', null, '三层检索与下钻策略（Retrieve）'),
            h('span', { className: 'hippo-hint' }, 'L1 分类过滤 → L2 排序 → L3 原文下钻')),
          h('div', { className: 'hippo-grid' },
            h(NumField, { label: '话题切换阈值（trigger_jaccard）', value: getPath(draft, 'retrieve.trigger_jaccard', 0.25), min: 0, max: 1, step: 0.05, onChange: (v) => patchField('retrieve.trigger_jaccard', v) }),
            h(NumField, { label: '最多注入摘要条数', value: getPath(draft, 'retrieve.max_summaries', 8), min: 1, max: 50, onChange: (v) => patchField('retrieve.max_summaries', v) }),
            h(NumField, { label: '最多下钻原文条数', value: getPath(draft, 'retrieve.max_raws', 2), min: 0, max: 10, onChange: (v) => patchField('retrieve.max_raws', v) }),
            h(NumField, { label: '最低入选权重', value: getPath(draft, 'retrieve.min_weight', 0.15), min: 0, max: 1, step: 0.05, onChange: (v) => patchField('retrieve.min_weight', v) }),
            h(NumField, { label: 'L1 最大候选数', value: getPath(draft, 'retrieve.max_candidates', 800), min: 50, max: 5000, step: 50, onChange: (v) => patchField('retrieve.max_candidates', v) }),
            h(NumField, { label: '“最近”时间窗口（天）', value: getPath(draft, 'retrieve.recent_days', 30), min: 1, max: 365, onChange: (v) => patchField('retrieve.recent_days', v) }),
            h(NumField, { label: '单条原文最大 Token', value: getPath(draft, 'retrieve.raw_max_tokens', 400), min: 50, max: 2000, step: 50, onChange: (v) => patchField('retrieve.raw_max_tokens', v) }),
            h(NumField, { label: '最小检索间隔（轮，0=每轮）', value: getPath(draft, 'retrieve.min_interval_turns', 0), min: 0, max: 20, onChange: (v) => patchField('retrieve.min_interval_turns', v) })),
          h(ToggleRow, { label: '原话层兜底（raw_turns）', hint: '事件未命中时自动检索原始对话兜底', checked: getPath(draft, 'retrieve.raw_turns', true), onChange: (v) => patchField('retrieve.raw_turns', v) }),
          h(ToggleRow, { label: '后缀模糊兜底（suffix_fallback）', hint: '支持用“医生”匹配“陈医生”等中文称谓', checked: getPath(draft, 'retrieve.suffix_fallback', true), onChange: (v) => patchField('retrieve.suffix_fallback', v) }),
          h(ToggleRow, { label: '无命中时带最近原话（raw_recent）', hint: '默认关，开启会额外占少量 Token', checked: getPath(draft, 'retrieve.raw_recent', false), onChange: (v) => patchField('retrieve.raw_recent', v) })),

        h('section', { className: 'hippo-card' },
          h('div', { className: 'hippo-card-head' },
            h('h3', null, 'L2 排序五维权重（Rank）'),
            h('span', { className: 'hippo-hint' }, '无需归一化，可在“召回模拟”页实时验证')),
          h('div', { className: 'hippo-grid' },
            h(NumField, { label: '关键词相关度权重', value: getPath(draft, 'rank.w_keyword', 0.55), min: 0, max: 1, step: 0.05, onChange: (v) => patchField('rank.w_keyword', v) }),
            h(NumField, { label: '记忆权重占比', value: getPath(draft, 'rank.w_weight', 0.25), min: 0, max: 1, step: 0.05, onChange: (v) => patchField('rank.w_weight', v) }),
            h(NumField, { label: '新近度占比', value: getPath(draft, 'rank.w_recency', 0.1), min: 0, max: 1, step: 0.05, onChange: (v) => patchField('rank.w_recency', v) }),
            h(NumField, { label: '钉住加分', value: getPath(draft, 'rank.w_pinned', 0.1), min: 0, max: 1, step: 0.05, onChange: (v) => patchField('rank.w_pinned', v) }),
            h(NumField, { label: '软近期信号权重', value: getPath(draft, 'rank.w_soft_since', 0.05), min: 0, max: 1, step: 0.05, onChange: (v) => patchField('rank.w_soft_since', v) }),
            h(NumField, { label: '单条摘要 Token 上限', value: getPath(draft, 'rank.summary_max_tokens', 80), min: 20, max: 400, step: 10, onChange: (v) => patchField('rank.summary_max_tokens', v) }),
            h(NumField, { label: '记忆摘要预算占比', value: getPath(draft, 'rank.memory_budget_ratio', 0.6), min: 0.1, max: 1, step: 0.05, onChange: (v) => patchField('rank.memory_budget_ratio', v) }))),

        h('section', { className: 'hippo-card' },
          h('div', { className: 'hippo-card-head' },
            h('h3', null, '存疑池、被动纠错、好奇与心跳运维'),
            h('span', { className: 'hippo-hint' }, '精细掌控 AI 追问礼貌度与后台节拍')),
          h('div', { className: 'hippo-grid' },
            h(NumField, { label: '单轮最多追问（doubts）', value: getPath(draft, 'doubts.max_per_turn', 1), min: 0, max: 3, onChange: (v) => patchField('doubts.max_per_turn', v) }),
            h(NumField, { label: '追问冷却轮数', value: getPath(draft, 'doubts.cooldown_turns', 8), min: 0, max: 50, onChange: (v) => patchField('doubts.cooldown_turns', v) }),
            h(NumField, { label: '单条存疑最多问几次', value: getPath(draft, 'doubts.max_ask_count', 2), min: 0, max: 10, onChange: (v) => patchField('doubts.max_ask_count', v) }),
            h(NumField, { label: '存疑过期天数', value: getPath(draft, 'doubts.expire_days', 7), min: 1, max: 90, onChange: (v) => patchField('doubts.expire_days', v) }),
            h(NumField, { label: '每日被动纠错上限', value: getPath(draft, 'reflect.max_passive_per_day', 3), min: 0, max: 30, onChange: (v) => patchField('reflect.max_passive_per_day', v) }),
            h(NumField, { label: '好奇每日提问额度', value: getPath(draft, 'curiosity.daily_quota', 3), min: 0, max: 20, onChange: (v) => patchField('curiosity.daily_quota', v) }),
            h(NumField, { label: '好奇免打扰开始（时）', value: quietHours?.[0] ?? 23, min: 0, max: 23, onChange: (v) => patchField('curiosity.quiet_hours', [v, quietHours?.[1] ?? 8]) }),
            h(NumField, { label: '好奇免打扰结束（时）', value: quietHours?.[1] ?? 8, min: 0, max: 23, onChange: (v) => patchField('curiosity.quiet_hours', [quietHours?.[0] ?? 23, v]) }),
            h(NumField, { label: '自动摘要最少新轮数', value: getPath(draft, 'digest.min_new_turns', 8), min: 2, max: 100, onChange: (v) => patchField('digest.min_new_turns', v) }),
            h(NumField, { label: '自动摘要刷新间隔（分）', value: getPath(draft, 'digest.refresh_minutes', 30), min: 5, max: 1440, onChange: (v) => patchField('digest.refresh_minutes', v) }),
            h(NumField, { label: '保留备份份数', value: getPath(draft, 'backup.keep', 7), min: 1, max: 60, onChange: (v) => patchField('backup.keep', v) }),
            h(NumField, { label: '心跳间隔（秒）', value: getPath(draft, 'heartbeat.interval_seconds', 60), min: 15, max: 600, onChange: (v) => patchField('heartbeat.interval_seconds', v) }),
            h(NumField, { label: '心跳每日升级上限', value: getPath(draft, 'heartbeat.max_llm_calls_per_day', 10), min: 0, max: 100, onChange: (v) => patchField('heartbeat.max_llm_calls_per_day', v) }),
            h(NumField, { label: '夜间巩固触发小时（0-23）', value: getPath(draft, 'heartbeat.consolidate_hour', 3), min: 0, max: 23, onChange: (v) => patchField('heartbeat.consolidate_hour', v) })),
          h(ToggleRow, {
            label: '主动反思纠正提示（实验性）',
            hint: '默认关（遵循无感原则，靠被动纠错静默更新）',
            checked: getPath(draft, 'reflect.correction_hint', false),
            onChange: (v) => patchField('reflect.correction_hint', v),
          }))
      ) : null,

      // TAB 5: Lab, Recall Playground, Remember, Doctor, Export
      tab === 'lab' ? h(React.Fragment, null,
        h('section', { className: 'hippo-card' },
          h('div', { className: 'hippo-card-head' },
            h('h3', null, '🔍 记忆召回模拟器 & 注入透视镜'),
            h('span', { className: 'hippo-hint' }, '实时查看检索打分拆解与最终拼入 Prompt 的文本')),
          h('div', { className: 'hippo-grid' },
            h(TextField, { label: '模拟提问', placeholder: '例如：我之前说过最喜欢喝什么？', value: recallQuery, onChange: setRecallQuery }),
            h(TextField, { label: '指定会话（留空默认最近会话）', placeholder: 'main', value: recallSession, onChange: setRecallSession })),
          h('div', { className: 'hippo-actions' },
            h('button', { type: 'button', className: 'hippo-btn primary', disabled: !recallQuery.trim() || busyAction === 'recall', onClick: runRecall },
              busyAction === 'recall' ? '检索中…' : '运行召回模拟')),
          recallRes ? h('div', { style: { display: 'flex', flexDirection: 'column', gap: '8px' } },
            h('div', { className: 'hippo-badges' },
              h('span', { className: 'hippo-badge ok' }, `耗时 ${recallRes.elapsedMs}ms`),
              h('span', { className: 'hippo-badge' }, `候选 ${recallRes.candidates} · 命中 ${recallRes.matched}`),
              h('span', { className: 'hippo-badge' }, `装配 ${recallRes.totalTokens} tokens`),
              recallRes.degraded ? h('span', { className: 'hippo-badge warn' }, `兜底：${recallRes.degraded}`) : null),
            recallRes.items?.length ? h('div', { className: 'hippo-check-list' },
              recallRes.items.map((it) => h('div', { key: it.id, className: 'hippo-check-item' },
                h('div', { style: { minWidth: 0 } },
                  h('strong', null, `#${it.id} [${it.tier}${it.pinned ? '·PIN' : ''}] `),
                  h('span', null, it.summary)),
                h('span', { className: 'hippo-badge' }, `score ${it.score} · kw ${it.kwHit}`))))
              : h('p', { className: 'hippo-hint' }, '未命中事件（可能通过长期事实/原话兜底注入）'),
            h('pre', { className: 'hippo-pre' }, recallRes.packedText || '（本轮无注入文本）')) : null),

        h('section', { className: 'hippo-card' },
          h('div', { className: 'hippo-card-head' },
            h('h3', null, '🌱 手动种下一条记忆'),
            h('span', { className: 'hippo-hint' }, '不等对话攒满轮次，立刻写进记忆星图')),
          h('textarea', {
            className: 'hippo-textarea',
            style: { minHeight: '72px' },
            placeholder: '写下想让 AI 牢记的偏好、约定或背景事实…',
            value: memText,
            onChange: (e) => setMemText(e.target.value),
          }),
          h('div', { className: 'hippo-grid' },
            h(TextField, { label: '精简摘要（可选）', placeholder: '留空自动取前 80 字', value: memSummary, onChange: setMemSummary }),
            h(TextField, { label: '关键词（空格分隔，可选）', placeholder: '例如：咖啡 拿铁 不加糖', value: memKeywords, onChange: setMemKeywords })),
          h(ToggleRow, { label: '钉住为珍藏记忆（永不衰减）', checked: memPinned, onChange: setMemPinned }),
          h('div', { className: 'hippo-actions' },
            h('button', { type: 'button', className: 'hippo-btn primary', disabled: !memText.trim() || busyAction === 'remember', onClick: plantMemory },
              busyAction === 'remember' ? '写入中…' : '✨ 写入记忆库'))),

        h('section', { className: 'hippo-card' },
          h('div', { className: 'hippo-card-head' },
            h('h3', null, '🩺 一键体检、空间瘦身与数据导出'),
            h('span', { className: 'hippo-hint' }, '你的记忆永远属于本地，随时带走')),
          h('div', { className: 'hippo-actions' },
            h('button', { type: 'button', className: 'hippo-btn', disabled: busyAction === 'doctor', onClick: runDoctor }, '🩺 运行体检'),
            h('button', { type: 'button', className: 'hippo-btn', disabled: busyAction === 'vacuum', onClick: runVacuum }, '🧹 数据库瘦身 (VACUUM)'),
            h('button', { type: 'button', className: 'hippo-btn', disabled: busyAction === 'export-markdown', onClick: () => runExport('markdown') }, '📥 导出 Markdown 回忆录'),
            h('button', { type: 'button', className: 'hippo-btn', disabled: busyAction === 'export-json', onClick: () => runExport('json') }, '📦 导出 JSON 档案'),
            h('button', { type: 'button', className: 'hippo-btn danger', disabled: busyAction === 'reset', onClick: resetConfig }, '↺ 恢复默认参数')),
          doctorRes ? h('div', { style: { display: 'flex', flexDirection: 'column', gap: '8px' } },
            h('div', { className: 'hippo-check-list' },
              (doctorRes.checks || []).map((c, i) => h('div', { key: i, className: 'hippo-check-item' },
                h('span', null, `${c.ok ? '✅' : '⚠️'} ${c.name}`),
                h('span', { className: 'hippo-hint' }, c.detail)))),
            doctorRes.logTail ? h('pre', { className: 'hippo-pre' }, doctorRes.logTail) : null) : null)
      ) : null,

      // Sticky Save Bar
      dirty ? h('div', { className: 'hippo-savebar' },
        h('span', null, '你有未保存的配置改动（保存后将自动校验并热重启内核生效）'),
        h('div', { className: 'hippo-actions' },
          h('button', {
            type: 'button',
            className: 'hippo-btn',
            style: { color: '#eef5f8', borderColor: 'rgba(255,255,255,0.25)' },
            onClick: () => { setDraft(cloneDeep(savedCfg)); setApiKeyInput(''); setClearApiKey(false) },
          }, '放弃修改'),
          h('button', { type: 'button', className: 'hippo-btn primary', disabled: saving, onClick: saveConfig },
            saving ? '保存中…' : '💾 保存并立即生效'))) : null,

      // Page Bottom: GitHub Star Section
      h('footer', { className: 'hippo-star-footer' },
        h('div', { className: 'hippo-star-footer-copy' },
          h('strong', null, '⭐ 喜欢叙界记忆？去 GitHub 给小海马点一颗星吧'),
          h('span', null, `纯本地运行、零向量库、MIT 开源。每一颗 Star 都是我们继续打磨的星光动力（插件 v${runtime.pluginVersion || '1.2.0'}）。`)),
        h('div', { className: 'hippo-actions' },
          h('a', { className: 'hippo-btn hippo-btn-star', href: REPO_URL, target: '_blank', rel: 'noopener noreferrer' }, '⭐ 去 GitHub 点星'),
          h('a', { className: 'hippo-btn', href: KERNEL_URL, target: '_blank', rel: 'noopener noreferrer' }, '上游内核 hippo-proxy'),
          h('a', { className: 'hippo-btn', href: `${REPO_URL}/issues`, target: '_blank', rel: 'noopener noreferrer' }, '反馈与建议'))),

      h(GentleStarModal, { open: starOpen, onDismiss: dismissStar }))
  }

  function apply(ctx) {
    installHeaderShim()
    ctx.slots.inject('main', () => ctx.slots.register({ name: 'main', key: id }, Panel))
    ctx.slots.inject('sidebar.panellist', () => ctx.slots.register({ name: 'sidebar.panellist', id, label: '记忆', order: 140 }, Icon))
    ctx.slots.inject('settings.section', () => ctx.slots.register({ name: 'settings.section', id, label: '海马体记忆', order: 65 }, SettingsPage))
    ctx.slots.inject('settings.section.icon', () => ctx.slots.register({ name: 'settings.section.icon', id }, Icon))
  }

  return { name: id, inject: ['slots'], apply }
} })
