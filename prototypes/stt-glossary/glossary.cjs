'use strict'

// Glossary helpers for the standalone dictation prototype.
//
// This module has no Electron and no sherpa dependency. It turns the user's
// one-per-line word list into sherpa pretokenized hotword lines and normalizes
// final text back to the spelling the user typed.

const MAX_TERMS = 100
const MAX_TERM_LENGTH = 40
const MAX_HOTWORD_LINES = 500
const MAX_SEGMENTATIONS_PER_WORD = 8

const CONTROL_CHARS = /[\u0000-\u001F\u007F-\u009F]/g
const CAMEL_BOUNDARY = /([\p{Ll}\p{N}])(\p{Lu})/gu
const TERM_SEPARATORS = /[\s._-]+/u

function termLength(term) {
  return Array.from(term).length
}

/**
 * Normalize raw textarea/array input into a clean, deduped term list.
 * Preserves the first spelling the user typed for each case-insensitive term.
 *
 * @param {string|string[]} input
 * @returns {string[]}
 */
function parseTerms(input) {
  const lines = []
  if (typeof input === 'string') {
    lines.push(...input.split(/\r?\n/))
  } else if (Array.isArray(input)) {
    for (const item of input) {
      if (typeof item !== 'string') continue
      lines.push(...item.split(/\r?\n/))
    }
  }

  const terms = []
  const seen = new Set()
  for (const line of lines) {
    const term = line.replace(CONTROL_CHARS, '').trim()
    if (!term) continue
    if (termLength(term) > MAX_TERM_LENGTH) continue
    const key = term.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    terms.push(term)
    if (terms.length >= MAX_TERMS) break
  }
  return terms
}

/**
 * Read a sherpa tokens.txt file into a token set.
 * Each line is `<token> <id>`; the token itself may contain spaces.
 *
 * @param {string} tokensPath
 * @returns {Set<string>}
 */
function readTokens(tokensPath) {
  // Required lazily so this module stays usable in a plain browser bundle.
  const fs = require('node:fs')
  const raw = fs.readFileSync(tokensPath, 'utf8')
  const tokens = new Set()
  for (const rawLine of raw.split(/\r?\n/)) {
    const line = rawLine.replace(/^\uFEFF/, '')
    if (!line) continue
    const splitAt = line.lastIndexOf(' ')
    if (splitAt <= 0) continue
    const token = line.slice(0, splitAt)
    if (!token) continue
    if (token === '<blk>' || token === '<sos/eos>' || token === '<unk>') continue
    tokens.add(token)
  }
  return tokens
}

/** Split a term into the pieces a speaker would naturally separate. */
function splitTerm(term) {
  return term
    .replace(CAMEL_BOUNDARY, '$1 $2')
    .split(TERM_SEPARATORS)
    .filter(Boolean)
}

function forbiddenToken(token) {
  return (
    !token ||
    token.startsWith(':') ||
    token.startsWith('#') ||
    token.startsWith('@') ||
    (token.startsWith('<') && token.endsWith('>'))
  )
}

/**
 * Enumerate tokenizations for one word. The first token carries the word
 * boundary marker U+2581; later tokens are ordinary in-vocabulary pieces.
 *
 * Greedy-longest and per-character spellings are always tried first, then a
 * memoized recursive enumeration fills up to MAX_SEGMENTATIONS_PER_WORD.
 *
 * @param {string} word
 * @param {Set<string>} table
 * @param {string[]} firstTokens tokens that start with U+2581, longest first
 * @param {string[]} plainTokens tokens without U+2581, longest first
 * @returns {string[]} space-separated token lines
 */
function segmentWord(word, table, firstTokens, plainTokens) {
  if (!word) return []
  const results = []
  const seen = new Set()
  const add = (pieces) => {
    if (pieces.length === 0) return
    const line = pieces.join(' ')
    if (seen.has(line)) return
    seen.add(line)
    results.push(line)
  }

  const chars = Array.from(word)

  // Per-character spelling. Prefer a single `▁x` piece; fall back to the bare
  // boundary token when the model has no `▁x` token (e.g. lowercase m).
  const perChar = []
  let perCharOk = true
  for (let index = 0; index < chars.length; index += 1) {
    const char = chars[index]
    if (index === 0) {
      const bound = '▁' + char
      if (table.has(bound) && !forbiddenToken(bound)) {
        perChar.push(bound)
      } else if (
        table.has('▁') &&
        !forbiddenToken('▁') &&
        table.has(char) &&
        !forbiddenToken(char)
      ) {
        perChar.push('▁', char)
      } else {
        perCharOk = false
        break
      }
    } else if (table.has(char) && !forbiddenToken(char)) {
      perChar.push(char)
    } else {
      perCharOk = false
      break
    }
  }
  if (perCharOk) add(perChar)

  // Greedy-longest spelling.
  let firstPiece = null
  for (const token of firstTokens) {
    const suffix = token.slice(1)
    if (!suffix) continue
    if (word.startsWith(suffix)) {
      firstPiece = token
      break
    }
  }
  let greedyRest = word
  const greedyPieces = []
  if (firstPiece) {
    greedyPieces.push(firstPiece)
    greedyRest = word.slice(firstPiece.slice(1).length)
  } else if (table.has('▁')) {
    greedyPieces.push('▁')
  } else {
    greedyRest = null
  }
  if (greedyRest !== null) {
    let ok = true
    let rest = greedyRest
    while (rest) {
      let picked = null
      for (const token of plainTokens) {
        if (rest.startsWith(token)) {
          picked = token
          break
        }
      }
      if (!picked) {
        ok = false
        break
      }
      greedyPieces.push(picked)
      rest = rest.slice(picked.length)
    }
    if (ok && greedyPieces.length > 0) add(greedyPieces)
  }

  // Memoized enumeration of every plain-piece segmentation of a suffix.
  const memo = new Map()
  const segmentRest = (position) => {
    if (memo.has(position)) return memo.get(position)
    const tails = []
    if (position === word.length) {
      tails.push([])
    } else {
      for (const token of plainTokens) {
        if (!word.startsWith(token, position)) continue
        for (const tail of segmentRest(position + token.length)) {
          tails.push([token, ...tail])
          if (tails.length >= MAX_SEGMENTATIONS_PER_WORD) break
        }
        if (tails.length >= MAX_SEGMENTATIONS_PER_WORD) break
      }
    }
    memo.set(position, tails)
    return tails
  }

  for (const token of firstTokens) {
    if (results.length >= MAX_SEGMENTATIONS_PER_WORD) break
    const suffix = token.slice(1)
    if (suffix && !word.startsWith(suffix)) continue
    const restStart = suffix.length
    if (restStart > word.length) continue
    for (const tail of segmentRest(restStart)) {
      add([token, ...tail])
      if (results.length >= MAX_SEGMENTATIONS_PER_WORD) break
    }
  }

  return results.slice(0, MAX_SEGMENTATIONS_PER_WORD)
}

