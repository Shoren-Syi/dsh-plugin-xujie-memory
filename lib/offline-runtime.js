/** Optional Windows archive. Only the offline distribution includes it. */
import { spawn } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const HERE = dirname(fileURLToPath(import.meta.url))
const BUNDLE = join(HERE, '..', 'runtime', process.platform + '-' + process.arch)
const archive = join(BUNDLE, 'cp312.zip')
let digest = ''
try {
  const hash = readFileSync(archive + '.sha256', 'utf8').trim()
  if (/^[a-f0-9]{64}$/.test(hash) && existsSync(archive)) digest = hash
} catch { /* Standard package with on-demand dependencies. */ }

function location(pylibsDir) {
  return digest && pylibsDir ? join(dirname(pylibsDir), 'runtime', 'cp312-' + digest.slice(0, 16)) : ''
}

export function offlineRoot(pylibsDir) {
  const dir = location(pylibsDir)
  if (dir && existsSync(join(dir, '.ready')) && existsSync(join(dir, 'pylibs', 'hippo', 'dsh_kernel.py'))) return dir
  return ''
}

export async function prepareOffline(python, pylibsDir) {
  const target = location(pylibsDir)
  if (!target || offlineRoot(pylibsDir)) return
  // Use the host's CPython. No network, installers, or writes to system Python.
  await new Promise(resolve => {
    const child = spawn(python, ['-I', '-S', join(HERE, 'unpack_runtime.py'), archive, digest, target],
      { stdio: 'ignore', windowsHide: true, timeout: 90000 })
    child.once('error', resolve)
    child.once('close', resolve)
  })
}
