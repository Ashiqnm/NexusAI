// Browser-side validation is a convenience; FastAPI + database are the authority.
const uuid4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const codePoints = value => Array.from(value).length

export function buildCustomerRequest(draft, requestId) {
  if (typeof draft?.fullName !== 'string' || typeof draft?.companyName !== 'string') {
    throw new Error('Enter a customer name and optional company name.')
  }
  const fullName = draft.fullName.trim()
  const companyName = draft.companyName.trim() || null
  if (!fullName || codePoints(fullName) > 120) {
    throw new Error('Customer name must contain 1 to 120 characters.')
  }
  if (companyName !== null && codePoints(companyName) > 160) {
    throw new Error('Company name must contain at most 160 characters.')
  }
  if (typeof requestId !== 'string' || !uuid4.test(requestId)) {
    throw new Error('Unable to generate a valid customer request ID.')
  }
  return Object.freeze({ requestId: requestId.toLowerCase(), fullName, companyName })
}

// A retry always uses the original frozen request, not editable draft values.
export function requestForAttempt(pending, draft, generateId) {
  return pending ?? buildCustomerRequest(draft, generateId())
}

export function parseCreatedCustomer(data, expected) {
  if (!data || !['created','already_created'].includes(data.status)) {
    throw new Error('Unconfirmed customer creation')
  }
  const c = data.customer
  if (!c || typeof c !== 'object' || Array.isArray(c) ||
      c.id !== expected.requestId || c.full_name !== expected.fullName ||
      c.company_name !== expected.companyName) {
    throw new Error('Invalid customer confirmation')
  }
  return { status: data.status, customer: { id:c.id, name:c.full_name, company:c.company_name } }
}
