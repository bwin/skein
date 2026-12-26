# Notes index

Working notes, probes and implementation records moved here from the repo root. Each file
keeps its own status. Reports that summarise a note live under [`../reports/`](../reports/README.md).

| Note | What it covers |
|---|---|
| [ATTACHMENTS-CLIENT-NOTES.md](ATTACHMENTS-CLIENT-NOTES.md) | Attachments on the client side: picker, drag and drop, paste, previews, size limits, byte and path handoff (browser and Electron). |
| [ATTACHMENTS-IMPLEMENTATION.md](ATTACHMENTS-IMPLEMENTATION.md) | Attachments app implementation (v1): transport, upload store, send-path content blocks, composer UI, queue integration. |
| [ATTACHMENTS-NOTES.md](ATTACHMENTS-NOTES.md) | Attachments on `stream-json` input in Claude Code 2.1.327: wire-protocol probe. |
| [ATTACHMENTS-TRANSCRIPT-NOTES.md](ATTACHMENTS-TRANSCRIPT-NOTES.md) | Attachments in the transcript: live echo, reload merge, image thumbnails, document chips. |
| [COLUMNS-ANIMATION.md](COLUMNS-ANIMATION.md) | Standalone canvas motion study: a tileable background of animated columns. |
| [CONTEXT-RING-NOTES.md](CONTEXT-RING-NOTES.md) | Session header context-window meter as a thin donut ring. |
| [CONTEXT-WINDOW-NOTES.md](CONTEXT-WINDOW-NOTES.md) | Harvesting the context window from live `result` events for replay. |
| [COSTS.md](COSTS.md) | Spend ledger: what each phase of the spike cost in model usage. |
| [CREW-PICKER-NOTES.md](CREW-PICKER-NOTES.md) | Right crew picker held with Alt: how it starts, and the prefix, peek and commit behaviour. |
| [CREW-VIEW-NOTES.md](CREW-VIEW-NOTES.md) | Inline crew view switcher and the transcript unification for subagent branches. |
| [DRAFT-PARITY-NOTES.md](DRAFT-PARITY-NOTES.md) | Draft composer parity: the first-message composer uses the live attachments, dictation and model control. |
| [DRAFT-PARITY-PLAN.md](DRAFT-PARITY-PLAN.md) | Plan for making the first-message `DraftView` composer match the live `Composer`. |
| [EFFORT-CONTROL-NOTES.md](EFFORT-CONTROL-NOTES.md) | Fixed-step effort control: one six-step rail replaces the native effort selects. |
| [EFFORT-IMPLEMENTATION.md](EFFORT-IMPLEMENTATION.md) | Effort selector and mid-session effort control: code map, API and checks. |
| [FINDINGS.md](FINDINGS.md) | Spike findings #1: results of 17 capture attempts with Claude Code 2.1.327. |
| [IFRAME-BROWSER-NOTES.md](IFRAME-BROWSER-NOTES.md) | In-app browser fallback as a sandboxed iframe, tested in headless Chrome. |
| [INAPP-BROWSER-NOTES.md](INAPP-BROWSER-NOTES.md) | Electron 45 proof of concept for hosting untrusted web content with renderer isolation. |
| [MINIMAP-NOTES.md](MINIMAP-NOTES.md) | Transcript minimap with amber message blocks: implementation and verification. |
| [MODEL-CONTEXT-NOTES.md](MODEL-CONTEXT-NOTES.md) | Model and context telemetry in Claude Code 2.1.327 `stream-json` output. |
| [MODEL-EFFORT-NOTES.md](MODEL-EFFORT-NOTES.md) | Models, effort and SDK control requests: CLI probe data. |
| [MODEL-SELECT-NOTES.md](MODEL-SELECT-NOTES.md) | Live model select: the Settings default model is a dropdown filled from the local CLI. |
| [ONE-INTERFACE-NOTES.md](ONE-INTERFACE-NOTES.md) | One interface: the draft renders the live session shell with only the transcript replaced. |
| [PER-TASK-STOP-NOTES.md](PER-TASK-STOP-NOTES.md) | Per-subagent stop: the server and control prerequisite. |
| [QUEUE-IMPLEMENTATION.md](QUEUE-IMPLEMENTATION.md) | Queued prompts app implementation (v1): store, UI and checks. |
| [QUEUE-NOTES.md](QUEUE-NOTES.md) | What Claude Code 2.1.327 does with queued user messages, from two real sessions. |
| [SESSION-HOTKEYS-NOTES.md](SESSION-HOTKEYS-NOTES.md) | Temporary session-rail peek while Ctrl is held. |
| [SPEECH-TO-TEXT-NOTES.md](SPEECH-TO-TEXT-NOTES.md) | Local streaming speech-to-text for Electron on Windows and macOS: exploration and proof of concept. |
| [STT-SPIKE-NOTES.md](STT-SPIKE-NOTES.md) | Local dictation in the Electron composer: finished feature notes. |
| [TURN-FOOTER-NOTES.md](TURN-FOOTER-NOTES.md) | Turn footer (02H split footer): production notes. |
| [UI-REVIEW.md](UI-REVIEW.md) | Read-only polish review of the shipped app build. |
| [UI-V08-NOTES.md](UI-V08-NOTES.md) | UI v08/v09 and project MCP consent: live session shell implementation notes. |
| [USAGE-NOTES.md](USAGE-NOTES.md) | Usage windows and credits: CLI discovery for rate-limit windows. |
| [USER-RULE-NOTES.md](USER-RULE-NOTES.md) | User rule on the right: implementation notes. |
| [WIDE-MINIMAP-NOTES.md](WIDE-MINIMAP-NOTES.md) | Wide minimap: implementation and verification, off by default. |
