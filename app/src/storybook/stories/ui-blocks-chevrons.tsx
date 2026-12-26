import { Chevron } from '../../components/ui/Chevron'
import { Pair, PairStyles, usePairOpen } from './ui-blocks-pair'

// Production uses the chevron everywhere, so each pair shows only the primitive,
// in the host classes its production site has.

function BlockPair() {
  const { open, toggle } = usePairOpen()
  return (
    <Pair name="chevron-block" tools={toggle}>
      <button
        type="button"
        className="tool-head block-head"
        aria-expanded={open}
      >
        <span className="tool-name">Read</span>
        <span className="block-head-spacer" />
        <Chevron variant="block" open={open} />
      </button>
    </Pair>
  )
}

function ThinkingPair() {
  const { open, toggle } = usePairOpen()
  return (
    <Pair name="chevron-thinking" tools={toggle}>
      <button
        type="button"
        className="thinking-head block-head"
        aria-expanded={open}
      >
        <Chevron variant="thinking" open={open} />
        <span className="thinking-label">thinking</span>
      </button>
    </Pair>
  )
}

function AgentPair() {
  const { open, toggle } = usePairOpen()
  return (
    <Pair name="chevron-agent" tools={toggle} width={160}>
      <button
        type="button"
        className="header-agent-trigger"
        aria-expanded={open}
      >
        <span>main session</span>
        <Chevron variant="agent" open={open} />
      </button>
    </Pair>
  )
}

function QueuePair() {
  const { open, toggle } = usePairOpen(true)
  return (
    <Pair name="chevron-queue" tools={toggle} width={160}>
      <button
        type="button"
        className="composer-queue-toggle"
        aria-expanded={open}
      >
        <Chevron variant="queue" open={open} />
        queue
      </button>
    </Pair>
  )
}

function SplitPair() {
  const { open, toggle } = usePairOpen()
  return (
    <Pair name="chevron-split" tools={toggle} width={120}>
      <span className="split-button">
        <button type="button" className="split-button-main">
          Send
        </button>
        <button
          type="button"
          className="split-button-chev"
          aria-expanded={open}
        >
          <Chevron variant="split" open={open} />
        </button>
      </span>
    </Pair>
  )
}

export function ChevronStory() {
  return (
    <div className="ubs-story" data-story="ui-chevron">
      <PairStyles />
      <BlockPair />
      <ThinkingPair />
      <AgentPair />
      <QueuePair />
      <SplitPair />
    </div>
  )
}
