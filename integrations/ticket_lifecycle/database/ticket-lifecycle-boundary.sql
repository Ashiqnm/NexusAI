-- Additive migration for the private existing demo support schema.
-- The status manager is separate from the insert-only ticket writer.
CREATE ROLE nexus_support_ticket_manager NOLOGIN NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOREPLICATION NOBYPASSRLS;
GRANT USAGE ON SCHEMA nexus_support TO nexus_support_ticket_manager;
GRANT SELECT (id,customer_id,is_demo) ON nexus_support.orders TO nexus_support_ticket_manager;
GRANT SELECT (id,order_id,customer_id,status), UPDATE (status) ON nexus_support.tickets TO nexus_support_ticket_manager;

CREATE POLICY support_manager_read_demo_orders ON nexus_support.orders FOR SELECT TO nexus_support_ticket_manager USING (is_demo);
CREATE POLICY support_manager_read_demo_tickets ON nexus_support.tickets FOR SELECT TO nexus_support_ticket_manager
 USING (EXISTS(SELECT 1 FROM nexus_support.orders o WHERE o.id=tickets.order_id AND o.customer_id=tickets.customer_id AND o.is_demo));
CREATE POLICY support_manager_update_demo_tickets ON nexus_support.tickets FOR UPDATE TO nexus_support_ticket_manager
 USING (EXISTS(SELECT 1 FROM nexus_support.orders o WHERE o.id=tickets.order_id AND o.customer_id=tickets.customer_id AND o.is_demo))
 WITH CHECK (EXISTS(SELECT 1 FROM nexus_support.orders o WHERE o.id=tickets.order_id AND o.customer_id=tickets.customer_id AND o.is_demo));

CREATE TABLE nexus_support.ticket_status_events (
 request_id uuid PRIMARY KEY,
 ticket_id uuid NOT NULL REFERENCES nexus_support.tickets(id) ON DELETE RESTRICT,
 from_status text NOT NULL,
 to_status text NOT NULL,
 reason text NOT NULL CHECK(length(btrim(reason)) BETWEEN 1 AND 500),
 changed_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 changed_by text NOT NULL DEFAULT current_user CHECK(changed_by='nexus_support_ticket_manager'),
 CONSTRAINT ticket_status_events_valid_transition CHECK (
 (from_status='open' AND to_status IN ('in_progress','escalated')) OR
 (from_status='in_progress' AND to_status IN ('escalated','resolved')) OR
 (from_status='escalated' AND to_status IN ('in_progress','resolved')) OR
 (from_status='resolved' AND to_status IN ('in_progress','closed'))
 )
);
CREATE INDEX ticket_status_events_ticket_id_idx ON nexus_support.ticket_status_events(ticket_id,changed_at);
ALTER TABLE nexus_support.ticket_status_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON nexus_support.ticket_status_events FROM PUBLIC,anon,authenticated;
GRANT SELECT ON nexus_support.ticket_status_events TO nexus_support_ticket_manager;
GRANT INSERT(request_id,ticket_id,from_status,to_status,reason) ON nexus_support.ticket_status_events TO nexus_support_ticket_manager;
CREATE POLICY support_manager_read_demo_events ON nexus_support.ticket_status_events FOR SELECT TO nexus_support_ticket_manager
 USING(EXISTS(SELECT 1 FROM nexus_support.tickets t WHERE t.id=ticket_status_events.ticket_id));
CREATE POLICY support_manager_insert_demo_events ON nexus_support.ticket_status_events FOR INSERT TO nexus_support_ticket_manager
 WITH CHECK(changed_by=current_user AND EXISTS(SELECT 1 FROM nexus_support.tickets t WHERE t.id=ticket_status_events.ticket_id));

-- Both triggers run with the caller's permissions and RLS. A manager cannot
-- update a ticket directly: the accepted audit INSERT must trigger the UPDATE.
CREATE FUNCTION nexus_support.guard_ticket_manager_status() RETURNS trigger
 LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog AS $fn$
BEGIN
 IF current_user='nexus_support_ticket_manager' AND pg_trigger_depth()<>2 THEN
  RAISE EXCEPTION 'Ticket status must be changed through an audit event' USING ERRCODE='42501';
 END IF;
 RETURN NEW;
END
$fn$;
CREATE TRIGGER guard_ticket_manager_status BEFORE UPDATE OF status ON nexus_support.tickets
 FOR EACH ROW EXECUTE FUNCTION nexus_support.guard_ticket_manager_status();

CREATE FUNCTION nexus_support.apply_ticket_status_event() RETURNS trigger
 LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog AS $fn$
BEGIN
 IF current_user<>'nexus_support_ticket_manager' THEN
  RAISE EXCEPTION 'Status manager required' USING ERRCODE='42501';
 END IF;
 UPDATE nexus_support.tickets SET status=NEW.to_status WHERE id=NEW.ticket_id AND status=NEW.from_status;
 IF NOT FOUND THEN
  RAISE EXCEPTION 'Ticket status changed or not visible' USING ERRCODE='40001';
 END IF;
 RETURN NEW;
END
$fn$;
CREATE TRIGGER apply_ticket_status_event AFTER INSERT ON nexus_support.ticket_status_events
 FOR EACH ROW EXECUTE FUNCTION nexus_support.apply_ticket_status_event();
REVOKE ALL ON FUNCTION nexus_support.guard_ticket_manager_status() FROM PUBLIC,anon,authenticated;
REVOKE ALL ON FUNCTION nexus_support.apply_ticket_status_event() FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION nexus_support.guard_ticket_manager_status(),nexus_support.apply_ticket_status_event() TO nexus_support_ticket_manager;
