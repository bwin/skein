// One call per session-store action, on a session with a live, idle process:
// the state in which every server action really goes out. The unit test runs
// the calls against the real actions as a control and against the stubs; the
// browser test runs them on the fixture pages.

const SESSION = 'probe-session'

const row = (id, extra) => ({
  id,
  text: `prompt ${id}`,
  createdAt: 1,
  state: 'queued',
  ...extra,
})

/** Store data the calls below need; set it again before each call. */
export function probeState() {
  return {
    selectedId: null,
    sessions: [
      {
        id: SESSION,
        title: 'Probe',
        cwd: 'D:\\fixture\\probe',
        project: 'probe',
        slug: 'probe',
        createdAt: 1,
        updatedAt: 1,
        costUsd: null,
        agents: 0,
        model: 'haiku',
        permissionMode: 'acceptEdits',
        isCurrent: true,
        status: 'active',
      },
    ],
    states: {
      [SESSION]: {
        sessionId: SESSION,
        status: 'active',
        processStatus: 'idle',
        revision: 1,
        updatedAt: 1,
        cwd: 'D:\\fixture\\probe',
        permissionMode: 'acceptEdits',
        model: 'haiku',
        startedAt: 1,
        exitCode: null,
        eventCount: 0,
        stopping: false,
        requesting: false,
        perTaskStop: true,
        stderr: [],
      },
    },
    loaded: {},
    queues: {
      [SESSION]: [row('a'), row('b'), row('f', { state: 'failed' }), row('p', { paused: true })],
    },
    draft: { key: 'draft-probe', cwd: 'D:\\fixture\\probe', permissionMode: 'acceptEdits', model: 'haiku', effort: '' },
  }
}

/** State that differs from `probeState` for one action. */
export const PROBE_OVERRIDES = {
  // An empty queue, so the prompt is sent and not queued.
  send: { queues: {} },
  // A failed row blocks the drain; without it the rest goes out.
  cancelQueued: { queues: { [SESSION]: [row('f', { state: 'failed' }), row('a')] } },
  editQueued: { queues: { [SESSION]: [row('f', { state: 'failed' }), row('a')] } },
  retryQueued: { queues: { [SESSION]: [row('f', { state: 'failed' }), row('a')] } },
}

/** Set by `interrupt` and `stopAll`: there must be a turn to stop. */
export const NEEDS_TURN = ['interrupt', 'stopAll']

export const ACTION_CALLS = {
  connect: [],
  refreshIndex: [],
  selectSession: [SESSION],
  send: [SESSION, 'probe prompt'],
  interrupt: [SESSION],
  stopTask: [SESSION, 'task-1'],
  stopAll: [SESSION],
  getSessionSettings: [SESSION],
  changeSessionSettings: [SESSION, { effort: 'high' }],
  cancelQueued: [SESSION, 'f'],
  retryQueued: [SESSION, 'f'],
  resumeQueued: [SESSION, 'p'],
  steerQueued: [SESSION, 'b'],
  editQueued: [SESSION, 'f'],
  stop: [SESSION],
  ensureMcpConsent: ['D:\\fixture\\probe', 'create'],
  resolveMcpConsent: [{ cancel: true }],
  submitDraft: ['probe prompt'],
  clearSelection: [],
  setStartSettings: [SESSION, { effort: 'high' }],
  pauseQueued: [SESSION, 'a'],
  queuePaused: [SESSION, 'held'],
  updatePausedQueued: [SESSION, 'p', 'changed'],
  reorderQueued: [SESSION, 'b', 'a'],
  clearError: [],
  setFilter: ['probe'],
  openDraft: [],
  closeDraft: [],
  dismissFirstTurn: [],
  updateDraft: [{ cwd: 'D:\\fixture\\other' }],
  updateSettings: [{ defaultCwd: 'D:\\fixture\\other' }],
}

/** The state to set before calling `name`. */
export function stateFor(name) {
  const state = { ...probeState(), ...PROBE_OVERRIDES[name] }
  if (NEEDS_TURN.includes(name)) state.states[SESSION].requesting = true
  return state
}
