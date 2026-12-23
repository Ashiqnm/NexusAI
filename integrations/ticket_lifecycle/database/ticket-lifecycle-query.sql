WITH input AS (
 SELECT convert_from(decode($1::text,'base64'),'UTF8')::jsonb p
), incoming AS (
 SELECT (p->>'request_id')::uuid request_id,(p->>'ticket_id')::uuid ticket_id,
 p->>'from_status' from_status,p->>'to_status' to_status,p->>'reason' reason
 FROM input WHERE p->>'action'='transition' AND length(btrim(p->>'reason')) BETWEEN 1 AND 500
 AND ((p->>'from_status'='open' AND p->>'to_status' IN ('in_progress','escalated')) OR
 (p->>'from_status'='in_progress' AND p->>'to_status' IN ('escalated','resolved')) OR
 (p->>'from_status'='escalated' AND p->>'to_status' IN ('in_progress','resolved')) OR
 (p->>'from_status'='resolved' AND p->>'to_status' IN ('in_progress','closed')))
), inserted AS (
 INSERT INTO nexus_support.ticket_status_events(request_id,ticket_id,from_status,to_status,reason)
 SELECT i.request_id,i.ticket_id,i.from_status,i.to_status,i.reason
 FROM incoming i JOIN nexus_support.tickets t ON t.id=i.ticket_id AND t.status=i.from_status
 WHERE NOT EXISTS(SELECT 1 FROM nexus_support.ticket_status_events e WHERE e.request_id=i.request_id)
 RETURNING request_id,ticket_id,from_status,to_status,reason,changed_at,changed_by
), matched AS (
 SELECT e.request_id,e.ticket_id,e.from_status,e.to_status,e.reason,e.changed_at,e.changed_by
 FROM incoming i JOIN nexus_support.ticket_status_events e ON e.request_id=i.request_id
 WHERE e.ticket_id=i.ticket_id AND e.from_status=i.from_status AND e.to_status=i.to_status AND e.reason=i.reason
), confirmed AS (
 SELECT * FROM inserted UNION ALL SELECT * FROM matched
)
SELECT CASE WHEN p->>'action'='list' THEN 'listed'
 WHEN EXISTS(SELECT 1 FROM inserted) THEN 'changed'
 WHEN EXISTS(SELECT 1 FROM matched) THEN 'already_changed'
 ELSE 'conflict' END status,
 CASE WHEN p->>'action'='list' THEN (SELECT coalesce(jsonb_agg(jsonb_build_object('id',t.id,'status',t.status) ORDER BY t.id),'[]'::jsonb) FROM nexus_support.tickets t) END tickets,
 CASE WHEN p->>'action'='list' THEN (SELECT coalesce(jsonb_agg(to_jsonb(e) ORDER BY e.changed_at DESC,e.request_id),'[]'::jsonb) FROM nexus_support.ticket_status_events e) END events,
 (SELECT to_jsonb(c) FROM confirmed c LIMIT 1) event
FROM input;
