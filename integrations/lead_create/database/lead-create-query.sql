WITH input AS (
 SELECT $1::uuid AS id, $2::uuid AS customer_id, $3::text AS sku,
        $4::integer AS quantity, NULLIF($5::text,'null')::numeric AS budget
), target AS (
 SELECT i.*,p.id AS product_id FROM input i
 JOIN public.customers c ON c.id=i.customer_id
 JOIN public.products p ON p.sku=i.sku AND p.is_active
 WHERE i.quantity BETWEEN 1 AND 10000
 AND (i.budget IS NULL OR (i.budget BETWEEN 0 AND 999999999999.99 AND i.budget=round(i.budget,2)))
), inserted AS (
 INSERT INTO public.sales_leads(id,customer_id,product_id,quantity,budget,crm_demo_created)
 SELECT id,customer_id,product_id,quantity,budget,true FROM target
 ON CONFLICT(id) DO NOTHING
 RETURNING id,customer_id,product_id,quantity,budget
), matched AS (
 SELECT l.id,l.customer_id,l.product_id,l.quantity,l.budget
 FROM public.sales_leads l JOIN target t ON l.id=t.id
 WHERE l.customer_id=t.customer_id AND l.product_id=t.product_id
 AND l.quantity=t.quantity AND l.budget IS NOT DISTINCT FROM t.budget
), result AS (
 SELECT * FROM inserted UNION ALL SELECT * FROM matched
)
SELECT CASE WHEN EXISTS(SELECT 1 FROM inserted) THEN 'created'
 WHEN EXISTS(SELECT 1 FROM matched) THEN 'already_created'
 WHEN NOT EXISTS(SELECT 1 FROM target) THEN 'unavailable'
 ELSE 'conflict' END AS status,
 (SELECT jsonb_build_object('id',r.id,'customer_id',r.customer_id,'sku',i.sku,'quantity',r.quantity,'budget',r.budget::text)
  FROM result r CROSS JOIN input i LIMIT 1) AS lead;
