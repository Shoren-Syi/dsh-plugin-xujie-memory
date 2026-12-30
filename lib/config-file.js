import { existsSync, readFileSync } from 'node:fs'
import { parse, stringify } from 'yaml'

export const isMapping = v => v !== null && typeof v === 'object' && !Array.isArray(v)

// Support the same upstream alias as hippo.config.load_config. Keep a single
// canonical key, so a reset/clear cannot revive credentials from another field.
export function readConfig(path) {
  if (!existsSync(path)) return {}
  let data
  try {
    data = parse(readFileSync(path, 'utf8'), { maxAliasCount: 50 }) ?? {}
    if (!isMapping(data)) throw new TypeError()
    for (const section of ['upstream', 'deepseek']) {
      if (section in data && !isMapping(data[section])) throw new TypeError()
    }
    if (data.upstream) {
      data.deepseek = { ...data.upstream, ...data.deepseek }
      delete data.upstream
    }
    if (data.deepseek?.api_key != null && typeof data.deepseek.api_key !== 'string') throw new TypeError()
    return data
  } catch {
    throw new Error('无法读取 config.yaml，请检查文件权限和 YAML 格式。已保留原文件。')
  }
}

export function serializeConfig(config) {
  return '# 叙界记忆 · 海马体内核配置\n' + stringify(config, { lineWidth: 0 })
}
