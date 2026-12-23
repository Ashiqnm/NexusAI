// Money is represented as exact cents; percentages are hundredths of one percent.
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const uuid4=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const allowedStatuses=new Set(['new','interested','qualified','proposal_sent'])
export function decimalCents(value,max=99999999999999n) {
  if(typeof value!=='string'||!/^[0-9]{1,12}(?:\.[0-9]{1,2})?$/.test(value)||/\s/.test(value)) throw new Error('Enter a nonnegative decimal with at most two decimal places.')
  const [whole,cents='']=value.split('.')
  const number=BigInt(whole)*100n+BigInt(cents.padEnd(2,'0'))
  if(number>max) throw new Error('Amount is above the permitted maximum.')
  return number
}
export function centsText(n) {return (n/100n).toString()+'.'+(n%100n).toString().padStart(2,'0')}
export function calculateAmounts(quantity,price,discount,gst) {
  if(!Number.isSafeInteger(quantity)||quantity<1||quantity>10000) throw new Error('Quantity must be a whole number from 1 to 10,000.')
  const base=BigInt(quantity)*decimalCents(price,10000000n)
  const roundPercent=(amount,percent)=>(amount*decimalCents(percent,10000n)+5000n)/10000n
  const discountAmount=roundPercent(base,discount)
  const subtotal=base-discountAmount
  const gstAmount=roundPercent(subtotal,gst)
  return Object.fromEntries(Object.entries({base_amount:base,discount_amount:discountAmount,subtotal,gst_amount:gstAmount,final_total:subtotal+gstAmount}).map(([key,value])=>[key,centsText(value)]))
}
export function eligibleQuoteLeads(leads,products) {
  const bySku=new Map(products.map(p=>[p.sku,p]))
  return leads.flatMap(l=>{
    const p=bySku.get(l.sku)
    if(!p||!allowedStatuses.has(l.status)||typeof l.id!=='string'||!uuid.test(l.id)||!Number.isSafeInteger(l.quantity)||l.quantity<1||l.quantity>10000) return []
    try {
      const unitPrice=centsText(decimalCents(p.price,10000000n))
      return [{leadId:l.id,quantity:l.quantity,unitPrice,label:`${l.company||'Customer'} · ${p.name} · ${l.quantity} units · ${l.id.slice(0,8)}`}]
    } catch {return []}
  })
}
export function buildQuoteRequest(draft,requestId) {
  if(typeof requestId!=='string'||!uuid4.test(requestId)) throw new Error('Unable to generate a valid quotation request ID.')
  const s=draft.selection
  if(!s||typeof s.leadId!=='string'||!uuid.test(s.leadId)) throw new Error('Choose an eligible sales lead.')
  const unitPrice=centsText(decimalCents(s.unitPrice,10000000n))
  const discountPercent=centsText(decimalCents(draft.discountPercent,10000n))
  const gstPercent=centsText(decimalCents(draft.gstPercent,10000n))
  calculateAmounts(s.quantity,unitPrice,discountPercent,gstPercent)
  return Object.freeze({requestId:requestId.toLowerCase(),leadId:s.leadId.toLowerCase(),quantity:s.quantity,unitPrice,discountPercent,gstPercent})
}
export function requestForAttempt(pending,draft,generateId) {return pending??buildQuoteRequest(draft,generateId())}
export function parseCreatedQuote(data,expected) {
  const q=data?.quotation
  if(!['created','already_created'].includes(data?.status)||!q||q.id!==expected.requestId||q.lead_id!==expected.leadId||q.quantity!==expected.quantity||q.status!=='draft') throw new Error('Unconfirmed quotation')
  const amounts={unit_price:expected.unitPrice,discount_percent:expected.discountPercent,gst_percent:expected.gstPercent,...calculateAmounts(expected.quantity,expected.unitPrice,expected.discountPercent,expected.gstPercent)}
  for(const [key,value] of Object.entries(amounts)) if(centsText(decimalCents(q[key]))!==value) throw new Error('Quotation amounts do not match')
  return {status:data.status,quotation:{id:q.id,leadId:q.lead_id,quantity:q.quantity,status:q.status,...amounts}}
}
