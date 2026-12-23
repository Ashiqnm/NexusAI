BEGIN;
GRANT nexus_support_ticket_manager TO postgres WITH SET TRUE, INHERIT FALSE;
SET LOCAL ROLE nexus_support_ticket_manager;
PREPARE lifecycle_test(text) AS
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
DO $test$
DECLARE tid uuid; req uuid:=gen_random_uuid(); p jsonb; r record; s text; n int;
BEGIN
 SELECT id INTO tid FROM nexus_support.tickets WHERE status='open' LIMIT 1;
 IF tid IS NULL THEN RAISE EXCEPTION 'An open demo ticket is required for this rollback-only test'; END IF;
 BEGIN
  UPDATE nexus_support.tickets SET status='resolved' WHERE id=tid;
  RAISE EXCEPTION 'Direct update incorrectly permitted';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 p:=jsonb_build_object('action','transition','request_id',req,'ticket_id',tid,'from_status','open','to_status','in_progress','reason','Rollback test');
 EXECUTE format('EXECUTE lifecycle_test(%L)',encode(convert_to(p::text,'UTF8'),'base64')) INTO r;
 IF r.status<>'changed' THEN RAISE EXCEPTION 'Initial transition failed: %',r.status; END IF;
 SELECT status INTO s FROM nexus_support.tickets WHERE id=tid;
 IF s<>'in_progress' THEN RAISE EXCEPTION 'Ticket did not change'; END IF;
 EXECUTE format('EXECUTE lifecycle_test(%L)',encode(convert_to(p::text,'UTF8'),'base64')) INTO r;
 IF r.status<>'already_changed' THEN RAISE EXCEPTION 'Retry failed'; END IF;
 EXECUTE format('EXECUTE lifecycle_test(%L)',encode(convert_to((p||'{"reason":"Different"}')::text,'UTF8'),'base64')) INTO r;
 IF r.status<>'conflict' THEN RAISE EXCEPTION 'Changed payload accepted'; END IF;
 EXECUTE format('EXECUTE lifecycle_test(%L)',encode(convert_to((p||jsonb_build_object('request_id',gen_random_uuid(),'to_status','escalated'))::text,'UTF8'),'base64')) INTO r;
 IF r.status<>'conflict' THEN RAISE EXCEPTION 'Stale status accepted'; END IF;
 EXECUTE format('EXECUTE lifecycle_test(%L)',encode(convert_to((p||jsonb_build_object('request_id',gen_random_uuid(),'from_status','in_progress','to_status','closed'))::text,'UTF8'),'base64')) INTO r;
 IF r.status<>'conflict' THEN RAISE EXCEPTION 'Invalid transition accepted'; END IF;
 FOR s IN SELECT unnest(ARRAY['escalated','resolved','closed']) LOOP
  p:=jsonb_build_object('action','transition','request_id',gen_random_uuid(),'ticket_id',tid,'from_status',(SELECT status FROM nexus_support.tickets WHERE id=tid),'to_status',s,'reason','Rollback test');
  EXECUTE format('EXECUTE lifecycle_test(%L)',encode(convert_to(p::text,'UTF8'),'base64')) INTO r;
  IF r.status<>'changed' THEN RAISE EXCEPTION 'Transition to % failed',s; END IF;
 END LOOP;
 SELECT status INTO s FROM nexus_support.tickets WHERE id=tid;
 IF s<>'closed' THEN RAISE EXCEPTION 'Closure failed'; END IF;
 SELECT count(*) INTO n FROM nexus_support.ticket_status_events WHERE ticket_id=tid;
 IF n<>4 THEN RAISE EXCEPTION 'Expected 4 audit events, got %',n; END IF;
 BEGIN
  UPDATE nexus_support.ticket_status_events SET reason='altered' WHERE ticket_id=tid;
  RAISE EXCEPTION 'History update incorrectly permitted';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN
  DELETE FROM nexus_support.ticket_status_events WHERE ticket_id=tid;
  RAISE EXCEPTION 'History removal incorrectly permitted';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 EXECUTE format('EXECUTE lifecycle_test(%L)',encode(convert_to('{"action":"list"}','UTF8'),'base64')) INTO r;
 IF r.status<>'listed' OR NOT (r.tickets @> jsonb_build_array(jsonb_build_object('id',tid,'status','closed'))) THEN RAISE EXCEPTION 'List failed'; END IF;
END
$test$;
DEALLOCATE lifecycle_test;
ROLLBACK;
SELECT 'Ticket lifecycle rollback tests passed' AS result;