/**
 * Build sherpa's in-memory, pretokenized hotword buffer.
 *
 * Every non-empty line begins with U+2581 and contains only tokens that exist
 * in the model's tokens.txt. No `modelingUnit`/bpe.vocab path is used.
 *
 * @param {string[]|string} terms
 * @param {Set<string>|string[]} table
 * @returns {string} newline-separated lines, or '' when nothing is usable
 */
function buildHotwords(terms, table) {
  const termList = parseTerms(terms)
  if (termList.length === 0) return ''
  const tokenTable = table instanceof Set ? table : new Set(table || [])
  if (tokenTable.size === 0) return ''

  const firstTokens = []
  const plainTokens = []
  for (const token of tokenTable) {
    if (forbiddenToken(token) || !token) continue
    if (token.startsWith('▁')) firstTokens.push(token)
    else if (!token.includes('▁')) plainTokens.push(token)
  }
  const longestFirst = (a, b) => b.length - a.length || (a < b ? -1 : a > b ? 1 : 0)
  firstTokens.sort(longestFirst)
  plainTokens.sort(longestFirst)

  const lines = []
  const seenLines = new Set()

  for (const term of termList) {
    if (lines.length >= MAX_HOTWORD_LINES) break
    const spellings = new Set([term, term.toLowerCase()])

    for (const spelling of spellings) {
      const words = splitTerm(spelling)
      if (words.length === 0) continue

      // Per-word candidates, greedy/per-character first.
      const perWord = []
      let usable = true
      for (const word of words) {
        const segmentations = segmentWord(word, tokenTable, firstTokens, plainTokens)
        if (segmentations.length === 0) {
          usable = false
          break
        }
        perWord.push(segmentations)
      }
      if (!usable) continue

      // Cartesian product, capped. Greedy and per-character spellings are
      // already first in each word's candidate list.
      let combinations = ['']
      for (const segmentations of perWord) {
        const next = []
        for (const prefix of combinations) {
          for (const segmentation of segmentations) {
            next.push(prefix ? prefix + ' ' + segmentation : segmentation)
            if (next.length >= MAX_HOTWORD_LINES) break
          }
          if (next.length >= MAX_HOTWORD_LINES) break
        }
        combinations = next
      }

      for (const line of combinations) {
        if (seenLines.has(line)) continue
        seenLines.add(line)
        lines.push(line)
        if (lines.length >= MAX_HOTWORD_LINES) break
      }
      if (lines.length >= MAX_HOTWORD_LINES) break
    }
  }

  return lines.join('\n')
}

function escapeRegExp(value) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
}

function termPattern(term) {
  const parts = splitTerm(term)
  if (parts.length === 0) return ''
  return parts.map(escapeRegExp).join('[\\s._-]?')
}

/**
 * Replace case-insensitive occurrences of the glossary terms with their
 * canonical spelling. Handles common split forms (camelCase, whitespace,
 * hyphen, underscore, dot) but never replaces inside a larger word.
 *
 * @param {string} text
 * @param {string[]|string} terms
 * @returns {string}
 */
function normalizeText(text, terms) {
  if (typeof text !== 'string' || text === '') return text
  const termList = parseTerms(terms)
  if (termList.length === 0) return text

  // Longest term first so "WebSocket" wins over a shorter overlapping term.
  const ordered = [...termList].sort(
    (a, b) => termLength(b) - termLength(a) || a.localeCompare(b),
  )

  const alternatives = []
  const canonicals = []
  for (const term of ordered) {
    const pattern = termPattern(term)
    if (!pattern) continue
    alternatives.push('(' + pattern + ')')
    canonicals.push(term)
  }
  if (alternatives.length === 0) return text

  const re = new RegExp(
    '(?<![\\p{L}\\p{N}_])(?:' +
      alternatives.join('|') +
      ')(?![\\p{L}\\p{N}_])',
    'giu',
  )

  return text.replace(re, (...args) => {
    const captures = args.slice(1, 1 + canonicals.length)
    const index = captures.findIndex((value) => value !== undefined)
    return index >= 0 ? canonicals[index] : args[0]
  })
}

module.exports = {
  MAX_HOTWORD_LINES,
  MAX_SEGMENTATIONS_PER_WORD,
  MAX_TERM_LENGTH,
  MAX_TERMS,
  buildHotwords,
  normalizeText,
  parseTerms,
  readTokens,
  splitTerm,
}
