// Reading unknown JSON: each returns the value or the stated absence.

export function toRecord(value: unknown): Record<string, unknown> | null {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return null
  return value as Record<string, unknown>
}

export function stringField(
  record: Record<string, unknown> | null | undefined,
  key: string,
): string {
  const value = record?.[key]
  return typeof value === 'string' ? value : ''
}

export function numberValue(value: unknown): number | null {
  return typeof value === 'number' && Number.isFinite(value) ? value : null
}

export function tokenCount(value: unknown): number | null {
  const number = numberValue(value)
  return number !== null && number >= 0 ? number : null
}
