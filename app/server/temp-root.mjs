// Test helper: a temporary folder for one test file.
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'

/**
 * Make a folder that goes when the test process ends. A program a test has just
 * ended may hold it a little longer; then it stays, and the system clears it.
 * @param {string} prefix
 */
export function tempRoot(prefix) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), prefix))
  process.on('exit', () => {
    try {
      fs.rmSync(root, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 })
    } catch {
      // Not a fault of the code under test.
    }
  })
  return root
}
