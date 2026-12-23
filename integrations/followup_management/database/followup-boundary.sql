-- Applied to NexusAI-Dev. Do not rerun.
BEGIN;
CREATE ROLE nexus_crm_followup_writer NOLOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
ALTER TABLE public.follow_ups ADD COLUMN crm_demo_created boolean NOT NULL DEFAULT false,
 ADD COLUMN crm_resolved_at timestamptz, ADD COLUMN crm_resolved_by text;
ALTER TABLE public.follow_ups ADD CONSTRAINT follow_ups_crm_boundary CHECK (
 NOT crm_demo_created OR (
 quotation_id IS NOT NULL AND subject IS NULL AND draft_message IS NULL AND
 ((status='pending' AND completed_at IS NULL AND crm_resolved_at IS NULL AND crm_resolved_by IS NULL)
 OR (status IN ('completed','cancelled') AND crm_resolved_at IS NOT NULL AND crm_resolved_by IS NOT NULL
 AND crm_resolved_by='nexus_crm_followup_writer' AND (status='cancelled' OR completed_at=crm_resolved_at)))
 ));
GRANT USAGE ON SCHEMA public TO nexus_crm_followup_writer;
GRANT SELECT (id) ON public.customers TO nexus_crm_followup_writer;
GRANT SELECT (id,customer_id) ON public.sales_leads TO nexus_crm_followup_writer;
GRANT SELECT (id,lead_id,status) ON public.quotations TO nexus_crm_followup_writer;
GRANT SELECT (id,lead_id,quotation_id,scheduled_at,channel,status,completed_at,crm_resolved_at,crm_resolved_by)
 ON public.follow_ups TO nexus_crm_followup_writer;
GRANT INSERT (lead_id,quotation_id,scheduled_at,channel,crm_demo_created), UPDATE (status) ON public.follow_ups TO nexus_crm_followup_writer;
DO $$
DECLARE customer_scope text;
BEGIN
 SELECT pg_get_expr(polqual,polrelid) INTO STRICT customer_scope FROM pg_policy
 WHERE polrelid='public.customers'::regclass AND polname='nexus_crm_quote_customer_scope';
 EXECUTE format('CREATE POLICY nexus_crm_followup_customer_scope ON public.customers FOR SELECT TO nexus_crm_followup_writer USING (%s)',customer_scope);
END $$;
CREATE POLICY nexus_crm_followup_lead_scope ON public.sales_leads FOR SELECT TO nexus_crm_followup_writer
 USING (EXISTS(SELECT 1 FROM public.customers c WHERE c.id=sales_leads.customer_id));
CREATE POLICY nexus_crm_followup_quote_scope ON public.quotations FOR SELECT TO nexus_crm_followup_writer
 USING (crm_demo_created IS TRUE AND request_key IS NULL AND status='approved'
 AND EXISTS(SELECT 1 FROM public.sales_leads l WHERE l.id=quotations.lead_id));
CREATE POLICY nexus_crm_followup_select ON public.follow_ups FOR SELECT TO nexus_crm_followup_writer
 USING (crm_demo_created IS TRUE AND EXISTS(SELECT 1 FROM public.quotations q WHERE q.id=follow_ups.quotation_id AND q.lead_id=follow_ups.lead_id));
CREATE POLICY nexus_crm_followup_insert ON public.follow_ups FOR INSERT TO nexus_crm_followup_writer
 WITH CHECK (crm_demo_created IS TRUE AND status='pending' AND completed_at IS NULL AND crm_resolved_at IS NULL AND crm_resolved_by IS NULL
 AND subject IS NULL AND draft_message IS NULL AND scheduled_at>statement_timestamp() AND scheduled_at<=statement_timestamp()+interval '365 days'
 AND EXISTS(SELECT 1 FROM public.quotations q WHERE q.id=follow_ups.quotation_id AND q.lead_id=follow_ups.lead_id));
CREATE POLICY nexus_crm_followup_resolve ON public.follow_ups FOR UPDATE TO nexus_crm_followup_writer
 USING (crm_demo_created IS TRUE AND status='pending'
 AND EXISTS(SELECT 1 FROM public.quotations q WHERE q.id=follow_ups.quotation_id AND q.lead_id=follow_ups.lead_id))
 WITH CHECK (crm_demo_created IS TRUE AND status IN ('completed','cancelled') AND crm_resolved_at IS NOT NULL
 AND crm_resolved_by=current_user::text AND EXISTS(SELECT 1 FROM public.quotations q WHERE q.id=follow_ups.quotation_id AND q.lead_id=follow_ups.lead_id));
CREATE FUNCTION nexus_approval.record_crm_followup_resolution() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 IF current_user='nexus_crm_followup_writer' THEN
  IF OLD.crm_demo_created IS NOT TRUE OR OLD.status<>'pending' OR NEW.status NOT IN ('completed','cancelled') THEN
   RAISE EXCEPTION 'Invalid CRM follow-up resolution';
  END IF;
  NEW.crm_resolved_at:=statement_timestamp();
  NEW.crm_resolved_by:=current_user::text;
  NEW.completed_at:=CASE WHEN NEW.status='completed' THEN NEW.crm_resolved_at ELSE NULL END;
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION nexus_approval.record_crm_followup_resolution() FROM PUBLIC;
CREATE TRIGGER nexus_record_crm_followup_resolution BEFORE UPDATE OF status ON public.follow_ups
 FOR EACH ROW EXECUTE FUNCTION nexus_approval.record_crm_followup_resolution();
COMMIT;
