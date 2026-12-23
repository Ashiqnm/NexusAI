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
