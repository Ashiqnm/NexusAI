BEGIN;
SELECT set_config('nexus.test_quote',(SELECT id::text FROM public.quotations WHERE crm_demo_created AND status='approved' LIMIT 1),true);
SELECT set_config('nexus.test_rejected',(SELECT id::text FROM public.quotations WHERE crm_demo_created AND status='rejected' LIMIT 1),true);
SELECT set_config('nexus.test_legacy',(SELECT id::text FROM public.follow_ups WHERE NOT crm_demo_created LIMIT 1),true);
GRANT nexus_crm_followup_writer TO postgres WITH SET TRUE, INHERIT FALSE;
SET LOCAL ROLE nexus_crm_followup_writer;
PREPARE followup_test(text,uuid,timestamptz,text,text) AS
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

SAVEPOINT before_schedule;
DO $$
DECLARE a record; b record; c record; target uuid:=current_setting('nexus.test_quote')::uuid; bad uuid:=current_setting('nexus.test_rejected')::uuid; legacy uuid:=current_setting('nexus.test_legacy')::uuid; future timestamptz:=statement_timestamp()+interval '1 day'; fid uuid;
BEGIN
 EXECUTE format('EXECUTE followup_test(%L,%L,%L,%L,%L)','list',target,future,'none','none') INTO a;
 IF a.status<>'listed' OR NOT (a.quote_ids @> jsonb_build_array(target)) OR (a.quote_ids @> jsonb_build_array(bad)) OR EXISTS(SELECT 1 FROM jsonb_array_elements(a.followups) r WHERE r->>'id'=legacy::text) THEN RAISE EXCEPTION 'List scope failed'; END IF;
 EXECUTE format('EXECUTE followup_test(%L,%L,%L,%L,%L)','schedule',bad,future,'email','none') INTO a;
 IF a.status<>'conflict' THEN RAISE EXCEPTION 'Rejected quotation accepted'; END IF;
 EXECUTE format('EXECUTE followup_test(%L,%L,%L,%L,%L)','schedule',target,statement_timestamp()-interval '1 day','email','none') INTO a;
 IF a.status<>'conflict' THEN RAISE EXCEPTION 'Past date accepted'; END IF;
 EXECUTE format('EXECUTE followup_test(%L,%L,%L,%L,%L)','schedule',target,future,'phone','none') INTO a;
 IF a.status<>'scheduled' OR a.followup->>'status'<>'pending' OR a.followup->>'quotation_id'<>target::text THEN RAISE EXCEPTION 'Schedule failed'; END IF;
 fid:=(a.followup->>'id')::uuid;
 EXECUTE format('EXECUTE followup_test(%L,%L,%L,%L,%L)','schedule',target,future,'phone','none') INTO b;
 IF b.status<>'already_scheduled' OR b.followup IS DISTINCT FROM a.followup THEN RAISE EXCEPTION 'Schedule replay failed'; END IF;
 EXECUTE format('EXECUTE followup_test(%L,%L,%L,%L,%L)','schedule',target,future,'email','none') INTO b;
 IF b.status<>'conflict' THEN RAISE EXCEPTION 'Duplicate accepted'; END IF;
 EXECUTE format('EXECUTE followup_test(%L,%L,%L,%L,%L)','resolve',legacy,future,'none','completed') INTO b;
 IF b.status<>'conflict' THEN RAISE EXCEPTION 'Legacy resolution accepted'; END IF;
 EXECUTE format('EXECUTE followup_test(%L,%L,%L,%L,%L)','resolve',fid,future,'none','completed') INTO b;
 IF b.status<>'resolved' OR b.followup->>'status'<>'completed' OR b.followup->>'completed_at' IS NULL OR b.followup->>'crm_resolved_at'<>b.followup->>'completed_at' THEN RAISE EXCEPTION 'Completion failed'; END IF;
 EXECUTE format('EXECUTE followup_test(%L,%L,%L,%L,%L)','resolve',fid,future,'none','completed') INTO c;
 IF c.status<>'already_resolved' OR c.followup IS DISTINCT FROM b.followup THEN RAISE EXCEPTION 'Completion replay failed'; END IF;
 EXECUTE format('EXECUTE followup_test(%L,%L,%L,%L,%L)','resolve',fid,future,'none','cancelled') INTO c;
 IF c.status<>'conflict' THEN RAISE EXCEPTION 'Opposite resolution accepted'; END IF;
 BEGIN
  UPDATE public.follow_ups SET channel='email' WHERE id=fid;
  RAISE EXCEPTION 'Channel modification unexpectedly allowed';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN
  PERFORM draft_message FROM public.follow_ups;
  RAISE EXCEPTION 'Unexpected draft message access';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN
  DELETE FROM public.follow_ups WHERE id=fid;
  RAISE EXCEPTION 'Delete unexpectedly allowed';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
ROLLBACK TO SAVEPOINT before_schedule;
DO $$
DECLARE a record; b record; target uuid:=current_setting('nexus.test_quote')::uuid; future timestamptz:=statement_timestamp()+interval '2 days';
BEGIN
 EXECUTE format('EXECUTE followup_test(%L,%L,%L,%L,%L)','schedule',target,future,'email','none') INTO a;
 IF a.status<>'scheduled' THEN RAISE EXCEPTION 'Second test schedule failed'; END IF;
 EXECUTE format('EXECUTE followup_test(%L,%L,%L,%L,%L)','resolve',a.followup->>'id',future,'none','cancelled') INTO b;
 IF b.status<>'resolved' OR b.followup->>'status'<>'cancelled' OR b.followup->>'completed_at' IS NOT NULL OR b.followup->>'crm_resolved_at' IS NULL THEN RAISE EXCEPTION 'Cancellation failed'; END IF;
END $$;
DEALLOCATE followup_test;
ROLLBACK;
SELECT 'Scheduling, completion, cancellation, replay, scope and write restrictions passed; rolled back' AS result;
