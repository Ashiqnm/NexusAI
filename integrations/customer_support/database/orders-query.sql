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
