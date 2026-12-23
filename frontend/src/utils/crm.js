// Validate the explicit read-only CRM contract, including actual nulls.
// Unknown fields (including any accidental extra personal fields) are not retained.
const record = (v) => v !== null && typeof v === 'object' && !Array.isArray(v)
function requiredText(v) {
  if (typeof v !== 'string' || !v.trim()) throw new Error('Invalid CRM text')
  return v
}
function nullableText(v) { return v === null ? null : requiredText(v) }
function date(v) {
  if (!Number.isFinite(Date.parse(requiredText(v)))) throw new Error('Invalid CRM date')
  return v
}
function nullableDate(v) { return v === null ? null : date(v) }
function integer(v) {
  if (!Number.isSafeInteger(v) || v < 0) throw new Error('Invalid CRM integer')
  return v
}
function nullableInteger(v) { return v === null ? null : integer(v) }
function decimal(v) {
  if (typeof v !== 'string' || !/^\d+(?:\.\d+)?$/.test(v)) throw new Error('Invalid CRM decimal')
  return v
}
function nullableDecimal(v) { return v === null ? null : decimal(v) }
function rows(list, idKey, mapper) {
  if (!Array.isArray(list)) throw new Error('Invalid CRM list')
  const ids = new Set()
  return list.map(row => {
    if (!record(row)) throw new Error('Invalid CRM record')
    const id = requiredText(row[idKey])
    if (ids.has(id)) throw new Error('Duplicate CRM ID')
    ids.add(id)
    return { id, ...mapper(row) }
  })
}

export function parseCRM(data) {
  const c = data?.crm
  if (data?.status !== 'success' || !record(c)) throw new Error('Invalid CRM snapshot')
  return {
    asOf: date(c.as_of),
    scope: requiredText(c.scope),
    customers: rows(c.customers, 'customer_id', r => ({
      name: nullableText(r.full_name), company: nullableText(r.company_name),
    })),
    leads: rows(c.leads, 'lead_id', r => ({
      customerId: requiredText(r.customer_id), company: nullableText(r.company_name),
      sku: nullableText(r.sku), product: nullableText(r.product_name),
      quantity: nullableInteger(r.quantity), budget: nullableDecimal(r.budget),
      score: nullableInteger(r.lead_score), status: requiredText(r.status), createdAt: date(r.created_at),
    })),
    quotations: rows(c.quotations, 'quotation_id', r => ({
      leadId: requiredText(r.lead_id), company: nullableText(r.company_name),
      product: nullableText(r.product_name), quantity: integer(r.quantity),
      discount: nullableDecimal(r.discount_percent), gst: nullableDecimal(r.gst_percent),
      total: nullableDecimal(r.final_total), status: requiredText(r.status),
      createdAt: date(r.created_at), decidedAt: nullableDate(r.decided_at),
    })),
    followups: rows(c.followups, 'followup_id', r => ({
      leadId: requiredText(r.lead_id), quotationId: nullableText(r.quotation_id),
      company: nullableText(r.company_name), channel: requiredText(r.channel),
      status: requiredText(r.status), scheduledAt: nullableDate(r.scheduled_at),
      completedAt: nullableDate(r.completed_at), createdAt: date(r.created_at),
    })),
  }
}

export function statusesOf(rows) {
  return [...new Set(rows.map(r => r.status).filter(Boolean))].sort((a,b) => a.localeCompare(b))
}
export function statusCounts(rows) {
  const counts = new Map()
  for (const row of rows) {
    if (row.status) counts.set(row.status, (counts.get(row.status) || 0) + 1)
  }
  return [...counts].sort(([a], [b]) => a.localeCompare(b))
}
export function selectCRM(rows, {query = '', status = ''} = {}) {
  const term = query.trim().toLowerCase()
  return rows.filter(row => (!status || row.status === status) &&
    (!term || [row.id, row.name, row.company, row.product, row.sku, row.channel, row.status,
      row.customerId, row.leadId, row.quotationId].some(value =>
      typeof value === 'string' && value.toLowerCase().includes(term))))
}
export function customerActivity(snapshot) {
  const byCustomer = new Map(snapshot.customers.map(c => [c.id, {leads: 0, quotations: 0, followups: 0}]))
  const byLead = new Map(snapshot.leads.map(l => [l.id, l.customerId]))
  for (const lead of snapshot.leads) {
    const activity = byCustomer.get(lead.customerId)
    if (activity) activity.leads++
  }
  for (const quote of snapshot.quotations) {
    const activity = byCustomer.get(byLead.get(quote.leadId))
    if (activity) activity.quotations++
  }
  for (const followup of snapshot.followups) {
    const activity = byCustomer.get(byLead.get(followup.leadId))
    if (activity) activity.followups++
  }
  return byCustomer
}
export function displayDecimal(value, locale) {
  if (value === null) return '—'
  // Group the integer portion without converting the database decimal to a float.
  const [whole, fraction] = value.split('.')
  const grouped = new Intl.NumberFormat(locale, {maximumFractionDigits: 0}).format(BigInt(whole))
  const separator = new Intl.NumberFormat(locale).formatToParts(1.1).find(p => p.type === 'decimal')?.value || '.'
  return grouped + (fraction === undefined ? '' : separator + fraction)
}
