/**
 * Pure fuzzy scoring shared by the command palette. No React, no DOM.
 *
 * Matching is case-insensitive and ordered: every query character must appear
 * in the text from left to right (`fbr` matches `foo bar`). Literal substrings
 * always outrank scattered subsequences. Within a tier, word-prefix starts,
 * consecutive runs and early matches score higher.
 */

/** Large enough that any literal match beats any scattered subsequence. */
const LITERAL_BONUS = 1_000_000

function isWordStart(source: string, index: number): boolean {
  if (index <= 0) return true
  const previous = source[index - 1] ?? ''
  const current = source[index] ?? ''
  // Separators, spaces and path punctuation start a word.
  if (!/[A-Za-z0-9]/.test(previous)) return true
  // camelCase / PascalCase boundaries.
  return /[a-z]/.test(previous) && /[A-Z]/.test(current)
}

/**
 * Score one query against one text. Returns null when the query is not a
 * subsequence of the text. An empty query matches everything with score 0.
 */
export function fuzzyMatch(query: string, text: string): number | null {
  const needle = query.trim().toLowerCase()
  const source = text ?? ''
  const haystack = source.toLowerCase()

  if (!needle) return 0
  if (!haystack) return null

  // 1. Literal substring tier. Position and word-prefix bonuses order matches
  // inside the tier; the tier bonus keeps them above every subsequence.
  const literal = haystack.indexOf(needle)
  if (literal >= 0) {
    let score = LITERAL_BONUS + needle.length * 10
    if (literal === 0) score += 90
    else if (isWordStart(source, literal)) score += 60
    // Early is better, but cap the bonus so a long field does not dominate.
    score += Math.max(0, 50 - literal)
    return score
  }

  // 2. Scattered subsequence tier.
  let cursor = 0
  let score = 0
  let first = -1
  let previous = -2
  let run = 0

  for (let i = 0; i < needle.length; i += 1) {
    const character = needle[i]
    let found = -1
    for (let j = cursor; j < haystack.length; j += 1) {
      if (haystack[j] === character) {
        found = j
        break
      }
    }
    if (found < 0) return null

    if (first < 0) first = found
    score += 8
    if (isWordStart(source, found)) score += 20

    if (found === previous + 1) {
      run += 1
      score += 12 + run * 4
    } else {
      run = 0
      // Long gaps are worse than tight subsequences.
      if (previous >= 0) score -= Math.min(12, found - previous - 1)
    }

    previous = found
    cursor = found + 1
  }

  score += Math.max(0, 40 - first)
  return score
}
