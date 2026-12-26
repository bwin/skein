// Single user prompts for the prompt, clamp and bash-display specimens.
import type { TextEntry } from '../../model'
import { textEntry } from '../entries'

/** A user prompt that exceeds four rendered lines at 1200, 800 and 480. */
export const SB_LONG_PROMPT_TEXT =
  'Walk the exporter end to end: start at the CLI entry point, follow every re-export and dynamic import, and list each branch that cannot be reached in production. Call out the exact file and line for every candidate. Then inspect the release script for a second copy of the same logic, note whether the legacy flags are registered anywhere in the command table, and check whether the preview exporter still imports a manifest renderer it never calls. Finally, draft a short patch plan that keeps the runtime path untouched and lists the verification commands you would run. Do not edit any files; report findings and open questions only.'

export const SB_LONG_PROMPT_ENTRY: TextEntry = textEntry({
  key: 'sbx-long-prompt',
  role: 'user',
  text: SB_LONG_PROMPT_TEXT,
})

/** A multi-block clamp specimen: paragraphs, a list and one unbroken token. */
export const SB_CLAMPED_LIST_TEXT = [
  'Audit the release exporter before I touch it. Walk the CLI entry point, follow every re-export and dynamic import, and report each unreachable branch with its exact file and line.',
  '',
  '- `src/export/index.ts` re-exports the legacy module.',
  '- `src/export/preview.ts` imports a manifest renderer it never calls.',
  '- `scripts/release.mjs` repeats the same staging logic outside `dist`.',
  '',
  'Use one very long token to prove wrapping: `unbreakableExportPipelineIdentifierWithNoSpacesAtAll`.',
  '',
  'Then draft a patch plan that keeps the runtime path untouched and list the verification commands. Do not edit files.',
].join('\n')

export const SB_CLAMPED_LIST_ENTRY: TextEntry = textEntry({
  key: 'sbx-clamped-list',
  role: 'user',
  text: SB_CLAMPED_LIST_TEXT,
})

/** Bash display: the bang is sent text, the command is what renders. */
export const SB_BASH_SHORT_ENTRY: TextEntry = textEntry({
  key: 'sbx-bash-short',
  role: 'user',
  text: '!ls',
})

export const SB_BASH_LONG_ENTRY: TextEntry = textEntry({
  key: 'sbx-bash-long',
  role: 'user',
  text: '!git status --short --branch --untracked-files=all',
  order: 1,
})

export const SB_BASH_NORMAL_ENTRY: TextEntry = textEntry({
  key: 'sbx-bash-normal',
  role: 'user',
  text: 'Read the status without running another check.',
  order: 2,
})
