// Runs in the page, served by Vite: mounts the production composer alone, with
// props the test can change while it stays mounted. Between two buttons, so a
// test can tab into the composer and out of it again.
import { createElement as h, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { Composer } from '/src/components/Composer.tsx'
import { Modal } from '/src/components/ui/Modal.tsx'
import { useLocalSettings } from '/src/fixture-kit/local-settings.ts'

const CONTEXT = { used: 124_000, window: 200_000, percent: 62, model: 'claude-haiku-4-5' }

let root = null

/**
 * `window.composerHost`: `set(props)`, `accept(ok)` answers the open send, `sends` is
 * what was handed over, `unmount()` takes it off the page. `set` with `{ context: undefined }` removes the ring.
 */
export function mountComposer(initial = {}) {
  const host = document.createElement('div')
  host.style.cssText = 'display:flex;flex-direction:column;gap:20px;padding:120px 8px'
  host.id = 'composer-host'
  root?.unmount()
  document.getElementById('root')?.remove()
  document.body.append(host)
  const api = { sends: [], set: null, accept: null, unmount: () => root.unmount() }
  window.composerHost = api

  function Host() {
    const [props, setProps] = useState(initial)
    const settings = useLocalSettings({
      status: props.status ?? 'active',
      value: { effort: 'high' },
    })
    api.set = (patch) => setProps((current) => ({ ...current, ...patch }))
    return [
      h('button', { key: 'a', id: 'before' }, 'before'),
      h(Composer, {
        key: 'b',
        sessionId: 'host',
        status: 'active',
        stopping: false,
        requesting: false,
        queueCount: 0,
        error: null,
        context: CONTEXT,
        appliedEffort: 'high',
        settings,
        onSend: (text, files) => {
          api.sends.push({ text, files })
          return new Promise((resolve) => {
            api.accept = resolve
          })
        },
        ...props,
      }),
      h('button', { key: 'c', id: 'after' }, 'after'),
    ]
  }
  root = createRoot(host)
  root.render(h(Host))
}

/**
 * The production Settings-layer `Modal` over the page, for a test that needs a
 * real one. `window.modalHost.dismissed` counts Escape and scrim dismissals; the
 * modal closes only when the test calls `window.modalHost.close()`.
 */
export function mountModal() {
  const node = document.createElement('div')
  document.body.append(node)
  const modalRoot = createRoot(node)
  const api = { dismissed: 0, close: () => modalRoot.unmount() }
  window.modalHost = api
  modalRoot.render(
    h(
      Modal,
      { layer: 'settings', label: 'probe modal', onDismiss: () => (api.dismissed += 1) },
      h('button', { id: 'in-modal' }, 'inside'),
    ),
  )
}
