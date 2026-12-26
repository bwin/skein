import type { SVGProps } from 'react'

/**
 * Every icon of the app in one module (decision 3). Each icon reproduces the
 * markup it was copied from, so a consumer that adopts it renders the same
 * pixels. Sizing comes from the host's CSS unless the original set it. The
 * context ring and the loader mark stay inline in their own components.
 */
export type IconProps = SVGProps<SVGSVGElement>

export function AttachIcon(props: IconProps) {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true" focusable="false" {...props}>
      <path
        d="M9.4 3.6 5.1 7.9a2.2 2.2 0 0 0 3.1 3.1l4.9-4.9a3.4 3.4 0 0 0-4.8-4.8L2.9 6.7a4.7 4.7 0 0 0 6.6 6.6l4.2-4.2"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.3"
        strokeLinecap="round"
      />
    </svg>
  )
}

/** Held state: two bars, sized for a 20px row-control slot. */
export function PauseIcon(props: IconProps) {
  return (
    <svg
      viewBox="0 0 16 16"
      width="12"
      height="12"
      aria-hidden="true"
      focusable="false"
      {...props}
    >
      <path
        d="M5.5 3.5v9M10.5 3.5v9"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
    </svg>
  )
}

/** Resume: a filled play triangle matching the pause bars. */
export function ResumeIcon(props: IconProps) {
  return (
    <svg
      viewBox="0 0 16 16"
      width="12"
      height="12"
      aria-hidden="true"
      focusable="false"
      {...props}
    >
      <path d="M5 3.3 12.4 8 5 12.7Z" fill="currentColor" stroke="none" />
    </svg>
  )
}

/** A cross: stop all, cancel, dismiss. */
export function CloseIcon(props: IconProps) {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true" focusable="false" {...props}>
      <path
        d="M4 4l8 8M12 4l-8 8"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.35"
        strokeLinecap="round"
      />
    </svg>
  )
}

/**
 * The one disclosure mark (G2 C-chevrons): a 10px down chevron, 1.2px stroke.
 * `Chevron` draws it; open turns it up.
 */
export function ChevronMarkIcon(props: IconProps) {
  return (
    <svg
      viewBox="0 0 10 10"
      width="10"
      height="10"
      aria-hidden="true"
      focusable="false"
      {...props}
    >
      <path
        d="M2.5 4 5 6.5 7.5 4"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

export function SendIcon(props: IconProps) {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true" focusable="false" {...props}>
      <path
        d="M3 8h10M9 4l4 4-4 4"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.35"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}

/** Stop the running turn: an outlined square. */
export function StopIcon(props: IconProps) {
  return (
    <svg viewBox="0 0 16 16" aria-hidden="true" focusable="false" {...props}>
      <rect
        x="4.2"
        y="4.2"
        width="7.6"
        height="7.6"
        rx="1"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.35"
      />
    </svg>
  )
}

export function MicIcon(props: IconProps) {
  return (
    <svg
      viewBox="0 0 14 14"
      width="14"
      height="14"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.2"
      strokeLinecap="round"
      aria-hidden="true"
      focusable="false"
      {...props}
    >
      <rect x="5.1" y="1.2" width="3.8" height="6.4" rx="1.9" />
      <path d="M3.15 6.5v.7a3.85 3.85 0 0 0 7.7 0v-.7" />
      <path d="M7 11.05v1.55" />
      <path d="M4.9 12.6h4.2" />
    </svg>
  )
}

/**
 * The rail toggle glyph. `side` is the edge the pane sits on. The frame and
 * bar keep the `sidebar-toggle-*` class names, which the toggle's stylesheet
 * colours by state.
 */
export function RailToggleIcon({
  side,
  ...props
}: IconProps & { side: 'left' | 'right' }) {
  return (
    <svg
      viewBox="0 0 16 16"
      width="14"
      height="14"
      fill="none"
      aria-hidden="true"
      focusable="false"
      {...props}
    >
      <rect
        className="sidebar-toggle-frame"
        x="1.4"
        y="2.4"
        width="13.2"
        height="11.2"
        rx="1.6"
        stroke="currentColor"
      />
      <rect
        className="sidebar-toggle-bar"
        x={side === 'left' ? 2.7 : 9.9}
        y="3.7"
        width="3.4"
        height="8.6"
        rx="0.9"
        stroke="currentColor"
      />
    </svg>
  )
}

/** Six dots: drag this row. */
export function GripIcon(props: IconProps) {
  return (
    <svg viewBox="0 0 10 16" width="10" height="16" aria-hidden="true" {...props}>
      <circle cx="3" cy="3" r="1.2" fill="currentColor" />
      <circle cx="7" cy="3" r="1.2" fill="currentColor" />
      <circle cx="3" cy="8" r="1.2" fill="currentColor" />
      <circle cx="7" cy="8" r="1.2" fill="currentColor" />
      <circle cx="3" cy="13" r="1.2" fill="currentColor" />
      <circle cx="7" cy="13" r="1.2" fill="currentColor" />
    </svg>
  )
}

/** Edit this row. */
export function PencilIcon(props: IconProps) {
  return (
    <svg viewBox="0 0 12 12" width="12" height="12" aria-hidden="true" {...props}>
      <path
        d="M2 10.2 2.6 7.8l5.2-5.2a1.3 1.3 0 0 1 1.8 1.8L4.4 9.6 2 10.2Z"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.1"
        strokeLinejoin="round"
      />
      <path
        d="M7.1 3.3l1.6 1.6"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.1"
        strokeLinecap="round"
      />
    </svg>
  )
}
