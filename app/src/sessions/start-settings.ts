import { isEffortLevel } from '../../shared/effort.mjs'
import type { EffortLevel } from '../../shared/effort.mjs'
import {
  DEFAULT_PERMISSION_MODE,
  startModeFromRecord,
} from '../../shared/permissions.mjs'
import { readUnsent } from './unsent-record'

/** A choice of one or more settings; a blank value takes the choice back. */
export interface SettingsPatch {
  model?: string
  effort?: EffortLevel | ''
  permissionMode?: string
}

/**
 * What is chosen for a session while no process runs (decision 40). Kept per
 * session, sent with whichever prompt starts the process, and dropped once the
 * applied settings of that process are known. While no process runs it is also
 * in storage (`persistStartSettings`).
 */
export interface StartSettings {
  model?: string
  effort?: EffortLevel
  permissionMode?: string
}

export type StartSettingsMap = Record<string, StartSettings>

/** The chosen values only; what is blank was not chosen. */
export function startSettingsBody(
  settings: SettingsPatch | undefined,
): StartSettings {
  const { model, effort, permissionMode } = settings ?? {}
  return {
    ...(model?.trim() ? { model: model.trim() } : {}),
    ...(effort ? { effort } : {}),
    ...(permissionMode ? { permissionMode } : {}),
  }
}

/** Choose values for the next start; a key that is left out stays as it is. */
export function withStartSettings(
  map: StartSettingsMap,
  id: string,
  patch: SettingsPatch,
): StartSettingsMap {
  const next = startSettingsBody({ ...map[id], ...patch })
  const out = { ...map }
  if (Object.keys(next).length > 0) out[id] = next
  else delete out[id]
  return out
}

/** Forget a session's start settings once its applied settings are known. */
export function withoutStartSettings(
  map: StartSettingsMap,
  id: string,
): StartSettingsMap {
  if (!(id in map)) return map
  const out = { ...map }
  delete out[id]
  return out
}

/** With the stored choices of `id`, unless this page already has some. */
export function withStoredStart(map: StartSettingsMap, id: string): StartSettingsMap {
  const { start } = readUnsent(id)
  return start && !map[id] ? withStartSettings(map, id, start) : map
}

/**
 * The model of the next start: what the control shows, and what the send
 * carries ('' sends none). The send never carries more than what was chosen;
 * the server resolves the rest the same way (`resolveStartSettings`): the last
 * model a process of this session applied in this run of Skein, else the model
 * of the last answer in the transcript, else the CLI default (shown blank).
 * Which model a stopped, saved session continues with (decision 73) is decided
 * here and nowhere else.
 */
export function nextStartModel(
  chosen: string | undefined,
  lastApplied: string | null | undefined,
  recorded?: string | null,
): { shown: string; sent: string } {
  const sent = chosen?.trim() ?? ''
  return { shown: sent || lastApplied || recorded || '', sent }
}

/**
 * The effort of the next start, the same way (decision 74): what is chosen,
 * else the last applied, else the recorded one, else blank (CLI default). A
 * recorded value that is not a known level counts as not recorded, as on the
 * server.
 */
export function nextStartEffort(
  chosen: EffortLevel | '' | undefined,
  lastApplied: string | null | undefined,
  recorded?: string | null,
): { shown: EffortLevel | ''; sent: EffortLevel | '' } {
  const sent = chosen ?? ''
  const known = (value: string | null | undefined) =>
    isEffortLevel(value) ? value : ''
  return { shown: sent || known(lastApplied) || known(recorded), sent }
}

/**
 * The permission mode of the next start when none is chosen: the last applied
 * one, else the recorded one, else Skein's default. The server decides the same
 * way (`resolveStartSettings`); nothing is sent for it.
 */
export function inheritedStartMode(
  lastApplied: string | null | undefined,
  recorded: string | null | undefined,
): string {
  const known = lastApplied ?? recorded
  return known ? startModeFromRecord(known) : DEFAULT_PERMISSION_MODE
}
