const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
const role = 'nexus_crm_quote_approver'
const decisions = ['approved', 'rejected']
export function decisionPayload(id, decision, reason) {
  const trimmed = typeof reason === 'string' ? reason.trim() : ''
  if (typeof id !== 'string' || !uuid.test(id) || !decisions.includes(decision) ||
      !trimmed || Array.from(trimmed).length > 500 || trimmed.includes('\0')) throw new Error('Invalid decision')
  return Object.freeze({ quotationId: id, decision, reason: trimmed })
}
function parseRow(row) {
  if (!row || typeof row.id !== 'string' || !uuid.test(row.id)) throw new Error('Invalid quotation')
  const {id,status,decision_reason,decided_at,decided_by} = row
  if (status === 'draft') {
    if (decision_reason !== null || decided_at !== null || decided_by !== null) throw new Error('Invalid draft')
  } else if (!decisions.includes(status) || typeof decision_reason !== 'string' || !decision_reason.trim() ||
    Array.from(decision_reason).length > 500 || decided_by !== role || typeof decided_at !== 'string' ||
    !/(Z|[+-]\d\d:\d\d)$/.test(decided_at) || !Number.isFinite(Date.parse(decided_at))) throw new Error('Invalid history')
  return {id,status,decision_reason,decided_at,decided_by}
}
export function parseDecisionList(data) {
  if (!data || !Array.isArray(data.quotations)) throw new Error('Invalid decision list')
  const rows = data.quotations.map(parseRow)
  if (new Set(rows.map(r=>r.id)).size !== rows.length) throw new Error('Duplicate quote')
  return rows
}
export function parseDecisionConfirmation(data, payload) {
  if (!data || !['decided','already_decided'].includes(data.status)) throw new Error('Unconfirmed decision')
  const r = parseRow(data.quotation)
  if (r.id !== payload.quotationId || r.status !== payload.decision || r.decision_reason !== payload.reason) throw new Error('Mismatched decision')
  return {status:data.status,quotation:r}
}
