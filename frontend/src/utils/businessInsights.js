export const INSIGHT_FOCUSES={overview:'Overall priorities',sales:'Sales and follow-ups',inventory:'Inventory',orders:'Order fulfillment',support:'Customer support'}
const known={
  overdue_orders:'orders',out_of_stock:'inventory',urgent_tickets:'support',escalated_tickets:'support',
  pending_followups:'sales',draft_quotes:'sales',low_stock:'inventory',active_tickets:'support',
  qualified_leads:'sales',shipped_orders:'orders',approved_quotes:'sales',closed_tickets:'support',
  sales_leads:'sales',total_orders:'orders',active_products:'inventory',
}
function need(ok){if(!ok)throw new Error('Invalid business insights response')}
function text(value,max){need(typeof value==='string'&&value.trim()&&value.length<=max);return value}
export function parseBusinessInsights(data,focus){
  need(data&&Object.hasOwn(INSIGHT_FOCUSES,focus)&&data.focus===focus&&['local_ai','rules_fallback'].includes(data.source))
  need(typeof data.as_of==='string'&&Number.isFinite(Date.parse(data.as_of))&&/(Z|[+-]\d\d:\d\d)$/.test(data.as_of))
  need(Array.isArray(data.cards)&&data.cards.length>=1&&data.cards.length<=4)
  const cards=data.cards.map(c=>{
    need(c&&Object.hasOwn(known,c.id)&&known[c.id]===c.category&&(focus==='overview'||focus===c.category))
    need(Number.isSafeInteger(c.count)&&c.count>=0)
    return {id:c.id,category:c.category,label:text(c.label,100),count:c.count,action:text(c.action,300)}
  })
  need(new Set(cards.map(c=>c.id)).size===cards.length)
  return {source:data.source,focus,as_of:data.as_of,cards}
}
