-- Applied to NexusAI-Dev; keep as migration history, do not rerun.
BEGIN;
CREATE ROLE nexus_crm_quote_approver NOLOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
GRANT USAGE ON SCHEMA public TO nexus_crm_quote_approver;
GRANT SELECT (id) ON public.customers TO nexus_crm_quote_approver;
GRANT SELECT (id,customer_id) ON public.sales_leads TO nexus_crm_quote_approver;
GRANT SELECT (id,status,decision_reason,decided_at,decided_by) ON public.quotations TO nexus_crm_quote_approver;
GRANT UPDATE (status,decision_reason) ON public.quotations TO nexus_crm_quote_approver;
-- Reuse the existing CRM writer's customer boundary exactly, without broadening scope.
DO $$
DECLARE customer_scope text;
BEGIN
 SELECT pg_get_expr(polqual,polrelid) INTO STRICT customer_scope
 FROM pg_policy WHERE polrelid='public.customers'::regclass AND polname='nexus_crm_quote_customer_scope';
 EXECUTE format('CREATE POLICY nexus_crm_decision_customer_scope ON public.customers FOR SELECT TO nexus_crm_quote_approver USING (%s)',customer_scope);
END $$;
CREATE POLICY nexus_crm_decision_lead_scope ON public.sales_leads FOR SELECT TO nexus_crm_quote_approver
USING (EXISTS (SELECT 1 FROM public.customers c WHERE c.id=sales_leads.customer_id));
CREATE POLICY nexus_crm_decision_select ON public.quotations FOR SELECT TO nexus_crm_quote_approver
USING (crm_demo_created IS TRUE AND request_key IS NULL AND EXISTS (SELECT 1 FROM public.sales_leads l WHERE l.id=quotations.lead_id));
CREATE POLICY nexus_crm_decision_update ON public.quotations FOR UPDATE TO nexus_crm_quote_approver
USING (crm_demo_created IS TRUE AND request_key IS NULL AND status='draft' AND EXISTS (SELECT 1 FROM public.sales_leads l WHERE l.id=quotations.lead_id))
WITH CHECK (crm_demo_created IS TRUE AND request_key IS NULL AND status IN ('approved','rejected')
 AND decision_reason IS NOT NULL AND length(btrim(decision_reason)) BETWEEN 1 AND 500
 AND decided_at IS NOT NULL AND decided_by=current_user::text
 AND EXISTS (SELECT 1 FROM public.sales_leads l WHERE l.id=quotations.lead_id));
-- Separate trigger; legacy nexus_approval.record_decision() remains unchanged.
CREATE FUNCTION nexus_approval.record_crm_decision() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 IF current_user='nexus_crm_quote_approver' THEN
  IF OLD.crm_demo_created IS NOT TRUE OR OLD.request_key IS NOT NULL OR OLD.status <> 'draft'
     OR NEW.status NOT IN ('approved','rejected') OR NEW.decision_reason IS NULL
     OR length(btrim(NEW.decision_reason)) NOT BETWEEN 1 AND 500
     OR NEW.decision_reason !~ '[^[:space:]]' THEN
   RAISE EXCEPTION 'Invalid CRM quotation decision';
  END IF;
  NEW.decision_reason := btrim(NEW.decision_reason);
  NEW.decided_at := statement_timestamp();
  NEW.decided_by := current_user::text;
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION nexus_approval.record_crm_decision() FROM PUBLIC;
CREATE TRIGGER nexus_record_crm_decision BEFORE UPDATE OF status,decision_reason ON public.quotations
FOR EACH ROW EXECUTE FUNCTION nexus_approval.record_crm_decision();
COMMIT;
