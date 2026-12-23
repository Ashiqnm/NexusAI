BEGIN;
GRANT nexus_support_reader TO postgres WITH SET TRUE, INHERIT FALSE;
GRANT nexus_ticket_writer TO postgres WITH SET TRUE, INHERIT FALSE;
SET LOCAL ROLE nexus_support_reader;
PREPARE support_orders_test AS
WITH visible AS (
 SELECT o.id,o.order_number,o.status,o.ordered_at,o.tracking_number,o.estimated_delivery,o.delivered_at,
 c.id customer_id,c.full_name customer_name,c.company_name,
 (SELECT coalesce(jsonb_agg(jsonb_build_object('product_id',p.id,'sku',p.sku,'name',p.name,'quantity',i.quantity) ORDER BY p.sku,p.id),'[]'::jsonb)
  FROM nexus_support.order_items i JOIN public.products p ON p.id=i.product_id WHERE i.order_id=o.id) items
 FROM nexus_support.orders o JOIN public.customers c ON c.id=o.customer_id
 WHERE o.is_demo
)
SELECT 'listed' status, coalesce(jsonb_agg(to_jsonb(v) ORDER BY v.ordered_at DESC,v.id),'[]'::jsonb) orders
FROM visible v;

DO $test$
DECLARE r record;
BEGIN
 EXECUTE 'EXECUTE support_orders_test' INTO r;
 IF r.status <> 'listed' OR jsonb_typeof(r.orders)<>'array' OR jsonb_array_length(r.orders)<1 THEN RAISE EXCEPTION 'Orders read failed'; END IF;
 IF EXISTS (SELECT 1 FROM jsonb_array_elements(r.orders) o WHERE NOT EXISTS (SELECT 1 FROM nexus_support.orders x WHERE x.id=(o->>'id')::uuid AND x.is_demo)) THEN RAISE EXCEPTION 'Unexpected order'; END IF;
 IF has_table_privilege(current_user,'nexus_support.orders','UPDATE') OR has_table_privilege(current_user,'nexus_support.tickets','SELECT') THEN RAISE EXCEPTION 'Unexpected reader privilege'; END IF;
END $test$;
DEALLOCATE support_orders_test;
RESET ROLE;
SET LOCAL ROLE nexus_ticket_writer;
PREPARE support_tickets_test(text) AS
WITH input AS (
 SELECT convert_from(decode($1::text,'base64'),'UTF8')::jsonb p
), incoming AS (
 SELECT (p->>'request_id')::uuid request_key,(p->>'order_id')::uuid order_id,p->>'category' category,
 p->>'priority' priority,p->>'description' description
 FROM input WHERE p->>'action'='create' AND p->>'category' IN ('delivery','damaged_product','return','refund','billing','product_issue','other')
 AND p->>'priority' IN ('low','medium','high','urgent') AND length(btrim(p->>'description')) BETWEEN 1 AND 4000
), inserted AS (
 INSERT INTO nexus_support.tickets(request_key,customer_id,order_id,category,priority,description)
 SELECT i.request_key,o.customer_id,o.id,i.category,i.priority,i.description
 FROM incoming i JOIN nexus_support.orders o ON o.id=i.order_id AND o.is_demo
 ON CONFLICT(request_key) DO NOTHING
 RETURNING id,request_key,order_id,customer_id,category,priority,description,status,created_at
), matched AS (
 SELECT t.id,t.request_key,t.order_id,t.customer_id,t.category,t.priority,t.description,t.status,t.created_at
 FROM incoming i JOIN nexus_support.tickets t ON t.request_key=i.request_key
 WHERE t.order_id=i.order_id AND t.category=i.category AND t.priority=i.priority AND t.description=i.description
), confirmed AS (
 SELECT * FROM inserted UNION ALL SELECT * FROM matched
), list_rows AS (
 SELECT t.id,t.order_id,t.customer_id,t.category,t.priority,t.description,t.status,t.created_at
 FROM nexus_support.tickets t CROSS JOIN input i WHERE i.p->>'action'='list'
)
SELECT CASE WHEN p->>'action'='list' THEN 'listed'
 WHEN EXISTS(SELECT 1 FROM inserted) THEN 'created'
 WHEN EXISTS(SELECT 1 FROM matched) THEN 'already_created' ELSE 'conflict' END status,
 CASE WHEN p->>'action'='list' THEN (SELECT coalesce(jsonb_agg(to_jsonb(l) ORDER BY l.created_at DESC,l.id),'[]'::jsonb) FROM list_rows l) END tickets,
 (SELECT to_jsonb(c) FROM confirmed c LIMIT 1) ticket
FROM input;

DO $test$
DECLARE r record; orderid uuid; requestid uuid := gen_random_uuid(); ticketid uuid; payload jsonb; before_count int; after_count int;
BEGIN
 SELECT id INTO orderid FROM nexus_support.orders WHERE is_demo LIMIT 1;
 SELECT count(*) INTO before_count FROM nexus_support.tickets;
 EXECUTE format('EXECUTE support_tickets_test(%L)',encode(convert_to('{"action":"list"}','UTF8'),'base64')) INTO r;
 IF r.status<>'listed' OR jsonb_array_length(r.tickets)<>before_count THEN RAISE EXCEPTION 'List failed'; END IF;
 payload := jsonb_build_object('action','create','request_id',requestid,'order_id',orderid,'category','delivery','priority','medium','description','Rollback test only, with commas and quotes.');
 EXECUTE format('EXECUTE support_tickets_test(%L)',encode(convert_to(payload::text,'UTF8'),'base64')) INTO r;
 IF r.status<>'created' OR r.ticket->>'status'<>'open' OR (r.ticket->>'order_id')::uuid<>orderid THEN RAISE EXCEPTION 'Create failed'; END IF;
 ticketid:=(r.ticket->>'id')::uuid;
 EXECUTE format('EXECUTE support_tickets_test(%L)',encode(convert_to(payload::text,'UTF8'),'base64')) INTO r;
 IF r.status<>'already_created' OR (r.ticket->>'id')::uuid<>ticketid THEN RAISE EXCEPTION 'Retry failed'; END IF;
 payload:=jsonb_set(payload,'{priority}','"high"');
 EXECUTE format('EXECUTE support_tickets_test(%L)',encode(convert_to(payload::text,'UTF8'),'base64')) INTO r;
 IF r.status<>'conflict' THEN RAISE EXCEPTION 'Changed retry accepted'; END IF;
 payload:=jsonb_set(jsonb_set(payload,'{order_id}',to_jsonb(gen_random_uuid())),'{request_id}',to_jsonb(gen_random_uuid()));
 EXECUTE format('EXECUTE support_tickets_test(%L)',encode(convert_to(payload::text,'UTF8'),'base64')) INTO r;
 IF r.status<>'conflict' THEN RAISE EXCEPTION 'Unknown order accepted'; END IF;
 SELECT count(*) INTO after_count FROM nexus_support.tickets;
 IF after_count<>before_count+1 THEN RAISE EXCEPTION 'Unexpected insert count'; END IF;
 IF has_table_privilege(current_user,'nexus_support.tickets','UPDATE') OR has_table_privilege(current_user,'nexus_support.tickets','DELETE') THEN RAISE EXCEPTION 'Unexpected writer privilege'; END IF;
END $test$;
DEALLOCATE support_tickets_test;
ROLLBACK;
SELECT 'support SQL rollback tests passed' AS result;
