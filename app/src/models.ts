// Client-side model catalog.
//
// The server probes the local CLI (`/model`, $0) and returns the ordered
// aliases with their resolved full ids. This module owns the fetch, a short
// module cache (the server also caches per CLI version) and the zustand store
// shared by Settings and the session settings group.
import { create } from 'zustand'
import { modelsApi } from '../shared/routes.mjs'
import { toRecord } from './model'

export type ModelContext = '1m' | null
export type ModelKind = 'default' | 'best' | 'model' | 'plan'
export type ModelSource = 'cli' | 'cache' | 'fallback' | 'error'

export interface ModelOption {
  /** Value sent as `--model`; empty is the CLI default. */
  alias: string
  /** Resolved full id from `system/init.model`; empty when unknown. */
  id: string
  /** Display name from the CLI's local-command text. */
  label: string
  context: ModelContext
  kind: ModelKind
}

export interface ModelCatalog {
  models: ModelOption[]
  cliVersion: string
  cachedAt: string
  source: ModelSource
  durationMs: number
  totalCostUsd: number
  partial: boolean
  probeErrors: string[]
}

interface ModelsState {
  catalog: ModelCatalog | null
  loading: boolean
  error: string | null
  loadedAt: number
  /** Load from the module cache when fresh, otherwise fetch. */
  load: (refresh?: boolean) => Promise<void>
  refresh: () => Promise<void>
}

const MODULE_TTL_MS = 120_000
const KINDS = new Set<ModelKind>(['default', 'best', 'model', 'plan'])

let moduleCache: { at: number; catalog: ModelCatalog } | null = null
let activeController: AbortController | null = null

/**
 * Last-resort aliases for the error path only. They carry no full id because
 * no live CLI answered; the UI labels the catalog as an offline fallback.
 */
const FALLBACK_MODELS: ModelOption[] = [
  { alias: '', id: '', label: 'CLI default', context: null, kind: 'default' },
  { alias: 'best', id: '', label: 'best', context: null, kind: 'best' },
  { alias: 'opus', id: '', label: 'opus', context: null, kind: 'model' },
  { alias: 'sonnet', id: '', label: 'sonnet', context: null, kind: 'model' },
  { alias: 'haiku', id: '', label: 'haiku', context: null, kind: 'model' },
  { alias: 'fable', id: '', label: 'fable', context: null, kind: 'model' },
  { alias: 'opusplan', id: '', label: 'opusplan', context: null, kind: 'plan' },
  {
    alias: 'sonnet[1m]',
    id: '',
    label: 'sonnet[1m]',
    context: '1m',
    kind: 'model',
  },
  {
    alias: 'opus[1m]',
    id: '',
    label: 'opus[1m]',
    context: '1m',
    kind: 'model',
  },
  {
    alias: 'fable[1m]',
    id: '',
    label: 'fable[1m]',
    context: '1m',
    kind: 'model',
  },
]

function fallbackCatalog(): ModelCatalog {
  return {
    models: FALLBACK_MODELS,
    cliVersion: '',
    cachedAt: new Date().toISOString(),
    source: 'fallback',
    durationMs: 0,
    totalCostUsd: 0,
    partial: true,
    probeErrors: [],
  }
}

function stringValue(value: unknown): string {
  return typeof value === 'string' ? value : ''
}

function numberValue(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0
}

function normalizeModel(value: unknown): ModelOption | null {
  const record = toRecord(value)
  if (!record) return null
  const alias = stringValue(record.alias)
  const id = stringValue(record.id)
  const label = stringValue(record.label)
  const context = record.context === '1m' ? '1m' : null
  const kind = KINDS.has(record.kind as ModelKind)
    ? (record.kind as ModelKind)
    : null
  if (!kind || !label || (alias === '' && kind !== 'default')) return null
  return { alias, id, label, context, kind }
}

