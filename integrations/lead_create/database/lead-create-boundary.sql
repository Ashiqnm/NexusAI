-- Already applied to NexusAI-Dev. Do not execute again.
BEGIN;
CREATE ROLE nexus_crm_lead_writer NOLOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
ALTER TABLE public.sales_leads ADD COLUMN crm_demo_created boolean NOT NULL DEFAULT false;
GRANT USAGE ON SCHEMA public TO nexus_crm_lead_writer;
GRANT SELECT (id,crm_demo_created) ON public.customers TO nexus_crm_lead_writer;
GRANT SELECT (id,sku,is_active) ON public.products TO nexus_crm_lead_writer;
GRANT INSERT (id,customer_id,product_id,quantity,budget,crm_demo_created),
      SELECT (id,customer_id,product_id,quantity,budget,crm_demo_created,status,created_at)
ON public.sales_leads TO nexus_crm_lead_writer;
CREATE POLICY nexus_lead_writer_customer_scope ON public.customers FOR SELECT TO nexus_crm_lead_writer
USING (crm_demo_created IS TRUE OR id = ANY (ARRAY['0095548b-9a5f-4e43-8d2a-521fcdbadc21','2e3488f0-17c8-415b-a13d-b2190c627f7e','3040dd63-fe08-4fdc-8018-0d35d7cf3ff6','a1b26f6d-c352-48f9-a8b0-d5390d2eff24','f2861409-b580-4dae-a03b-10f4e147c978']::uuid[]));
CREATE POLICY nexus_lead_writer_active_products ON public.products FOR SELECT TO nexus_crm_lead_writer USING (is_active IS TRUE);
CREATE POLICY nexus_lead_writer_insert ON public.sales_leads FOR INSERT TO nexus_crm_lead_writer
WITH CHECK (crm_demo_created IS TRUE AND status='new' AND lead_score IS NULL AND notes IS NULL AND quantity BETWEEN 1 AND 10000 AND (budget IS NULL OR budget>=0)
AND EXISTS (SELECT 1 FROM public.customers c WHERE c.id=sales_leads.customer_id)
AND EXISTS (SELECT 1 FROM public.products p WHERE p.id=sales_leads.product_id AND p.is_active));
CREATE POLICY nexus_lead_writer_created_select ON public.sales_leads FOR SELECT TO nexus_crm_lead_writer
USING (crm_demo_created IS TRUE AND EXISTS(SELECT 1 FROM public.customers c WHERE c.id=sales_leads.customer_id));
COMMIT;
