-- Who may touch what. Supabase already has the role `authenticated`; a plain Postgres on your machine doesn't.
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN CREATE ROLE authenticated NOLOGIN; END IF;
END $$;
--> statement-breakpoint
DO $$ BEGIN
  IF NOT pg_has_role(current_user, 'authenticated', 'MEMBER') THEN EXECUTE format('GRANT authenticated TO %I', current_user); END IF;
END $$;
--> statement-breakpoint
REVOKE ALL ON SCHEMA app FROM PUBLIC;
--> statement-breakpoint
GRANT USAGE ON SCHEMA app TO authenticated;
--> statement-breakpoint

-- The signed-in person, as asOwner() in src/db/index.ts sets it for one transaction.
CREATE FUNCTION app.current_user_id() RETURNS uuid LANGUAGE sql STABLE SET search_path = '' AS $$
  SELECT nullif(nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'sub', '')::uuid
$$;
--> statement-breakpoint
CREATE FUNCTION app.my_workspaces() RETURNS SETOF uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT workspace_id FROM app.workspace_member WHERE user_id = app.current_user_id()
$$;
--> statement-breakpoint
CREATE FUNCTION app.workspaces_i_can_change() RETURNS SETOF uuid LANGUAGE sql STABLE SECURITY DEFINER SET search_path = '' AS $$
  SELECT workspace_id FROM app.workspace_member WHERE user_id = app.current_user_id() AND role IN ('owner', 'approver')
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION app.current_user_id(), app.my_workspaces(), app.workspaces_i_can_change() FROM PUBLIC;
--> statement-breakpoint
GRANT EXECUTE ON FUNCTION app.current_user_id(), app.my_workspaces(), app.workspaces_i_can_change() TO authenticated;
--> statement-breakpoint

-- Row-level security on every table. Tables without a policy below are for the server only.
DO $$ DECLARE t text; BEGIN
  FOR t IN SELECT tablename FROM pg_tables WHERE schemaname = 'app' LOOP
    EXECUTE format('ALTER TABLE app.%I ENABLE ROW LEVEL SECURITY', t);
  END LOOP;
END $$;
--> statement-breakpoint

CREATE POLICY members_read ON app.workspace FOR SELECT TO authenticated USING (id IN (SELECT app.my_workspaces()));
--> statement-breakpoint
CREATE POLICY members_change ON app.workspace FOR UPDATE TO authenticated USING (id IN (SELECT app.workspaces_i_can_change())) WITH CHECK (id IN (SELECT app.workspaces_i_can_change()));
--> statement-breakpoint
DO $$ DECLARE t text; BEGIN
  FOREACH t IN ARRAY ARRAY['workspace_member', 'stripe_connection', 'sequence_step', 'tone_profile', 'subscription', 'suppression', 'customer', 'invoice', 'touch', 'client_event', 'payment', 'audit_log', 'workspace_logo'] LOOP
    EXECUTE format('CREATE POLICY members_read ON app.%I FOR SELECT TO authenticated USING (workspace_id IN (SELECT app.my_workspaces()))', t);
  END LOOP;
  FOREACH t IN ARRAY ARRAY['sequence_step', 'tone_profile', 'customer', 'invoice', 'touch', 'client_event', 'workspace_logo'] LOOP
    EXECUTE format('CREATE POLICY members_change ON app.%I FOR UPDATE TO authenticated USING (workspace_id IN (SELECT app.workspaces_i_can_change())) WITH CHECK (workspace_id IN (SELECT app.workspaces_i_can_change()))', t);
  END LOOP;
  FOREACH t IN ARRAY ARRAY['touch', 'client_event', 'audit_log', 'event', 'workspace_logo'] LOOP
    EXECUTE format('CREATE POLICY members_add ON app.%I FOR INSERT TO authenticated WITH CHECK (workspace_id IN (SELECT app.workspaces_i_can_change()))', t);
  END LOOP;
