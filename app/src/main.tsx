import { StrictMode, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import favicon16 from './assets/favicon-16.png'
import favicon32 from './assets/favicon-32.png'
import './styles/index.css'

// Stylesheets of the shared UI primitives load through one glob, before the index.
import.meta.glob('./components/ui/**/*.css', { eager: true })

function installFavicons() {
  for (const node of document.querySelectorAll('link[rel="icon"]')) node.remove()
  for (const [href, sizes] of [
    [favicon16, '16x16'],
    [favicon32, '32x32'],
  ] as const) {
    const link = document.createElement('link')
    link.rel = 'icon'
    link.type = 'image/png'
    link.setAttribute('sizes', sizes)
    link.href = href
    document.head.appendChild(link)
  }
}

installFavicons()

const root = document.getElementById('root')
if (!root) throw new Error('Missing #root')

const searchParams = new URLSearchParams(window.location.search)
const mockMode = searchParams.get('mock') === '1'
const storybookMode = searchParams.get('storybook') === '1'
const embedMode = storybookMode && searchParams.has('embed')

/**
 * A fixture page gets its network guard, memory storage and clock before any
 * store is imported: the session store reads storage while it is evaluated, and
 * its actions start Claude sessions. So nothing above may import the app, a
 * store or a gallery; every one of them is imported below.
 */
async function loadPage(): Promise<ReactNode> {
  if (!storybookMode && !mockMode) {
    const { default: App } = await import('./App')
    return <App />
  }

  const { installFixturePage } = await import('./fixture-kit/fixture-page')
  installFixturePage()
  const { installStoreStubs } = await import('./fixture-kit/store/install')
  installStoreStubs()

  if (mockMode) {
    void import('./mock/mock.css')
  }

  if (storybookMode) {
    const { Storybook, StoryEmbed } = await import('./storybook/Storybook')
    return embedMode ? <StoryEmbed /> : <Storybook />
  }

  const { MockGallery } = await import('./mock/MockGallery')
  return <MockGallery />
}

const reactRoot = createRoot(root)
void loadPage().then((page) => {
  reactRoot.render(<StrictMode>{page}</StrictMode>)
})
