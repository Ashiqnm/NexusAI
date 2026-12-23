WITH input AS (
 SELECT $1::text AS action, $2::uuid AS id, $3::text AS decision, btrim($4::text) AS reason
), changed AS (
 UPDATE public.quotations q
 SET status=i.decision, decision_reason=i.reason
 FROM input i
 WHERE i.action='decide' AND q.id=i.id AND q.status='draft'
 AND i.decision IN ('approved','rejected') AND length(i.reason) BETWEEN 1 AND 500 AND i.reason ~ '[^[:space:]]'
 RETURNING q.id,q.status,q.decision_reason,q.decided_at,q.decided_by
), matched AS (
 SELECT q.id,q.status,q.decision_reason,q.decided_at,q.decided_by
 FROM public.quotations q JOIN input i ON q.id=i.id
 WHERE i.action='decide' AND q.status=i.decision AND i.decision IN ('approved','rejected') AND q.decision_reason=i.reason
 AND q.decided_at IS NOT NULL AND q.decided_by=current_user::text
), result AS (
 SELECT * FROM changed UNION ALL SELECT * FROM matched
)
SELECT CASE WHEN i.action='list' THEN 'listed'
 WHEN EXISTS(SELECT 1 FROM changed) THEN 'decided'
 WHEN EXISTS(SELECT 1 FROM matched) THEN 'already_decided' ELSE 'conflict' END AS status,
 CASE WHEN i.action='list' THEN (
 SELECT coalesce(jsonb_agg(jsonb_build_object('id',q.id,'status',q.status,'decision_reason',q.decision_reason,
 'decided_at',q.decided_at,'decided_by',q.decided_by) ORDER BY q.decided_at DESC NULLS FIRST,q.id),'[]'::jsonb)
 FROM public.quotations q WHERE q.status IN ('draft','approved','rejected')
 ) ELSE NULL END AS quotations,
 (SELECT to_jsonb(r) FROM result r LIMIT 1) AS quotation
FROM input i;