END $$;
--> statement-breakpoint
CREATE POLICY members_remove ON app.workspace_logo FOR DELETE TO authenticated USING (workspace_id IN (SELECT app.workspaces_i_can_change()));
--> statement-breakpoint
-- An owner can stop an address, and undo that or a bounce. What a client asked for stays.
CREATE POLICY owner_stops ON app.suppression FOR INSERT TO authenticated WITH CHECK (workspace_id IN (SELECT app.workspaces_i_can_change()) AND reason = 'owner');
--> statement-breakpoint
CREATE POLICY owner_allows_again ON app.suppression FOR DELETE TO authenticated USING (workspace_id IN (SELECT app.workspaces_i_can_change()) AND reason IN ('owner', 'bounce'));
--> statement-breakpoint

-- Columns. An owner's page can't read the encrypted key, and can't change its own plan, Test Mode or amounts.
GRANT SELECT ON app.workspace, app.workspace_member, app.sequence_step, app.tone_profile, app.subscription, app.suppression, app.customer, app.invoice, app.touch, app.client_event, app.payment, app.audit_log, app.workspace_logo TO authenticated;
--> statement-breakpoint
GRANT SELECT (workspace_id, account_name, livemode, status, checked_at, first_sync_at, last_sync_at, last_error, sync_wanted_at, sync_started_at, created_at) ON app.stripe_connection TO authenticated;
--> statement-breakpoint
GRANT UPDATE (owner_name, company_name, reply_to_email, postal_address, logo_version, brand_color, timezone, business_hours, undo_minutes, amount_limit_cents, can_pause_work, late_fee_policy, reminders_off_at, uncollectible_off_at, setup_done_at) ON app.workspace TO authenticated;
--> statement-breakpoint
GRANT UPDATE (offset_days) ON app.sequence_step TO authenticated;
--> statement-breakpoint
GRANT UPDATE (examples, edit_pairs, signoff_name) ON app.tone_profile TO authenticated;
--> statement-breakpoint
GRANT UPDATE (contact_name, email, contact_by_owner, email_by_owner, cc_emails, tier, tier_set_by, courtesy_on, muted, friendly_approvals, auto_declined_at) ON app.customer TO authenticated;
--> statement-breakpoint
GRANT UPDATE (current_step, last_overdue_on, last_tone, snoozed_until, pause_reason, promise_date, missed_promise) ON app.invoice TO authenticated;
--> statement-breakpoint
GRANT INSERT, UPDATE ON app.touch TO authenticated;
--> statement-breakpoint
GRANT INSERT, UPDATE (handled_at, handled_by, outcome) ON app.client_event TO authenticated;
--> statement-breakpoint
GRANT INSERT, DELETE ON app.suppression TO authenticated;
--> statement-breakpoint
GRANT INSERT ON app.audit_log, app.event TO authenticated;
--> statement-breakpoint
GRANT INSERT, UPDATE, DELETE ON app.workspace_logo TO authenticated;
--> statement-breakpoint

-- Each payment with the last real message sent before it. Part payments each get their own.
CREATE VIEW app.attribution WITH (security_invoker = true) AS
SELECT p.id AS payment_id, p.workspace_id, p.invoice_id, i.customer_id, p.amount_cents, p.currency, p.paid_at,
       last_message.id AS touch_id, last_message.step, last_message.tone, last_message.sent_at,
       coalesce(earlier.messages, 0)::int AS messages_before
FROM app.payment p
JOIN app.invoice i ON i.id = p.invoice_id
LEFT JOIN LATERAL (
  SELECT t.id, t.step, t.tone, t.sent_at FROM app.touch t
  WHERE t.invoice_id = p.invoice_id AND t.status = 'sent' AND NOT t.is_test AND t.sent_at <= p.paid_at
  ORDER BY t.sent_at DESC LIMIT 1
) last_message ON true
LEFT JOIN LATERAL (
  SELECT count(*) AS messages FROM app.touch t
  WHERE t.invoice_id = p.invoice_id AND t.status = 'sent' AND NOT t.is_test AND t.sent_at <= p.paid_at
) earlier ON true;
--> statement-breakpoint
GRANT SELECT ON app.attribution TO authenticated;
