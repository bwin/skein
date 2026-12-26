// The one place the app touches browser storage.
//
// Every `skein.*` key is named here, and every read, write, remove and listing
// goes through the helpers below, which never throw: a disabled or full store
// reads as empty and a failed write reports `false`. The backend is
// replaceable so a fixture page can run on memory and leave the user's own
// settings, drafts and queues alone.
//
// Installing a backend. Store modules read storage while they are imported
// (`sessions.ts` reads the queues, the settings and the last cwd when the
// store is created), so a fixture page must install its backend before it
// imports one of them. ES modules evaluate in import order: a side-effect
// import placed before `./App` in `main.tsx` (a small module that calls
// `installMemoryStorage()` when the URL asks for a fixture page) runs first.
// Calling `setStorageBackend` after a store module has loaded does not undo
// what that module already read.
//
// Byte compatibility: key names and value formats are today's. Do not rename
// a key or change a format without a migration.

/** The slice of the Web Storage interface the app uses. */
export interface StorageBackend {
  readonly length: number
  key(index: number): string | null
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem(key: string): void
}

/** Whole keys. */
export const STORAGE_KEYS = {
  /** `AppSettings` as JSON. */
  settings: 'skein.settings',
  /** Last working directory a session was created in, plain text. */
  lastCwd: 'skein.lastCwd',
  /** Approved project MCP servers per project key, JSON. */
  mcpConsent: 'skein.mcpConsent.v1',
} as const

/** Key families: the prefix plus a scope. */
export const STORAGE_PREFIXES = {
  /** Composer text; the scope is a session id or `__new__`. */
  draft: 'skein.draft.v1.',
  /**
   * What else belongs to an unsent prompt, as JSON: its files, the settings
   * chosen for its start and, for a draft, its folder. Same scopes as `draft`;
   * the format is in `sessions/unsent-record.ts`.
   */
  unsent: 'skein.unsent.v1.',
  /** Queued prompts as JSON; the scope is a session id. */
  queues: 'skein.queues.v1.',
  /** Pane widths and open flags; the scope is the layout name. */
  layout: 'skein.layout.',
} as const

export const draftKey = (scope: string): string =>
  `${STORAGE_PREFIXES.draft}${scope}`
export const unsentKey = (scope: string): string =>
  `${STORAGE_PREFIXES.unsent}${scope}`
export const queueKey = (sessionId: string): string =>
  `${STORAGE_PREFIXES.queues}${sessionId}`
export const layoutKey = (name: string): string =>
  `${STORAGE_PREFIXES.layout}${name}`

let override: StorageBackend | null = null

function activeBackend(): StorageBackend | null {
  if (override) return override
  if (typeof window === 'undefined') return null
  try {
    return window.localStorage
  } catch {
    return null
  }
}

/** Replace the backend; `null` returns to the browser's `localStorage`. */
export function setStorageBackend(backend: StorageBackend | null): void {
  override = backend
}

/** A Web-Storage-shaped store that lives only in this page. */
export function createMemoryBackend(
  seed: Record<string, string> = {},
): StorageBackend {
  const map = new Map<string, string>(Object.entries(seed))
  return {
    get length() {
      return map.size
    },
    key: (index) => [...map.keys()][index] ?? null,
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => {
      map.set(key, String(value))
    },
    removeItem: (key) => {
      map.delete(key)
    },
  }
}

/** Put a fresh memory store behind the app; returns it for seeding. */
export function installMemoryStorage(
  seed: Record<string, string> = {},
): StorageBackend {
  const backend = createMemoryBackend(seed)
  setStorageBackend(backend)
  return backend
}

/** The stored string, or `null` when absent or the store is unavailable. */
export function readItem(key: string): string | null {
  try {
    return activeBackend()?.getItem(key) ?? null
  } catch {
    return null
  }
}

/** `true` when the value was stored. A failure is not an error to the caller. */
export function writeItem(key: string, value: string): boolean {
  try {
    const backend = activeBackend()
    if (!backend) return false
    backend.setItem(key, value)
    return true
  } catch {
    return false
  }
}

/** `true` when the store accepted the call. */
export function removeItem(key: string): boolean {
  try {
    const backend = activeBackend()
    if (!backend) return false
    backend.removeItem(key)
    return true
  } catch {
    return false
  }
}

/** Every stored key that starts with `prefix`; empty when unavailable. */
export function listKeys(prefix = ''): string[] {
  try {
    const backend = activeBackend()
    if (!backend) return []
    const keys: string[] = []
    for (let index = 0; index < backend.length; index += 1) {
      const key = backend.key(index)
      if (key !== null && key.startsWith(prefix)) keys.push(key)
    }
    return keys
  } catch {
    return []
  }
}
