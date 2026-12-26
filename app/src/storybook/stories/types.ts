import { type ReactNode } from 'react'

export type StoryLevel = 'foundations' | 'controls' | 'composites' | 'views'

export interface StoryVariant {
  id: string
  label: string
  hint?: string
}

export interface StoryLink {
  label: string
  href?: string
}

export type StoryPlatform = 'web' | 'app'

export interface StoryContext {
  variant: string
  preview: boolean
  /** The app surface. Previews and iframes default to `web`. */
  platform: StoryPlatform
}

export type StoryLayout = 'pad' | 'app' | 'rail' | 'overlay' | 'transcript'

export interface Story {
  id: string
  level: StoryLevel
  title: string
  blurb: string
  source: string
  variants?: StoryVariant[]
  /** Shows the web/app surface toggle; only for Electron-only affordances. */
  platformAware?: boolean
  layout: StoryLayout
  previewHeight: number
  canvasHeight: number
  notes: string[]
  behavior: string[]
  accessibility: string[]
  usedIn: StoryLink[]
  render: (context: StoryContext) => ReactNode
}

export interface LevelMeta {
  id: StoryLevel
  title: string
  kicker: string
  description: string
}

export interface CoverageRow {
  file: string
  status: 'story' | 'parent' | 'excluded'
  story?: string
  note: string
}

/** A story or coverage row with its explicit position in the list. */
export type Ordered<T> = T & { order: number }
