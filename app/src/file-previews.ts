// The object URLs of image previews, one per file however many places show it.
// Every place holds the preview while it is mounted; the URL is revoked when the
// last one has let go. The bytes come from the upload of this page, or from the
// server once a place that shows the file is on screen.
import { useLayoutEffect } from 'react'
import type { RefObject } from 'react'
import { create } from 'zustand'
import { useKnownFiles } from './known-files'

const usePreviews = create<{ urls: Record<string, string> }>(() => ({ urls: {} }))

const holders = new Map<string, number>()
const loading = new Set<string>()
/** On screen, but the server did not answer: asked for again on reconnect. */
const unanswered = new Set<string>()

/**
 * Revoke the URL unless somebody holds it. Not at once: a file that moves from
 * the tray into the queue or the transcript is let go and taken in one commit.
 */
function dropUnheld(id: string): void {
  setTimeout(() => {
    if (holders.has(id)) return
    unanswered.delete(id)
    const { [id]: url, ...urls } = usePreviews.getState().urls
    if (!url) return
    URL.revokeObjectURL(url)
    usePreviews.setState({ urls })
  }, 0)
}

function hold(id: string): () => void {
  holders.set(id, (holders.get(id) ?? 0) + 1)
  return () => {
    const left = (holders.get(id) ?? 1) - 1
    if (left > 0) holders.set(id, left)
    else holders.delete(id)
    dropUnheld(id)
  }
}

/** The URL made for an upload goes on as the preview of the uploaded file. */
export function adoptPreview(id: string, url: string): void {
  const { urls } = usePreviews.getState()
  if (urls[id]) URL.revokeObjectURL(url)
  else usePreviews.setState({ urls: { ...urls, [id]: url } })
  dropUnheld(id)
}

async function load(id: string): Promise<void> {
  if (loading.has(id) || usePreviews.getState().urls[id]) return
  loading.add(id)
  const bytes = await useKnownFiles.getState().loadImage(id)
  loading.delete(id)
  if (!bytes) unanswered.add(id)
  else {
    unanswered.delete(id)
    adoptPreview(id, URL.createObjectURL(bytes))
  }
}

/** The connection is back: load what is on screen and got no answer. */
export function retryPreviews(): void {
  for (const id of unanswered) if (holders.has(id)) void load(id)
}

/**
 * The preview of an uploaded image; `id` is undefined for anything else. Nothing
 * is loaded before the element that shows it is on screen.
 */
export function usePreview(
  id: string | undefined,
  shownBy: RefObject<Element | null>,
): string | undefined {
  const url = usePreviews((state) => (id ? state.urls[id] : undefined))

  useLayoutEffect(() => (id ? hold(id) : undefined), [id])

  useLayoutEffect(() => {
    if (!id || url || !shownBy.current) return
    const observer = new IntersectionObserver((entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return
      observer.disconnect()
      void load(id)
    })
    observer.observe(shownBy.current)
    return () => observer.disconnect()
  }, [id, url, shownBy])

  return url
}
