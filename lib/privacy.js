// Best effort masking at the adapter boundary. Never run it on settings,
// identifiers used for routing, or the user's original DSH conversation.
const MASK = '[已遮盖]'
const noteActions = new Set(['remember', 'persona_save', 'add_plan', 'resolve_doubt',
  'update_event', 'feedback_set', 'feedback_find', 'recall_test'])
const noteFields = ['query', 'answer', 'text', 'summary', 'keywords', 'content', 'search']

export function redact(value) {
  if (typeof value !== 'string' || !value) return value
  return value
    .replace(/-----BEGIN ([A-Z0-9 ]*PRIVATE KEY)-----[\s\S]*?(?:-----END \1-----|$)/g, MASK)
    .replace(/(https?:\/\/)[^/\s@:]+:[^/\s@]+@/gi, '$1' + MASK + '@')
    .replace(/\b(Bearer|Basic)[ \t]+[A-Za-z0-9~+_.=/:-]{5,}/gi, '$1 ' + MASK)
    .replace(/((?:\b(?:[a-z0-9]+[_-])*(?:api[ _-]?key|(?:access|refresh|auth)[_-]?token|token|password|passwd|secret|passphrase|cookie|authorization)\b|密码|密钥|验证码|口令|助记词|私钥)["']?[ \t]*(?:[:=：]|是|为)[ \t]*)(?:"[^"\n]*"|'[^'\n]*'|[^\s,，;；。&}\]]+)/gi, (m, prefix) => prefix + MASK)
    .replace(/(?:sk-[a-z0-9_-]{8,}|gh[pousr]_[a-z0-9]{12,}|github_pat_[a-z0-9_]{16,}|npm_[a-z0-9]{12,}|eyJ[\w-]{6,}\.[\w-]{6,}\.[\w-]{6,})/gi, MASK)
    .replace(/[a-z0-9._%+-]{1,100}@[a-z0-9.-]+\.[a-z]{2,24}\b/gi, MASK)
    .replace(/(?:[a-z]:[\\/]+Users[\\/]+|\/(?:home|Users)\/)[^\\/\s"'<>]+/gi, '~')
    .replace(/(?<!\d)(?:\d{17}[\dxX]|\d{15,19}|(?:\+?86[ -]?)?1[3-9]\d[ -]?\d{4}[ -]?\d{4})(?!\d)/g, MASK)
    .replace(/((?:QQ|微信|WeChat|手机号|银行卡号?|身份证号?)[ \t]*(?:号码?|[Ii][Dd])?[ \t]*(?:[:：=]|是|为)?[ \t]*)[a-z0-9_-]{5,}/gi, '$1' + MASK)
}

export function redactParams(action, params) {
  if (!noteActions.has(action) || !params || typeof params !== 'object') return params
  const copy = { ...params }
  for (const field of noteFields) {
    if (typeof copy[field] === 'string') copy[field] = redact(copy[field])
  }
  return copy
}

export function redactExport(result) {
  if (!result?.ok || typeof result.content !== 'string') return result
  if (!result.mime?.startsWith('application/json')) return { ...result, content: redact(result.content) }
  try {
    const data = JSON.parse(result.content, (_, value) => redact(value))
    return { ...result, content: JSON.stringify(data, null, 2) }
  } catch {
    return { ok: false, error: '导出内容无法安全解析' }
  }
}
