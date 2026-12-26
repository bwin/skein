// Compaction: the request, the durable boundary, a failure, automatic
// compaction, a boundary without metadata and a reload.
import type { QueuedMessage } from '../../sessions'
import type { ReplayEvent } from '../../types'
import { FIXTURE_NOW } from '../clock'
import { eventBuilders, text, type MessageOptions } from '../events'
import {
  COMPACTION_AUTO,
  COMPACTION_MANUAL,
  COMPACTION_RELOAD_REPLY,
  COMPACTION_RELOAD_REQUEST,
  COMPACTION_REPLY,
  COMPACTION_REQUEST,
} from '../shared'
import { MODEL, sessionMeta } from '../workspace'
import type { MockScenario } from './types'

const { user, assistant, result, compactBoundary } =
  eventBuilders('mock-compaction')

function request(input: number, cached: number, output: number): MessageOptions {
  return {
    usage: {
      input_tokens: input,
      cache_read_input_tokens: cached,
      cache_creation_input_tokens: 0,
      output_tokens: output,
    },
    model: MODEL,
  }
}

const BASE_EVENTS: ReplayEvent[] = [
  user(COMPACTION_REQUEST),
  assistant(
    [
      text(
        [
          'I’ll map the entry point, then follow each re-export before touching the release script.',
          '',
          '- the CLI table is the first authority',
          '- the preview exporter is only reachable behind one flag',
          '- the legacy module stays in the graph through a re-export',
        ].join('\n'),
      ),
    ],
    request(174_000, 8_000, 1_200),
  ),
  user(
    'Continue with the release checks after the context reset. Keep the queue visible.',
  ),
  assistant(
    [
      text(
        'I’ll keep the transcript intact and continue from the compacted summary when the boundary arrives.',
      ),
    ],
    request(182_400, 12_000, 900),
  ),
  result({
    costUsd: 0.412,
    turns: 2,
    durationMs: 23_000,
    usage: request(182_400, 12_000, 2_100).usage,
    modelUsage: { [MODEL]: { contextWindow: 1_000_000, maxOutputTokens: 32_000 } },
  }),
]

const DONE_EVENTS: ReplayEvent[] = [
  ...BASE_EVENTS,
  user('/compact'),
  compactBoundary(COMPACTION_MANUAL),
  assistant([text(COMPACTION_REPLY)], request(24_100, 0, 620)),
  result({ costUsd: 0.038, turns: 1, durationMs: 4_200 }),
]

const AUTO_EVENTS: ReplayEvent[] = [
  ...BASE_EVENTS,
  compactBoundary(COMPACTION_AUTO),
  assistant(
    [
      text(
        'Automatic compaction finished. No manual request or pre-boundary strip was shown; the durable seam is the record.',
      ),
    ],
    request(26_800, 0, 540),
  ),
  result({ costUsd: 0.041, turns: 1, durationMs: 4_800 }),
]

const MISSING_EVENTS: ReplayEvent[] = [
  ...BASE_EVENTS,
  compactBoundary(),
  assistant(
    [
      text(
        'The boundary carried no metadata. The seam keeps em dashes and does not borrow the context meter.',
      ),
    ],
    request(31_200, 0, 480),
  ),
  result({ costUsd: 0.033, turns: 1, durationMs: 3_600 }),
]

const RELOAD_EVENTS: ReplayEvent[] = [
  ...DONE_EVENTS,
  user(COMPACTION_RELOAD_REQUEST),
  assistant([text(COMPACTION_RELOAD_REPLY)], request(26_000, 0, 700)),
  result({ costUsd: 0.026, turns: 1, durationMs: 3_100 }),
]

const QUEUE_TEXTS = [
  'Check the release script after the context reset.',
  'Run the docs build and report the warning line.',
  'List the exporter branches that are still reachable.',
  'Compare the queue rows at 1440, 800 and 480.',
  'Verify the seam numbers against the session file.',
  'Check the map fold tooltip and post-token count.',
  'Run the transcript clamp check again.',
  'Confirm the composer strip clears after the boundary.',
]

