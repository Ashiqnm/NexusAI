WITH input AS (
 SELECT $1::text action,$2::uuid target,$3::timestamptz scheduled_at,$4::text channel,$5::text outcome
), inserted AS (
 INSERT INTO public.follow_ups(lead_id,quotation_id,scheduled_at,channel,crm_demo_created)
 SELECT q.lead_id,q.id,i.scheduled_at,i.channel,true FROM input i JOIN public.quotations q ON q.id=i.target
 WHERE i.action='schedule' AND q.status='approved' AND i.channel IN ('email','phone','other')
 AND i.scheduled_at>statement_timestamp() AND i.scheduled_at<=statement_timestamp()+interval '365 days'
 ON CONFLICT(quotation_id) DO NOTHING
 RETURNING id,lead_id,quotation_id,scheduled_at,channel,status,completed_at,crm_resolved_at,crm_resolved_by
), resolved AS (
 UPDATE public.follow_ups f SET status=i.outcome FROM input i
 WHERE i.action='resolve' AND f.id=i.target AND f.status='pending' AND i.outcome IN ('completed','cancelled')
 RETURNING f.id,f.lead_id,f.quotation_id,f.scheduled_at,f.channel,f.status,f.completed_at,f.crm_resolved_at,f.crm_resolved_by
), matched AS (
 SELECT f.id,f.lead_id,f.quotation_id,f.scheduled_at,f.channel,f.status,f.completed_at,f.crm_resolved_at,f.crm_resolved_by
 FROM public.follow_ups f CROSS JOIN input i
 WHERE (i.action='schedule' AND f.quotation_id=i.target AND f.scheduled_at=i.scheduled_at AND f.channel=i.channel)
 OR (i.action='resolve' AND f.id=i.target AND f.status=i.outcome AND i.outcome IN ('completed','cancelled') AND f.crm_resolved_at IS NOT NULL)
), result AS (
 SELECT * FROM inserted UNION ALL SELECT * FROM resolved UNION ALL SELECT * FROM matched
)
SELECT CASE WHEN i.action='list' THEN 'listed'
 WHEN EXISTS(SELECT 1 FROM inserted) THEN 'scheduled'
 WHEN EXISTS(SELECT 1 FROM resolved) THEN 'resolved'
 WHEN EXISTS(SELECT 1 FROM matched) THEN CASE WHEN i.action='schedule' THEN 'already_scheduled' ELSE 'already_resolved' END
 ELSE 'conflict' END AS status,
 CASE WHEN i.action='list' THEN (SELECT coalesce(jsonb_agg(q.id ORDER BY q.id),'[]'::jsonb) FROM public.quotations q WHERE q.status='approved') END AS quote_ids,
 CASE WHEN i.action='list' THEN (SELECT coalesce(jsonb_agg(jsonb_build_object('id',f.id,'lead_id',f.lead_id,
 'quotation_id',f.quotation_id,'scheduled_at',f.scheduled_at,'channel',f.channel,'status',f.status,'completed_at',f.completed_at,
 'crm_resolved_at',f.crm_resolved_at,'crm_resolved_by',f.crm_resolved_by) ORDER BY f.scheduled_at,f.id),'[]'::jsonb) FROM public.follow_ups f) END AS followups,
 (SELECT to_jsonb(r) FROM result r LIMIT 1) AS followup
FROM input i;
