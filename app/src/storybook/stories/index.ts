import type {
  CoverageRow,
  LevelMeta,
  Ordered,
  Story,
  StoryLevel,
} from './types'

export type {
  CoverageRow,
  LevelMeta,
  Story,
  StoryContext,
  StoryLayout,
  StoryLevel,
  StoryLink,
  StoryPlatform,
  StoryVariant,
} from './types'

interface StoryFile {
  stories?: Ordered<Story>[]
  coverage?: Ordered<CoverageRow>[]
}

// Every story file in this folder registers itself by exporting its stories
// and coverage rows; a new file needs no edit here. `shared.tsx` only holds
// helpers. List position comes from each entry's explicit `order`, never
// from the file name or load order. A file that exports neither (a section
// component used by a story, such as `foundations-forms-*.tsx`) is matched by
// the glob too and contributes nothing: both exports are optional and read
// with `?? []`.
const STORY_FILES = import.meta.glob<StoryFile>(['./*.tsx', '!./shared.tsx'], {
  eager: true,
})

function collect<T extends { order: number }>(
  pick: (file: StoryFile) => T[],
  label: string,
): Omit<T, 'order'>[] {
  const all = Object.values(STORY_FILES).flatMap(pick)
  all.sort((a, b) => a.order - b.order)
  for (let i = 1; i < all.length; i += 1) {
    if (all[i].order === all[i - 1].order) {
      throw new Error(`Two ${label} entries share order ${all[i].order}`)
    }
  }
  return all.map(
    (item) =>
      Object.fromEntries(
        Object.entries(item).filter(([key]) => key !== 'order'),
      ) as Omit<T, 'order'>,
  )
}

export const LEVELS: LevelMeta[] = [
  {
    id: 'foundations',
    title: 'Foundations',
    kicker: '01',
    description:
      'The app’s own surfaces, type, controls and rules. Every specimen uses the production class names and live styles — no palette copies.',
  },
  {
    id: 'controls',
    title: 'Controls',
    kicker: '02',
    description:
      'Single-purpose production controls. Each one is mounted as the app mounts it, with local state replacing the network.',
  },
  {
    id: 'composites',
    title: 'Composites',
    kicker: '03',
    description:
      'The working parts of a session: the v09 glass composer dock, prompt surface, transcript blocks, agents, crew rail and minimap.',
  },
  {
    id: 'views',
    title: 'Views',
    kicker: '04',
    description:
      'The full app surfaces. The real components render against fixture stores and stubbed actions, never the session API.',
  },
]

export const STORIES = collect((file) => file.stories ?? [], 'story') as Story[]

export const STORIES_BY_ID = new Map(STORIES.map((story) => [story.id, story]))

export function storiesForLevel(level: StoryLevel): Story[] {
  return STORIES.filter((story) => story.level === level)
}

export function storyHref(story: Story): string {
  return `#/${story.level}/${story.id}`
}

export function findStory(level: string, id: string): Story | undefined {
  return STORIES.find((story) => story.level === level && story.id === id)
}

export function defaultVariant(story: Story): string {
  return story.variants?.[0]?.id ?? 'default'
}

export function variantLabel(story: Story, variantId: string): string {
  return story.variants?.find((variant) => variant.id === variantId)?.label ?? variantId
}


export const COVERAGE = collect((file) => file.coverage ?? [], 'coverage') as CoverageRow[]
