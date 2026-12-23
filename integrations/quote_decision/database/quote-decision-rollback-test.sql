BEGIN;
SELECT set_config('nexus.test_draft',(SELECT id::text FROM public.quotations WHERE crm_demo_created IS TRUE AND status='draft' ORDER BY created_at DESC LIMIT 1),true);
SELECT set_config('nexus.test_legacy',(SELECT id::text FROM public.quotations WHERE crm_demo_created IS FALSE AND status='draft' LIMIT 1),true);
GRANT nexus_crm_quote_approver TO postgres WITH SET TRUE, INHERIT FALSE;
SET LOCAL ROLE nexus_crm_quote_approver;
PREPARE crm_decision_test(text,uuid,text,text) AS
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

SAVEPOINT before_approval;
DO $$
DECLARE first_result record; replay record; conflict record; listed record; target uuid:=current_setting('nexus.test_draft')::uuid; legacy uuid:=current_setting('nexus.test_legacy')::uuid; reason text:='Rollback test, customer''s terms reviewed';
BEGIN
 EXECUTE format('EXECUTE crm_decision_test(%L,%L,%L,%L)','list',target,'none','none') INTO listed;
 IF listed.status<>'listed' OR NOT EXISTS(SELECT 1 FROM jsonb_array_elements(listed.quotations) r WHERE r->>'id'=target::text AND r->>'status'='draft') THEN RAISE EXCEPTION 'Cannot list draft'; END IF;
 IF EXISTS(SELECT 1 FROM jsonb_array_elements(listed.quotations) r WHERE r->>'id'=legacy::text) THEN RAISE EXCEPTION 'Legacy quote visible'; END IF;
 EXECUTE format('EXECUTE crm_decision_test(%L,%L,%L,%L)','decide',legacy,'approved',reason) INTO conflict;
 IF conflict.status<>'conflict' THEN RAISE EXCEPTION 'Legacy quote decision not blocked'; END IF;
 EXECUTE format('EXECUTE crm_decision_test(%L,%L,%L,%L)','decide',target,'approved','   ') INTO conflict;
 IF conflict.status<>'conflict' THEN RAISE EXCEPTION 'Blank reason accepted'; END IF;
 EXECUTE format('EXECUTE crm_decision_test(%L,%L,%L,%L)','decide',target,'approved',reason) INTO first_result;
 IF first_result.status<>'decided' OR first_result.quotation->>'status'<>'approved' OR first_result.quotation->>'decision_reason'<>reason OR first_result.quotation->>'decided_by'<>'nexus_crm_quote_approver' OR first_result.quotation->>'decided_at' IS NULL THEN RAISE EXCEPTION 'Approval failed'; END IF;
 EXECUTE format('EXECUTE crm_decision_test(%L,%L,%L,%L)','decide',target,'approved',reason) INTO replay;
 IF replay.status<>'already_decided' OR replay.quotation IS DISTINCT FROM first_result.quotation THEN RAISE EXCEPTION 'Replay changed decision'; END IF;
 EXECUTE format('EXECUTE crm_decision_test(%L,%L,%L,%L)','decide',target,'rejected',reason) INTO conflict;
 IF conflict.status<>'conflict' THEN RAISE EXCEPTION 'Opposite decision accepted'; END IF;
 EXECUTE format('EXECUTE crm_decision_test(%L,%L,%L,%L)','decide',target,'approved','other reason') INTO conflict;
 IF conflict.status<>'conflict' THEN RAISE EXCEPTION 'Changed reason accepted'; END IF;
 BEGIN
  UPDATE public.quotations SET final_total=1 WHERE id=target;
  RAISE EXCEPTION 'Total modification unexpectedly allowed';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN
  PERFORM full_name FROM public.customers;
  RAISE EXCEPTION 'Unexpected customer personal field access';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN
  DELETE FROM public.quotations WHERE id=target;
  RAISE EXCEPTION 'Deletion unexpectedly allowed';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
ROLLBACK TO SAVEPOINT before_approval;
DO $$
DECLARE r record; target uuid:=current_setting('nexus.test_draft')::uuid;
BEGIN
 EXECUTE format('EXECUTE crm_decision_test(%L,%L,%L,%L)','decide',target,'rejected','Rollback rejection test') INTO r;
 IF r.status<>'decided' OR r.quotation->>'status'<>'rejected' THEN RAISE EXCEPTION 'Rejection failed'; END IF;
END $$;
DEALLOCATE crm_decision_test;
ROLLBACK;
SELECT 'approval, rejection, replay, conflict, reason and scope checks passed; rollback complete' AS result;
