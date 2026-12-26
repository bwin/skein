import type {
  ClipboardEvent,
  DragEvent,
  MouseEvent,
  ReactNode,
} from 'react'

export const ATTACH_NOTICE =
  'attach is off in the gallery: no file is read or uploaded'

/**
 * The live Composer owns a real attachment uploader. The gallery must not be
 * able to POST a file, so its attach/paste/drop entry points are captured
 * before the component sees them and reported through `onBlocked`. Text
 * editing and send (a local stub) still work.
 */
export function MockInertComposer({
  children,
  onBlocked,
}: {
  children: ReactNode
  onBlocked?: (notice: string) => void
}) {
  const onClickCapture = (event: MouseEvent<HTMLDivElement>) => {
    const target = event.target as HTMLElement | null
    if (target?.closest('.composer-attach')) {
      event.preventDefault()
      event.stopPropagation()
      onBlocked?.(ATTACH_NOTICE)
    }
  }

  const onPasteCapture = (event: ClipboardEvent<HTMLDivElement>) => {
    const data = event.clipboardData
    const hasFile =
      Boolean(data?.files.length) ||
      Array.from(data?.items ?? []).some((item) => item.kind === 'file')
    if (hasFile) {
      event.preventDefault()
      event.stopPropagation()
      onBlocked?.(ATTACH_NOTICE)
    }
  }

  const onDropCapture = (event: DragEvent<HTMLDivElement>) => {
    if (Array.from(event.dataTransfer.types).includes('Files')) {
      event.preventDefault()
      event.stopPropagation()
      onBlocked?.(ATTACH_NOTICE)
    }
  }

  return (
    <div
      className="mock-inert-composer"
      onClickCapture={onClickCapture}
      onPasteCapture={onPasteCapture}
      onDropCapture={onDropCapture}
    >
      {children}
    </div>
  )
}
