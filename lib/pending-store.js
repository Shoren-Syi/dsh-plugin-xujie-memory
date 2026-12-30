/** 待补写回合的落盘存储。
 *
 * 为什么需要：队列在内存里，DSH 重启就没了。重启时如果刚好有一批
 * `/event` 失败正在重试，那些回合会永久丢失（用户看到"少了几轮"）。
 *
 * 格式：每行一个 JSON `{session, role, text, at}`。追加写；成功补写后
 * 整份重写（原子：写临时文件再 rename）。条数上限由队列控制（100），
 * 文件不会无限涨。
 */
import { redact } from './privacy.js'
import { randomUUID } from 'node:crypto'
import { appendFileSync, readdirSync, unlinkSync, existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'node:fs'
import { basename, dirname, join } from 'node:path'

export function loadPending(path) {
  if (!existsSync(path)) return []
  let raw = ''
  try {
    raw = readFileSync(path, 'utf8')
  } catch {
    return []
  }
  const out = []
  for (const line of raw.split('\n')) {
    const text = line.trim()
    if (!text) continue
    try {
      const item = JSON.parse(text)
      if (item && typeof item.session === 'string' && typeof item.text === 'string'
        && (item.role === 'user' || item.role === 'assistant')) {
        out.push({ session: item.session, role: item.role, text: redact(item.text), at: item.at ?? 0,
          ...(typeof item.delivery === 'string' ? { delivery: item.delivery } : {}) })
      }
    } catch {
      // 坏行跳过：宁可少补一条，也不要因为一行坏了整个队列起不来
    }
  }
  return out.slice(-100)
}

export function appendPending(path, item) {
  try {
    mkdirSync(dirname(path), { recursive: true })
    appendFileSync(path, `${JSON.stringify({ ...item, text: redact(item.text) })}\n`, { mode: 0o600 })
    return true
  } catch {
    return false
  }
}

export function rewritePending(path, items) {
  const tmp = `${path}.${randomUUID()}.tmp`
  try {
    mkdirSync(dirname(path), { recursive: true })
    const body = items.map(item => JSON.stringify({ ...item, text: redact(item.text) })).join('\n')
    writeFileSync(tmp, body ? `${body}\n` : '', { mode: 0o600 })
    renameSync(tmp, path)
    return true
  } catch {
    try { unlinkSync(tmp) } catch { /* No temporary file. */ }
    return false
  }
}

// Separate active processes, even when two DSH profiles share the same DB.
// Rename claims an orphan atomically before replay. Old versions used one file.
export function openPendingStore(dbPath, warn) {
  const dir = dirname(dbPath)
  const prefix = basename(dbPath) + '.pending-'
  const unique = pid => join(dir, prefix + pid + '-' + randomUUID() + '.jsonl')
  const path = unique(process.pid)
  const initial = []
  const claimed = []
  let files = []
  try { files = readdirSync(dir) } catch { /* New database. */ }
  for (const name of files) {
    if (name !== 'pending-turns.jsonl') {
      if (!name.startsWith(prefix)) continue
      const match = /^(\d+)-[a-f0-9-]+\.jsonl$/.exec(name.slice(prefix.length))
      if (!match) continue
      const pid = Number(match[1])
      if (pid) {
        try { process.kill(pid, 0); continue } catch (err) { if (err.code !== 'ESRCH') continue }
      }
    }
    const target = unique(process.pid)
    try { renameSync(join(dir, name), target) } catch { continue }
    claimed.push(target)
    initial.push(...loadPending(target))
  }
  initial.sort((a, b) => a.at - b.at)
  if (claimed.length && rewritePending(path, initial)) {
    for (const file of claimed) {
      try { unlinkSync(file) } catch { warn('旧补写文件清理失败') }
    }
  }
  return {
    initial,
    save(items) {
      if (!rewritePending(path, items)) warn('补写队列落盘失败，请检查目录权限和磁盘空间')
    },
    close() {
      try {
        if (loadPending(path).length) renameSync(path, unique(0))
        else if (existsSync(path)) unlinkSync(path)
      } catch { warn('补写队列关闭失败') }
    },
  }
}