export function mockCompactionQueue(count: number): QueuedMessage[] {
  return QUEUE_TEXTS.slice(0, Math.max(0, Math.min(8, count))).map(
    (prompt, index) => ({
      id: `mock-compaction-queue-${index + 1}`,
      text: prompt,
      createdAt: FIXTURE_NOW - (count - index) * 1_000,
      state: 'queued',
    }),
  )
}

export const compactionScenario: MockScenario = {
  id: 'compaction',
  group: 'session shell',
  kind: 'compaction',
  title: 'Compaction',
  blurb:
    'The real compaction seam, composer strip and minimap fold line over fixture events. A done boundary carries real compactMetadata; a manual request adds an optimistic trailing seam and strip, while automatic compaction shows only the durable seam. Hover or focus the 1px fold line for its shared tooltip.',
  meta: sessionMeta({
    id: 'mock-compaction-8c41e6d2',
    title: 'Compact the exporter audit',
    costUsd: 0.412,
    status: 'working',
    minutesAgo: 1,
  }),
  showCrew: false,
  views: [
    {
      id: 'requested',
      label: 'requested',
      hint: 'optimistic trailing seam + strip · queue 0/1/N · no boundary yet',
      events: BASE_EVENTS,
      status: 'working',
      requesting: true,
      compaction: {
        phase: 'requested',
        queued: false,
        at: FIXTURE_NOW,
        metadata: null,
      },
      compactionQueue: 1,
    },
    {
      id: 'working',
      label: 'working',
      hint: 'amber seam + strip · indeterminate, no percentage · queued prompts wait',
      events: BASE_EVENTS,
      status: 'working',
      requesting: true,
      compaction: {
        phase: 'working',
        queued: false,
        at: FIXTURE_NOW,
        metadata: null,
      },
      compactionQueue: 1,
    },
    {
      id: 'done',
      label: 'done',
      hint: 'durable seam with real pre/post · done strip · fold line + tooltip',
      events: DONE_EVENTS,
      status: 'active',
      requesting: false,
      compaction: {
        phase: 'done',
        queued: false,
        at: FIXTURE_NOW,
        metadata: COMPACTION_MANUAL,
      },
      compactionQueue: 0,
    },
    {
      id: 'failed',
      label: 'failed',
      hint: 'no boundary · context unchanged · failed seam + strip',
      events: BASE_EVENTS,
      status: 'active',
      requesting: false,
      compaction: {
        phase: 'failed',
        queued: false,
        at: FIXTURE_NOW,
        metadata: null,
      },
      compactionQueue: 0,
    },
    {
      id: 'auto',
      label: 'auto · seam only',
      hint: 'automatic done-only · no pre-boundary request strip',
      events: AUTO_EVENTS,
      status: 'active',
      requesting: false,
      compaction: null,
      compactionQueue: 0,
    },
    {
      id: 'missing',
      label: 'missing metadata',
      hint: 'boundary only · em dashes · no borrowed context numbers',
      events: MISSING_EVENTS,
      status: 'active',
      requesting: false,
      compaction: null,
      compactionQueue: 0,
    },
    {
      id: 'reload',
      label: 'reload',
      hint: 'boundary after /compact · strip cleared · seam + fold line persist',
      events: RELOAD_EVENTS,
      status: 'active',
      requesting: false,
      compaction: null,
      compactionQueue: 0,
    },
  ],
  notes: [
    'real CompactionSeam',
    'real CompactionStrip',
    'system/compact_boundary',
    'compactMetadata numbers',
    'no fake percentage',
    'map fold line · tooltip',
    'queue 0/1/8',
    'auto = seam only',
    'missing = em dashes',
    'reload = seam persists',
  ],
}
