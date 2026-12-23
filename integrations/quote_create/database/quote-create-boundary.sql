-- Applied to NexusAI-Dev. Do not execute again.
BEGIN;
CREATE ROLE nexus_crm_quote_writer NOLOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
ALTER TABLE public.quotations ADD COLUMN crm_demo_created boolean NOT NULL DEFAULT false;
ALTER TABLE public.quotations ADD CONSTRAINT quotations_crm_origin_check CHECK (NOT crm_demo_created OR request_key IS NULL);
GRANT USAGE ON SCHEMA public TO nexus_crm_quote_writer;
GRANT SELECT (id,crm_demo_created) ON public.customers TO nexus_crm_quote_writer;
GRANT SELECT (id,product_id,customer_id,quantity,status) ON public.sales_leads TO nexus_crm_quote_writer;
GRANT SELECT (id,is_active,unit_price) ON public.products TO nexus_crm_quote_writer;
GRANT INSERT (id,lead_id,quantity,unit_price,discount_percent,gst_percent,base_amount,discount_amount,subtotal,gst_amount,final_total,crm_demo_created),
SELECT (id,lead_id,quantity,unit_price,discount_percent,gst_percent,base_amount,discount_amount,subtotal,gst_amount,final_total,status,crm_demo_created)
ON public.quotations TO nexus_crm_quote_writer;
CREATE POLICY nexus_crm_quote_customer_scope ON public.customers FOR SELECT TO nexus_crm_quote_writer
USING (crm_demo_created IS TRUE OR id=ANY (ARRAY['0095548b-9a5f-4e43-8d2a-521fcdbadc21','2e3488f0-17c8-415b-a13d-b2190c627f7e','3040dd63-fe08-4fdc-8018-0d35d7cf3ff6','a1b26f6d-c352-48f9-a8b0-d5390d2eff24','f2861409-b580-4dae-a03b-10f4e147c978']::uuid[]));
CREATE POLICY nexus_crm_quote_lead_scope ON public.sales_leads FOR SELECT TO nexus_crm_quote_writer
USING (EXISTS(SELECT 1 FROM public.customers c WHERE c.id=sales_leads.customer_id));
CREATE POLICY nexus_crm_quote_product_scope ON public.products FOR SELECT TO nexus_crm_quote_writer
USING (is_active IS TRUE AND EXISTS(SELECT 1 FROM public.sales_leads l WHERE l.product_id=products.id));
CREATE POLICY nexus_crm_quote_insert ON public.quotations FOR INSERT TO nexus_crm_quote_writer
WITH CHECK (crm_demo_created IS TRUE AND request_key IS NULL AND status='draft'
 AND decision_reason IS NULL AND decided_at IS NULL AND decided_by IS NULL
 AND EXISTS(SELECT 1 FROM public.sales_leads l JOIN public.products p ON p.id=l.product_id WHERE l.id=quotations.lead_id
  AND l.status IN ('new','interested','qualified','proposal_sent') AND l.quantity=quotations.quantity AND p.is_active AND p.unit_price=quotations.unit_price));
CREATE POLICY nexus_crm_quote_created_select ON public.quotations FOR SELECT TO nexus_crm_quote_writer
USING (crm_demo_created IS TRUE AND EXISTS(SELECT 1 FROM public.sales_leads l WHERE l.id=quotations.lead_id));
COMMIT;
