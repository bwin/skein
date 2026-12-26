// Loaded by tests/ui-picker-keys.test.mjs inside the page: usePeekablePane on a
// real useStoredFlag, over a store that records every write.
import { createElement, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { useStoredFlag } from '../src/layout.ts'
import { createMemoryBackend, setStorageBackend } from '../src/storage.ts'
import { usePeekablePane } from '../src/ui/usePeekablePane.ts'

export function mountPane() {
  const backend = createMemoryBackend()
  const writes = []
  setStorageBackend({
    ...backend,
    setItem(key, value) {
      writes.push([key, value])
      backend.setItem(key, value)
    },
  })

  const demo = { writes }
  function Demo({ startClosed }) {
    const [peek, setPeek] = useState(false)
    const pane = usePeekablePane(useStoredFlag('demoPane', false), { peek, startClosed })
    demo.peek = setPeek
    demo.toggle = pane.toggle
    return pane.open ? 'open' : pane.peeking ? 'peeking' : 'closed'
  }

  const host = document.body.appendChild(document.createElement('div'))
  const root = createRoot(host)
  let key = 0
  demo.read = () => host.textContent
  demo.remount = (props) => root.render(createElement(Demo, { ...props, key: (key += 1) }))
  demo.remount({})
  return demo
}
