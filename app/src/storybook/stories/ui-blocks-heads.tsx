import { useState } from 'react'
import { Handback } from '../../components/Handback'
import { Markdown } from '../../components/Markdown'
import { ThinkingBlock } from '../../components/ThinkingBlock'
import { Tooltip } from '../../components/Tooltip'
import { DisclosureHead } from '../../components/ui/DisclosureHead'
import { countLines } from '../../format'
import type { ThinkingEntry } from '../../model'
import { useAnchoredDisclosure } from '../../ui/useAnchoredDisclosure'
import { Pair, PairStyles, usePairOpen } from './ui-blocks-pair'

const REPORT =
  'Found two callers of `anchorCollapsedBlock`.\n\n- Handback\n- ThinkingBlock\n\nBoth keep their own state.'

const THOUGHT: ThinkingEntry = {
  kind: 'thinking',
  key: 'ubs-thought',
  text: 'The head owns the toggle; the body owns its own state.',
  parentToolUseId: null,
  order: 1,
  messageId: null,
}

/** Handback head and body on the primitives; the markup is Handback's. */
function HandbackOnPrimitives({ text }: { text: string }) {
  const d = useAnchoredDisclosure<HTMLDivElement>()
  const lines = countLines(text)
  return (
    <div
      className="handback"
      data-block="handback"
      data-block-open={d.open ? 'true' : 'false'}
      data-clamp-lines={6}
      ref={d.anchorRef}
    >
      <Tooltip content={d.open ? 'Collapse hand-back' : 'Expand hand-back'}>
        <DisclosureHead
          open={d.open}
          bodyId={d.bodyId}
          onToggle={d.toggle}
          blockHead="handback"
          className="handback-head"
        >
          <span className="handback-label">hand-back</span>
          <span className="block-head-spacer" />
          <span className="handback-count">{lines} lines</span>
        </DisclosureHead>
      </Tooltip>
      {d.mounted ? (
        <div className="handback-body" {...d.bodyProps}>
          <Markdown text={text} className="handback-text" />
        </div>
      ) : null}
    </div>
  )
}

function ThinkingOnPrimitives({ entry }: { entry: ThinkingEntry }) {
  const d = useAnchoredDisclosure<HTMLElement>()
  return (
    <section
      className="thinking-block"
      data-block="thinking"
      data-block-open={d.open ? 'true' : 'false'}
      ref={d.anchorRef}
    >
      <DisclosureHead
        open={d.open}
        bodyId={d.bodyId}
        onToggle={d.toggle}
        blockHead="thinking"
        className="thinking-head"
        chevron="thinking"
        chevronAt="start"
      >
        <span className="thinking-label">thinking</span>
      </DisclosureHead>
      {d.mounted ? (
        <div
          className="thinking-body"
          role="group"
          aria-label="Assistant thinking"
          {...d.bodyProps}
        >
          {entry.text}
        </div>
      ) : null}
    </section>
  )
}

function AssistantPair() {
  const { open, toggle } = usePairOpen(true)
  return (
    <Pair name="head-assistant-turn" tools={toggle}>
      <DisclosureHead
        open={open}
        bodyId="ubs-assistant-body"
        onToggle={() => undefined}
        className="text-role-line is-standalone assistant-turn-head"
      >
        <span className="text-role">assistant</span>
        <span className="text-rule" aria-hidden="true" />
      </DisclosureHead>
    </Pair>
  )
}

function ToggleHeadPair() {
  const { open, toggle } = usePairOpen()
  return (
    <Pair name="head-task-toggle" tools={toggle} width={360}>
      <div data-block="task">
        <DisclosureHead
          open={open}
          bodyId="ubs-toggle-body"
          onToggle={() => undefined}
          blockHead="task-toggle"
          stickyOpen={open}
          className="task-toggle"
        >
          <span>{open ? 'hide' : 'show'} branch transcript</span>
          <span className="task-toggle-count">3 blocks</span>
        </DisclosureHead>
      </div>
    </Pair>
  )
}

export function HeadStory() {
  return (
    <div className="ubs-story" data-story="ui-disclosure-head">
      <PairStyles />
      <Pair
        name="head-handback"
        space={190}
        todayLabel="production Handback"
        width={420}
        bare
        today={<Handback text={REPORT} />}
      >
        <HandbackOnPrimitives text={REPORT} />
      </Pair>
      <Pair
        name="head-thinking"
        space={90}
        todayLabel="production ThinkingBlock"
        width={420}
        bare
        today={<ThinkingBlock entry={THOUGHT} />}
      >
        <ThinkingOnPrimitives entry={THOUGHT} />
      </Pair>
      <AssistantPair />
      <ToggleHeadPair />
    </div>
  )
}

let probeIds = 0

/** State inside a body: a click counter and the id it was mounted with. */
function Probe({ label }: { label: string }) {
  const [clicks, setClicks] = useState(0)
  const [mountId] = useState(() => ++probeIds)
  return (
    <div className="sb-note" data-probe={label} data-mount-id={mountId}>
      <button
        type="button"
        className="btn"
        data-probe-click
        onClick={() => setClicks((value) => value + 1)}
      >
        clicks {clicks}
      </button>
      <div style={{ height: 420 }}>tall body content</div>
    </div>
  )
}

function AnchoredBlock({
  name,
  open,
  onOpenChange,
}: {
  name: string
  open?: boolean
  onOpenChange?: (open: boolean) => void
}) {
  const d = useAnchoredDisclosure<HTMLElement>({ open, onOpenChange })
  return (
    <section data-block="story" data-block-open={d.open ? 'true' : 'false'} data-name={name} ref={d.anchorRef}>
      <DisclosureHead
        open={d.open}
        bodyId={d.bodyId}
        onToggle={d.toggle}
        blockHead="story"
        className="tool-head"
      >
        <span className="tool-name">{name}</span>
        <span className="block-head-spacer" />
      </DisclosureHead>
      {d.mounted ? (
        <div {...d.bodyProps}>
          <Probe label={name} />
        </div>
      ) : null}
    </section>
  )
}

export function AnchoredStory() {
  const [controlled, setControlled] = useState(false)
  return (
    <div className="ubs-story" data-story="ui-anchored-disclosure">
      <PairStyles />
      <div
        className="transcript-scroll ubs-scroll"
        data-scroller
        style={{ height: 240, overflowY: 'auto' }}
      >
        <AnchoredBlock name="one" />
        <AnchoredBlock name="two" />
        <AnchoredBlock name="three" />
      </div>
      <div className="sb-note" style={{ marginTop: 10 }}>
        <button type="button" className="btn" data-controlled-toggle onClick={() => setControlled((v) => !v)}>
          open controlled block from outside
        </button>
        <AnchoredBlock name="controlled" open={controlled} onOpenChange={setControlled} />
      </div>
    </div>
  )
}
