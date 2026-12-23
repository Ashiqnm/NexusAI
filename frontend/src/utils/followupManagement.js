const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/
const terminal=['completed','cancelled']
const channels=['email','phone','other']
const role='nexus_crm_followup_writer'
const validId=v=>typeof v==='string'&&uuid.test(v)
const instant=v=>typeof v==='string'&&/(Z|[+-]\d\d:\d\d)$/.test(v)&&Number.isFinite(Date.parse(v))
export function schedulePayload(id,local,channel,now=Date.now()) {
  if(!validId(id)||!channels.includes(channel)||typeof local!=='string'||!/^\d{4}-\d\d-\d\dT\d\d:\d\d$/.test(local))throw new Error('Invalid schedule')
  const d=new Date(local)
  if(!Number.isFinite(d.getTime())||d.getTime()<=now||d.getTime()>now+365*86400000)throw new Error('Choose a future time within 365 days')
  const pad=n=>String(n).padStart(2,'0')
  const roundtrip=d.getFullYear()+'-'+pad(d.getMonth()+1)+'-'+pad(d.getDate())+'T'+pad(d.getHours())+':'+pad(d.getMinutes())
  if(roundtrip!==local)throw new Error('Invalid local date/time')
  return Object.freeze({quotationId:id,scheduledAt:d.toISOString(),channel})
}
export function resolvePayload(id,outcome) {
  if(!validId(id)||!terminal.includes(outcome))throw new Error('Invalid resolution')
  return Object.freeze({followupId:id,outcome})
}
function row(r) {
  if(!r||![r.id,r.lead_id,r.quotation_id].every(validId)||!instant(r.scheduled_at)||!channels.includes(r.channel))throw new Error('Invalid follow-up')
  const {id,lead_id,quotation_id,scheduled_at,channel,status,completed_at,crm_resolved_at,crm_resolved_by}=r
  if(status==='pending') {
    if([completed_at,crm_resolved_at,crm_resolved_by].some(v=>v!==null))throw new Error('Invalid pending task')
  } else if(!terminal.includes(status)||!instant(crm_resolved_at)||crm_resolved_by!==role||
    (status==='completed'&&(!instant(completed_at)||Date.parse(completed_at)!==Date.parse(crm_resolved_at)))||
    (status==='cancelled'&&completed_at!==null))throw new Error('Invalid resolution history')
  return {id,lead_id,quotation_id,scheduled_at,channel,status,completed_at,crm_resolved_at,crm_resolved_by}
}
export function parseFollowupList(data) {
  if(!data||!Array.isArray(data.quote_ids)||!Array.isArray(data.followups)||!data.quote_ids.every(validId)||new Set(data.quote_ids).size!==data.quote_ids.length)throw new Error('Invalid list')
  const followups=data.followups.map(row)
  if(new Set(followups.map(r=>r.id)).size!==followups.length||new Set(followups.map(r=>r.quotation_id)).size!==followups.length||followups.some(r=>!data.quote_ids.includes(r.quotation_id)))throw new Error('Invalid list scope')
  return {quote_ids:[...data.quote_ids],followups}
}
export function eligibleFollowupQuotes(snapshot,list) {
  const used=new Set([...snapshot.followups.map(f=>f.quotationId),...list.followups.map(f=>f.quotation_id)])
  const approved=new Set(list.quote_ids)
  return snapshot.quotations.filter(q=>q.status==='approved'&&approved.has(q.id)&&!used.has(q.id))
}
export function parseScheduleConfirmation(data,payload) {
  if(!data||!['scheduled','already_scheduled'].includes(data.status))throw new Error('Unconfirmed schedule')
  const f=row(data.followup)
  if(f.quotation_id!==payload.quotationId||f.channel!==payload.channel||Date.parse(f.scheduled_at)!==Date.parse(payload.scheduledAt)||(data.status==='scheduled'&&f.status!=='pending'))throw new Error('Mismatched schedule')
  return {status:data.status,followup:f}
}
export function parseResolveConfirmation(data,payload) {
  if(!data||!['resolved','already_resolved'].includes(data.status))throw new Error('Unconfirmed resolution')
  const f=row(data.followup)
  if(f.id!==payload.followupId||f.status!==payload.outcome)throw new Error('Mismatched resolution')
  return {status:data.status,followup:f}
}
