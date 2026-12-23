import { MAX_MESSAGE_CHARS } from '../config/constants'

/**
 * Count characters the way Python does (Unicode code points).
 *
 * JavaScript's string.length counts UTF-16 code units, so an emoji such as
 * "😀" has length 2 in JS but length 1 in Python. The FastAPI backend counts
 * in Python, so we count the same way to avoid disagreeing with it.
 */
export function countChars(text) {
  return Array.from(text).length
}

/**
 * Validate a chat message before it is sent.
 * Returns { ok: true, text, length } or { ok: false, error }.
 * Leading/trailing whitespace is trimmed first.
 */
export function validateMessage(raw) {
  const text = typeof raw === 'string' ? raw.trim() : ''

  if (!text) {
    return { ok: false, error: 'Type a message before sending.' }
  }

  const length = countChars(text)
  if (length > MAX_MESSAGE_CHARS) {
    return {
      ok: false,
      error: `Message is too long (${length.toLocaleString()} of ${MAX_MESSAGE_CHARS.toLocaleString()} characters). Please shorten it.`,
    }
  }

  return { ok: true, text, length }
}