function normalizeCatalog(value: unknown): ModelCatalog {
  const record = toRecord(value)
  if (!record) throw new Error('Model catalog response is not JSON.')
  const models: ModelOption[] = []
  for (const item of Array.isArray(record.models) ? record.models : []) {
    const model = normalizeModel(item)
    if (model) models.push(model)
  }
  if (!models.length) throw new Error('Model catalog is empty.')
  // Keep the requested order; drop duplicate alias rows defensively.
  const seen = new Set<string>()
  const ordered = models.filter((model) => {
    if (seen.has(model.alias)) return false
    seen.add(model.alias)
    return true
  })
  return {
    models: ordered,
    cliVersion: stringValue(record.cliVersion),
    cachedAt: stringValue(record.cachedAt),
    source:
      record.source === 'cli' || record.source === 'cache'
        ? record.source
        : 'cache',
    durationMs: numberValue(record.durationMs),
    totalCostUsd: numberValue(record.totalCostUsd),
    partial: record.partial === true,
    probeErrors: Array.isArray(record.probeErrors)
      ? record.probeErrors.filter(
          (line): line is string => typeof line === 'string',
        )
      : [],
  }
}

/** Fetch and validate the catalog. Abortable; the server dedupes probes. */
async function fetchModelCatalog(options: {
  refresh?: boolean
  signal?: AbortSignal
} = {}): Promise<ModelCatalog> {
  const url = modelsApi.catalog(options)
  const response = await fetch(url, {
    cache: 'no-store',
    signal: options.signal,
  })
  const text = await response.text()
  let parsed: unknown = null
  try {
    parsed = text ? JSON.parse(text) : null
  } catch {
    parsed = null
  }
  if (!response.ok) {
    const record = toRecord(parsed)
    const message =
      typeof record?.error === 'string'
        ? record.error
        : `${url}: HTTP ${response.status}`
    throw new Error(message)
  }
  return normalizeCatalog(parsed)
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

function isAbort(error: unknown): boolean {
  return error instanceof Error && error.name === 'AbortError'
}

export const useModelsStore = create<ModelsState>((set, get) => ({
  catalog: null,
  loading: false,
  error: null,
  loadedAt: 0,

  load: async (refresh = false) => {
    const current = get()
    if (!refresh && current.loading) return

    if (!refresh && moduleCache) {
      if (Date.now() - moduleCache.at < MODULE_TTL_MS) {
        set({
          catalog: moduleCache.catalog,
          loading: false,
          error: null,
          loadedAt: moduleCache.at,
        })
        return
      }
    }

    activeController?.abort()
    const controller = new AbortController()
    activeController = controller
    set({ loading: true, error: null })

    try {
      const catalog = await fetchModelCatalog({
        refresh,
        signal: controller.signal,
      })
      if (controller.signal.aborted) return
      moduleCache = { at: Date.now(), catalog }
      set({
        catalog,
        loading: false,
        error: null,
        loadedAt: moduleCache.at,
      })
    } catch (error) {
      if (isAbort(error) || controller.signal.aborted) return
      set((state) => ({
        loading: false,
        error: errorMessage(error),
        catalog: state.catalog ?? fallbackCatalog(),
        loadedAt: Date.now(),
      }))
    } finally {
      if (activeController === controller) activeController = null
    }
  },

  refresh: () => get().load(true),
}))

/**
 * The list entry for a model a session reports. The CLI reports a full id and
 * the list has aliases, several of which can share one id (`opus`, `best`, and
 * the 1M variant when the CLI leaves out its `[1m]`). Only a single fit counts;
 * otherwise the value itself comes back, to be shown as it is.
 */
export function matchModel(
  models: readonly ModelOption[],
  value: string,
): string {
  if (!value || models.some((model) => model.alias === value)) return value
  const base = value.replace(/\[1m\]$/i, '')
  const fits = models.filter(
    (model) =>
      model.kind !== 'default' &&
      (model.id === value ||
        (base !== value && model.context === '1m' && model.id === base)),
  )
  return fits.length === 1 ? fits[0].alias : value
}
