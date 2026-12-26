// Keeps a test's in-process server away from the user's uploaded files: while
// it is held, SKEIN_ATTACHMENTS_DIR names a folder of this test process.
import { randomUUID } from 'node:crypto'
import { rmSync } from 'node:fs'
import os from 'node:os'
import path from 'node:path'

const NAME = 'SKEIN_ATTACHMENTS_DIR'
let holders = 0
let folder = ''
/** @type {string | undefined} */
let before

/**
 * Call it before the server is created, and the returned function after the
 * server is closed. Holders that overlap share one folder; the last one to
 * let go removes it and restores the variable.
 * @returns {() => void}
 */
export function holdAttachmentsDir() {
  if (holders === 0) {
    before = process.env[NAME]
    // Not created here: the store makes it with the first upload.
    folder = path.join(os.tmpdir(), `skein-test-attachments-${randomUUID()}`)
    process.env[NAME] = folder
  }
  holders += 1
  let held = true
  return () => {
    if (!held) return
    held = false
    holders -= 1
    if (holders > 0) return
    if (before === undefined) delete process.env[NAME]
    else process.env[NAME] = before
    rmSync(folder, { recursive: true, force: true, maxRetries: 3 })
  }
}
