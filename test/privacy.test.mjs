import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { redact, redactParams, redactExport } from '../lib/privacy.js'
import { rewritePending, loadPending, appendPending } from '../lib/pending-store.js'

test('mask common secrets, identity and local home without rewriting ordinary text', () => {
  const sample = 'DUMMY' + 'x'.repeat(15)
  for (const input of [
    'sk-' + sample, 'Bearer ' + sample, 'api_key="' + sample + ' value"',
    'DEEPSEEK_API_KEY=' + sample, '密码是' + sample, 'token=' + sample + '&more=yes',
    'QQ号：' + sample, sample + '@example.org', 'C:\\Users\\' + sample + '\\Documents',
    '/home/' + sample + '/.cache', '-----BEGIN PRIVATE KEY-----\n' + sample + '\n-----END PRIVATE KEY-----',
    'https://test:' + sample + '@example.org'
  ]) assert.equal(redact(input).includes(sample), false)
  assert.equal(redact('我喜欢绿色，生日是6月18日。'), '我喜欢绿色，生日是6月18日。')
  for (const n of ['13' + '0'.repeat(9), '2'.repeat(17) + 'X']) {
    assert.equal(redact(n), '[已遮盖]')
  }
})

test('settings and ids are unchanged while exports stay parseable', () => {
  const marker = 'npm_' + 'b'.repeat(25)
  const params = { text: marker, session: marker, query: marker }
  const masked = redactParams('remember', params)
  assert.equal(masked.text, '[已遮盖]')
  assert.equal(masked.session, marker)
  assert.equal(redactParams('config_save', params), params)
  const result = redactExport({ ok: true, mime: 'application/json', content: JSON.stringify({ events: [params] }) })
  assert.equal(JSON.parse(result.content).events[0].text, '[已遮盖]')
  assert.equal(result.content.includes(marker), false)
  assert.equal(redactExport({ ok: true, content: marker }).content, '[已遮盖]')
  assert.equal(redactExport({ ok: true, mime: 'application/json', content: '{' }).ok, false)
})

test('pending files never receive unmasked note text', t => {
  const folder = mkdtempSync(join(tmpdir(), 'xujie-'))
  t.after(() => rmSync(folder, { recursive: true, force: true }))
  const path = join(folder, 'pending')
  const turn = { role: 'user', text: 'sk-' + 'd'.repeat(20), session: 'abc' }
  appendPending(path, turn)
  assert.equal(readFileSync(path, 'utf8').includes(turn.text), false)
  rewritePending(path, [turn])
  assert.equal(loadPending(path)[0].text, '[已遮盖]')
})
