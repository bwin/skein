import spoolArt from '../../assets/spool.png'
import type { TranscriptEmpty } from '../Transcript'

// What a pane without messages says. One illustration and one title; the label,
// the note and the steps appear only where they are true (decisions 16 and 45).
// The objects are module constants: `Transcript` is memoised on them.

const ART = <img src={spoolArt} alt="" />
const TITLE = 'Nothing has started yet.'

/** A draft: no process, no session id, and the steps to a first prompt. */
export const DRAFT_EMPTY: TranscriptEmpty = {
  illustration: ART,
  label: 'draft',
  title: TITLE,
  note: 'No process, no session id and no API call until the first prompt. Sending creates the real session with these settings.',
  steps: [
    '01 · set cwd',
    '02 · choose permissions, model + effort',
    '03 · attach files and send the first prompt',
  ],
}

/** A session that has not been used: it exists, but nothing was sent. */
export const SESSION_EMPTY: TranscriptEmpty = {
  illustration: ART,
  title: TITLE,
  note: "Claude's reply, tool calls and subagents will stream here.",
}

/** A session that was used, but whose file holds no messages. */
export const DISK_EMPTY: TranscriptEmpty = {
  illustration: ART,
  title: 'No transcript messages on disk.',
  note: 'The session file has no user or assistant messages yet.',
}

/** A subagent whose messages were not forwarded. */
export const BRANCH_EMPTY: TranscriptEmpty = {
  illustration: ART,
  title: 'No forwarded child messages.',
  note: 'The lifecycle events still describe this task; the capture has no branch text or tool calls.',
}
