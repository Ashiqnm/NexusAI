export const SERVICES={stock:'Sales',out_of_stock:'Sales',low_stock:'Sales',prices:'Sales',sales_summary:'Sales',order_status:'Customer Support',support_summary:'Customer Support',knowledge:'Knowledge Base',business_summary:'Business Intelligence'}
const statuses=['routed','greeting','unsupported','model_unavailable','unverified']
const sectionStatuses=['ok','no_match','clarify','unavailable']
function need(v){if(!v)throw new Error('Invalid supervisor response')}
function text(v,max,empty=false){need(typeof v==='string'&&v.length<=max&&(empty||v.trim()));return v}
export function parseSupervisor(v){
  need(v&&statuses.includes(v.status)&&Array.isArray(v.routes)&&Array.isArray(v.results))
  need(v.routes.length<=3&&new Set(v.routes).size===v.routes.length&&v.routes.every(r=>Object.hasOwn(SERVICES,r)))
  need(v.status==='routed'?(v.routes.length>0&&v.results.length===v.routes.length):(!v.routes.length&&!v.results.length))
  const results=v.results.map((r,i)=>{
    need(r&&r.route===v.routes[i]&&r.service===SERVICES[r.route]&&sectionStatuses.includes(r.status)&&Array.isArray(r.items)&&r.items.length<=20)
    need(r.as_of===null||(typeof r.as_of==='string'&&Number.isFinite(Date.parse(r.as_of))&&/(Z|[+-]\d\d:\d\d)$/.test(r.as_of)))
    need(r.status==='ok'?r.items.length>0:r.items.length===0)
    return {route:r.route,service:r.service,title:text(r.title,120),source:text(r.source,150),status:r.status,as_of:r.as_of,note:text(r.note,600,true),
      items:r.items.map(item=>({label:text(item.label,300),value:text(item.value,500),detail:text(item.detail,600,true)}))}
  })
  return {status:v.status,routes:[...v.routes],results}
}
