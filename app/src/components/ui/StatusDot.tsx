import { STATUS_LOOK, type StatusWord } from '../../status'

type DotSize = 'default' | 'small'

interface StatusDotProps {
  word: StatusWord
  /** `small` is 5px (folded composer, context popover); the default is 7px. */
  size?: DotSize
}

/** The one status dot. Decorative: the word is always printed or labelled next to it. */
export function StatusDot({ word, size = 'default' }: StatusDotProps) {
  const look = STATUS_LOOK[word]
  const classes = [
    'ui-status-dot',
    `ui-status-dot--${look.tone}`,
    `ui-status-dot--${look.form}`,
    size === 'small' ? 'ui-status-dot--small' : '',
    look.pulse ? 'ui-status-dot--pulse' : '',
    look.halo ? 'ui-status-dot--halo' : '',
    look.dim ? 'ui-status-dot--dim' : '',
  ]
  return <span className={classes.filter(Boolean).join(' ')} aria-hidden="true" />
}

/** The status word in its pill colours: border 30% and fill 9% of the tone, mixed into the page. */
export function StatusPill({ word, className }: { word: StatusWord; className?: string }) {
  const tone = STATUS_LOOK[word].tone
  const classes = ['ui-status-pill', `ui-status-pill--${tone}`, className ?? '']
  return <span className={classes.filter(Boolean).join(' ')}>{word}</span>
}
