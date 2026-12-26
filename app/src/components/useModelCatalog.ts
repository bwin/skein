import { useEffect } from 'react'
import { formatAge, formatDuration } from '../format'
import type { ModelCatalog, ModelOption } from '../models'
import { useModelsStore } from '../models'

/** One entry of the model list, whatever control shows it. */
export interface ModelChoice {
  /** The alias to store; the empty string is the CLI default. */
  value: string
  label: string
}

export interface ModelCatalogView {
  /** The CLI default first, a saved value the CLI no longer reports, then the aliases. */
  choices: ModelChoice[]
  /** One line about where the list came from, or why it is missing. */
  status: string
  failed: boolean
  loading: boolean
  /** The list cannot be used yet: nothing was loaded and a load is running. */
  waiting: boolean
  retry: () => void
}

function choiceLabel(model: ModelOption): string {
  const label = model.context === '1m' ? `${model.label} · 1M` : model.label
  const id = model.id ? ` — ${model.id}` : ''
  const alias =
    model.alias && model.alias !== model.label ? ` · ${model.alias}` : ''
  return `${label}${id}${alias}`
}

function catalogStatus(
  loading: boolean,
  error: string | null,
  catalog: ModelCatalog | null,
): string {
  if (loading) return 'loading — probing the local claude CLI ($0)…'
  if (error) {
    return catalog?.source === 'fallback'
      ? `catalog unavailable — ${error} · showing offline fallback aliases`
      : `catalog unavailable — ${error}`
  }
  if (!catalog) return 'model catalog not loaded'
  if (catalog.source === 'fallback') {
    return 'offline fallback aliases — no live catalog'
  }
  const bits: string[] = []
  if (catalog.source === 'cache') {
    // Relative at any age, never a date (decision 47).
    const age = formatAge(catalog.cachedAt)
    bits.push(age ? `cached ${age}` : 'cached catalog')
  } else {
    bits.push(`live catalog · ${formatDuration(catalog.durationMs)}`)
  }
  if (catalog.cliVersion) bits.push(`claude ${catalog.cliVersion}`)
  if (catalog.partial) {
    const count = catalog.probeErrors.length
    bits.push(`${count} alias probe${count === 1 ? '' : 's'} skipped`)
  }
  return bits.join(' · ')
}

/**
 * The model catalogue as a list of choices for `value`. It owns the loading and
 * the wording of the list and nothing about where the list is shown, so the
 * Settings field and a picker in the composer can both use it.
 * A saved value the CLI no longer reports stays in the list as `Custom: …`, so
 * saving can never silently rewrite it. `reported` is the model a session runs
 * with; one that the list does not have stands there under its own name.
 */
export function useModelCatalog(
  value: string,
  autoLoad = true,
  reported = '',
): ModelCatalogView {
  const catalog = useModelsStore((state) => state.catalog)
  const loading = useModelsStore((state) => state.loading)
  const error = useModelsStore((state) => state.error)
  const load = useModelsStore((state) => state.load)
  const refresh = useModelsStore((state) => state.refresh)

  useEffect(() => {
    if (autoLoad) void load()
  }, [autoLoad, load])

  const defaultModel = catalog?.models.find((model) => model.kind === 'default')
  const named = (catalog?.models ?? []).filter(
    (model) => model.kind !== 'default',
  )
  const waiting = loading && !catalog

  const choices: ModelChoice[] = [
    {
      value: '',
      label:
        defaultModel && defaultModel.id
          ? `CLI default — ${defaultModel.label} (${defaultModel.id})`
          : 'CLI default — let the CLI decide',
    },
  ]
  for (const own of new Set([value, reported])) {
    if (!own || named.some((model) => model.alias === own)) continue
    const plain = catalog === null || own === reported
    choices.push({ value: own, label: plain ? own : `Custom: ${own}` })
  }
  for (const model of named) {
    choices.push({ value: model.alias, label: choiceLabel(model) })
  }

  return {
    choices,
    status: catalogStatus(loading, error, catalog),
    failed: Boolean(error) && !loading,
    loading,
    waiting,
    retry: () => void refresh(),
  }
}
