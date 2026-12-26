import { SidebarToggle } from '../../components/SidebarToggle'
import {
  AttachIcon,
  CloseIcon,
  GripIcon,
  MicIcon,
  PauseIcon,
  PencilIcon,
  ResumeIcon,
  SendIcon,
  StopIcon,
} from '../../components/ui/icons'
import { SendGlyph } from './shared'
import { COMPARISON, Pair, PairStyles } from './ui-blocks-pair'

/** The host gives the sizeless icons their 16px box; the grip and the pencil have their own. */
function Slot({ children }: { children: React.ReactNode }) {
  return <span className="ubs-icon">{children}</span>
}

export function IconStory() {
  return (
    <div className="ubs-story" data-story="ui-icons">
      <PairStyles />
      <Pair name="icon-attach" width={60}>
        <Slot><AttachIcon /></Slot>
      </Pair>
      <Pair name="icon-pause" width={60}>
        <Slot><PauseIcon /></Slot>
      </Pair>
      <Pair name="icon-resume" width={60}>
        <Slot><ResumeIcon /></Slot>
      </Pair>
      <Pair name="icon-grip" width={60}>
        <GripIcon />
      </Pair>
      <Pair name="icon-pencil" width={60}>
        <PencilIcon />
      </Pair>
      <Pair name="icon-send" todayLabel="storybook SendGlyph (the composer's SendIcon, copied)" width={60} today={<Slot><SendGlyph /></Slot>}>
        <Slot><SendIcon /></Slot>
      </Pair>
      <Pair name="icon-mic" width={60}>
        <Slot><MicIcon /></Slot>
      </Pair>
      <Pair
        name="icon-stop"
        todayLabel={COMPARISON + ' · Composer StopIcon'}
        width={60}
        today={
          <Slot>
            <svg viewBox="0 0 16 16" aria-hidden="true" focusable="false">
              <rect x="4.2" y="4.2" width="7.6" height="7.6" rx="1" fill="none" stroke="currentColor" strokeWidth="1.35" />
            </svg>
          </Slot>
        }
      >
        <Slot><StopIcon /></Slot>
      </Pair>
      <Pair
        name="icon-close"
        todayLabel={COMPARISON + ' · Composer StopAllIcon'}
        width={60}
        today={
          <Slot>
            <svg viewBox="0 0 16 16" aria-hidden="true" focusable="false">
              <path d="M4 4l8 8M12 4l-8 8" fill="none" stroke="currentColor" strokeWidth="1.35" strokeLinecap="round" />
            </svg>
          </Slot>
        }
      >
        <Slot><CloseIcon /></Slot>
      </Pair>
      <RailPair side="left" open={false} />
      <RailPair side="left" open />
      <RailPair side="right" open />
      <RailPair side="right" open={false} disabled />
    </div>
  )
}

function RailPair({ side, open, disabled = false }: { side: 'left' | 'right'; open: boolean; disabled?: boolean }) {
  const name = `icon-rail-${side}-${open ? 'open' : 'closed'}${disabled ? '-disabled' : ''}`
  return (
    <Pair name={name} width={60}>
      <SidebarToggle
        side={side}
        open={open}
        label="session list"
        onToggle={disabled ? undefined : () => undefined}
      />
    </Pair>
  )
}
