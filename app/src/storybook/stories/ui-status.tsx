import { StatusDot, StatusPill } from '../../components/ui/StatusDot'
import { SESSION_WORDS, TASK_WORDS, type StatusWord } from '../../status'
import type { CoverageRow, Ordered, Story } from './types'

function WordRow({ title, words }: { title: string; words: readonly StatusWord[] }) {
  return (
    <>
      <span className="sb-type-label">{title}</span>
      <div className="sb-status-grid">
        {words.map((word) => (
          <div className="sb-status-cell" key={word} data-word={word}>
            <span className="sb-dot-pair">
              <StatusDot word={word} />
              <StatusDot word={word} size="small" />
              <StatusPill word={word} />
            </span>
            <span className="sb-cell-label">{word}</span>
          </div>
        ))}
      </div>
    </>
  )
}

function StatusVocabularyStory() {
  return (
    <div className="sb-status-story">
      <WordRow title="session words" words={SESSION_WORDS} />
      <WordRow title="task words" words={TASK_WORDS} />
    </div>
  )
}

export const stories: Ordered<Story>[] = [
  {
    id: 'status-vocabulary',
    order: 1000,
    level: 'controls',
    title: 'Status dot and pill',
    blurb:
      'Every status word as a 7px dot, a 5px small dot and a pill. One component, driven by the word.',
    source: 'app/src/components/ui/StatusDot.tsx',
    layout: 'pad',
    previewHeight: 240,
    canvasHeight: 380,
    notes: [
      'Hollow ring: not started, on disk, starting, queued. Solid: settled or moving. Diamond: error and failed.',
      'Blue states pulse; active and launched carry a static 2px halo; stopped is drawn at 0.75 opacity.',
      'Nothing in the app uses this component yet.',
    ],
    behavior: [
      'One pulse: 1.4s, opacity 1 to 0.55, halo 0 to 3px.',
      'Under reduced motion there is no animation; pulsing dots keep a static 2px halo.',
    ],
    accessibility: [
      'The dot is aria-hidden: the word is always printed or labelled beside it.',
      'Shape separates states as well as hue.',
    ],
    usedIn: [],
    render: () => <StatusVocabularyStory />,
  },
]

export const coverage: Ordered<CoverageRow>[] = [
  {
    file: 'ui/StatusDot.tsx',
    order: 1000,
    status: 'story',
    story: 'status-vocabulary',
    note: 'Every session and task word as a dot, a small dot and a pill.',
  },
]
