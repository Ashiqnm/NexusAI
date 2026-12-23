/**
 * Generate a random UUID (v4).
 *
 * We use crypto.randomUUID() as requested. That function only exists in
 * "secure contexts": https:// pages and http://localhost. If you open the dev
 * server from a phone using a LAN address like http://192.168.1.20:5173, the
 * context is NOT secure and crypto.randomUUID is undefined. The fallback below
 * builds the same kind of UUID from crypto.getRandomValues, which works
 * everywhere.
 *
 * Remember: a session ID only groups messages into one conversation. It is
 * NOT a password or an authentication token.
 */
export function generateId() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID()
  }

  const bytes = crypto.getRandomValues(new Uint8Array(16))
  bytes[6] = (bytes[6] & 0x0f) | 0x40 // version 4
  bytes[8] = (bytes[8] & 0x3f) | 0x80 // RFC 4122 variant
  const hex = Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
  return [
    hex.slice(0, 8),
    hex.slice(8, 12),
    hex.slice(12, 16),
    hex.slice(16, 20),
    hex.slice(20),
  ].join('-')
}
