WITH input AS (
 SELECT $1::uuid AS id, $2::uuid AS lead_id, $3::integer AS quantity,
        $4::numeric AS unit_price, $5::numeric AS discount_percent, $6::numeric AS gst_percent
), target AS (
 SELECT i.*,l.quantity*p.unit_price AS base_amount FROM input i
 JOIN public.sales_leads l ON l.id=i.lead_id AND l.quantity=i.quantity
 JOIN public.products p ON p.id=l.product_id AND p.is_active AND p.unit_price=i.unit_price
 WHERE l.status IN ('new','interested','qualified','proposal_sent')
 AND i.quantity BETWEEN 1 AND 10000
 AND i.unit_price BETWEEN 0 AND 100000 AND i.unit_price=round(i.unit_price,2)
 AND i.discount_percent BETWEEN 0 AND 100 AND i.discount_percent=round(i.discount_percent,2)
 AND i.gst_percent BETWEEN 0 AND 100 AND i.gst_percent=round(i.gst_percent,2)
), discounts AS (
 SELECT t.*, round(base_amount*discount_percent/100,2) AS discount_amount FROM target t
), subtotals AS (
 SELECT d.*, base_amount-discount_amount AS subtotal FROM discounts d
), taxes AS (
 SELECT s.*, round(subtotal*gst_percent/100,2) AS gst_amount FROM subtotals s
), inserted AS (
 INSERT INTO public.quotations(id,lead_id,quantity,unit_price,discount_percent,gst_percent,base_amount,discount_amount,subtotal,gst_amount,final_total,crm_demo_created)
 SELECT id,lead_id,quantity,unit_price,discount_percent,gst_percent,base_amount,discount_amount,subtotal,gst_amount,subtotal+gst_amount,true
 FROM taxes ON CONFLICT(id) DO NOTHING RETURNING id,lead_id,quantity,unit_price,discount_percent,gst_percent,base_amount,discount_amount,subtotal,gst_amount,final_total,status
), matched AS (
 SELECT q.id,q.lead_id,q.quantity,q.unit_price,q.discount_percent,q.gst_percent,q.base_amount,q.discount_amount,q.subtotal,q.gst_amount,q.final_total,q.status FROM public.quotations q JOIN input i ON q.id=i.id
 WHERE q.lead_id=i.lead_id AND q.quantity=i.quantity AND q.unit_price=i.unit_price
 AND q.discount_percent=i.discount_percent AND q.gst_percent=i.gst_percent
), result AS (
 SELECT * FROM inserted UNION ALL SELECT * FROM matched
)
SELECT CASE WHEN EXISTS(SELECT 1 FROM inserted) THEN 'created'
 WHEN EXISTS(SELECT 1 FROM matched) THEN 'already_created'
 WHEN NOT EXISTS(SELECT 1 FROM target) THEN 'unavailable' ELSE 'conflict' END AS status,
 (SELECT jsonb_build_object('id',r.id,'lead_id',r.lead_id,'quantity',r.quantity,
 'unit_price',r.unit_price::text,'discount_percent',r.discount_percent::text,'gst_percent',r.gst_percent::text,
 'base_amount',r.base_amount::text,'discount_amount',r.discount_amount::text,'subtotal',r.subtotal::text,
 'gst_amount',r.gst_amount::text,'final_total',r.final_total::text,'status',r.status)
 FROM result r LIMIT 1) AS quotation;
