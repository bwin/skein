import { useMemo } from 'react'
import type { TextEntry } from '../../model'
import { TextEntryView } from './TextEntryView'

interface TaskPromptProps {
  /** The prompt the subagent was started with. */
  text: string
  /** The Task call that started it. */
  toolUseId: string
}

/**
 * The prompt of a subagent, as the first user message of its conversation. The
 * task card and the subagent pane show the same block. It is not an entry of the
 * branch: it gets no turn and no footer.
 */
export function TaskPrompt({ text, toolUseId }: TaskPromptProps) {
  const entry = useMemo<TextEntry>(
    () => ({
      kind: 'text',
      key: `${toolUseId}:prompt`,
      role: 'user',
      text,
      parentToolUseId: toolUseId,
      order: -1,
      messageId: null,
    }),
    [text, toolUseId],
  )
  return <TextEntryView entry={entry} />
}
