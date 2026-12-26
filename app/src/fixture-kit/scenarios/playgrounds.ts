// Component playgrounds: no session, only what the gallery says about them.
import type { MockScenario } from './types'

export const queuePlaygroundScenario: MockScenario = {
  id: 'queue-playground',
  group: 'components',
  kind: 'queue-playground',
  title: 'Queue playground',
  blurb:
    'The real Composer and QueuePanel over a local QueuedMessage[]. Set 0, 3 or 8 prompts; the order is queued → failed → paused. Choose a 2/5/8 visible-row cap, add one at a time up to the cap, pause/resume, queue paused from the send menu, then cancel, retry, reorder, steer or edit paused text in place. Send shows the next row being sent (the head reads “sending 1 now” when it is the last runnable row); accept takes it out of the queue. The bar counts the rows in the list; its buttons leave the composer card open or folded as it was. Every change stays in this page. Group hover reveals the whole group’s actions.',
  views: [
    {
      id: 'local',
      label: 'local queue',
      hint: 'queued → failed → paused · 2/5/8 rows · send/accept · group actions',
    },
  ],
  notes: [
    'real Composer + QueuePanel',
    'local array only',
    'queued → failed → paused',
    '0 / 3 / 8 + add',
    'cap 8',
    '2 / 5 / 8 visible rows',
    'pause/resume · queue paused',
    'cancel · retry · reorder',
    'steer · edit local',
    'send · accept · sending row',
    'group-scoped actions',
    'no storage · no requests',
  ],
}

export const thinkingPlaygroundScenario: MockScenario = {
  id: 'thinking-playground',
  group: 'components',
  kind: 'thinking-playground',
  title: 'Thinking playground',
  blurb:
    'The real Transcript, ToolGroup and ThinkingBlock over local fixtures: standalone collapsed, expanded long/short bodies at full content height, grouped and mixed tool groups with one body and pinned failed/denied rows, the sticky group → thought stack, release at the container end, and empty/redacted blocks skipped by buildModel. No inner scrollbars or hints.',
  views: [
    { id: 'collapsed', label: 'standalone', hint: 'collapsed · 24px header' },
    {
      id: 'expanded',
      label: 'expanded',
      hint: 'long + short full-height bodies · no inner scroll',
    },
    { id: 'grouped', label: 'grouped', hint: 'group head above thought' },
    {
      id: 'mixed',
      label: 'mixed pills',
      hint: '2 thoughts + 1 thought · failed/denied',
    },
    {
      id: 'sticky',
      label: 'sticky stack',
      hint: 'group head → thinking header',
    },
    {
      id: 'release',
      label: 'release',
      hint: 'scroll end releases the stack',
    },
    {
      id: 'empty',
      label: 'empty/redacted',
      hint: 'no marker rows',
    },
  ],
  notes: [
    'real Transcript + ThinkingBlock',
    'local state only',
    'standalone · grouped · mixed',
    'full-height bodies · no hint',
    'one group body · pinned rows or head band',
    'auto-open for sticky demo',
    'sticky stack + release',
    'empty/redacted skipped',
    'no streaming state',
    'no API · no storage',
  ],
}

export const attachmentPlaygroundScenario: MockScenario = {
  id: 'attachment-playground',
  group: 'components',
  kind: 'attachment-playground',
  title: 'Attachment playground',
  blurb:
    'The real Composer and AttachmentStrip with 0, 3 or 8 synthetic chips. Add appends a fixture image or document; remove is local. No picker, upload, POST or storage key is touched.',
  views: [
    {
      id: 'local',
      label: 'synthetic strip',
      hint: '0 / 3 / 8 · add · remove · attach disabled',
    },
  ],
  notes: [
    'real composer strip',
    'synthetic chips only',
    '0 / 3 / 8 + add',
    'cap 8',
    'image + document',
    'remove is local',
    'no picker · no upload',
  ],
}

export const tooltipPlaygroundScenario: MockScenario = {
  id: 'tooltip-playground',
  group: 'components',
  kind: 'tooltip-playground',
  title: 'Tooltips',
  blurb:
    'The shared supplementary tooltip on an icon button, a truncated prompt, an aria-disabled action, a status dot and a persistent phase status. Hover and keyboard focus open the fixed bubble; Escape, blur and leave close an idle bubble, while a phase status stays open for the phase. No network or storage.',
  views: [
    {
      id: 'local',
      label: 'hover + focus',
      hint: 'icon · truncated text · aria-disabled send · status dot · persistent phase',
    },
  ],
  notes: [
    'shared Tooltip',
    'hover 380ms · focus immediate',
    'fixed · portalled',
    'flip + 8px clamp',
    'escape · blur · leave',
    'persistent phase · aria-live',
    'aria-describedby',
    'no native title',
  ],
}

