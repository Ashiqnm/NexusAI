// Validate development lead requests without converting money to floating point.
const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const uuid4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
export function normalizeBudget(value) {
  if (value === null || value === '') return null
  if (typeof value !== 'string' || !/^[0-9]{1,12}(?:\.[0-9]{1,2})?$/.test(value) || /\s/.test(value)) throw new Error('Enter a nonnegative budget with at most two decimal places.')
  const [whole, cents=''] = value.split('.')
  return BigInt(whole).toString() + '.' + cents.padEnd(2,'0')
}
export function buildLeadRequest(draft, requestId) {
  if (typeof requestId !== 'string' || !uuid4.test(requestId)) throw new Error('Unable to generate a valid lead request ID.')
  if (typeof draft.customerId !== 'string' || !uuid.test(draft.customerId)) throw new Error('Choose a customer.')
  if (typeof draft.sku !== 'string' || !draft.sku || draft.sku.trim() !== draft.sku || Array.from(draft.sku).length > 100 || /[\x00-\x1f]/.test(draft.sku)) throw new Error('Choose a product.')
  if (typeof draft.quantity !== 'string' || !/^\d{1,5}$/.test(draft.quantity) || Number(draft.quantity) < 1 || Number(draft.quantity) > 10000) throw new Error('Quantity must be a whole number from 1 to 10,000.')
  const budget = normalizeBudget(draft.budget)
  return Object.freeze({requestId:requestId.toLowerCase(),customerId:draft.customerId.toLowerCase(),sku:draft.sku,quantity:Number(draft.quantity),budget})
}
export function requestForAttempt(pending,draft,generateId) {
  return pending ?? buildLeadRequest(draft,generateId())
}
export function parseCreatedLead(data,expected) {
  const lead = data?.lead
  if (!['created','already_created'].includes(data?.status) || !lead ||
      lead.id !== expected.requestId || lead.customer_id !== expected.customerId ||
      lead.sku !== expected.sku || lead.quantity !== expected.quantity ||
      !Object.hasOwn(lead,'budget') || lead.budget === '' ||
      normalizeBudget(lead.budget) !== expected.budget) throw new Error('Unconfirmed lead creation')
  return {status:data.status, lead:{id:lead.id,customerId:lead.customer_id,sku:lead.sku,quantity:lead.quantity,budget:expected.budget}}
}
