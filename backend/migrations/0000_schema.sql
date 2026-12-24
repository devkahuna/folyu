CREATE SCHEMA "app";
--> statement-breakpoint
CREATE TABLE "app"."audit_lead" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"email" text NOT NULL,
	"company" text NOT NULL,
	"rough_overdue" text NOT NULL,
	"handled_at" timestamp with time zone,
	"created_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "app"."audit_log" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"at" timestamp with time zone NOT NULL,
	"actor" text NOT NULL,
	"actor_user_id" uuid,
	"action" text NOT NULL,
	"entity" text NOT NULL,
	"entity_id" text,
	"details" jsonb DEFAULT '{}'::jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE "app"."client_event" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"invoice_id" uuid NOT NULL,
	"type" text NOT NULL,
	"note" text,
	"promised_date" date,
	"source" text NOT NULL,
	"is_test" boolean DEFAULT false NOT NULL,
	"external_id" text,
	"handled_at" timestamp with time zone,
	"handled_by" uuid,
	"outcome" text,
	"created_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "app"."customer" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"stripe_customer_id" text NOT NULL,
	"name" text NOT NULL,
	"contact_name" text,
	"email" text,
	"contact_by_owner" boolean DEFAULT false NOT NULL,
	"email_by_owner" boolean DEFAULT false NOT NULL,
	"cc_emails" text[] DEFAULT '{}' NOT NULL,
	"phone" text,
	"tier" text DEFAULT 'standard' NOT NULL,
	"tier_set_by" text DEFAULT 'default' NOT NULL,
	"courtesy_on" boolean DEFAULT false NOT NULL,
	"muted" boolean DEFAULT false NOT NULL,
	"friendly_approvals" integer DEFAULT 0 NOT NULL,
	"live_approvals" integer,
	"usual_days_late" integer,
	"usual_pay_day" integer,
	"paid_count" integer DEFAULT 0 NOT NULL,
	"good_payments" integer DEFAULT 0 NOT NULL,
	"good_on_time" integer DEFAULT 0 NOT NULL,
	"good_after_nudge" integer DEFAULT 0 NOT NULL,
	"total_invoiced_cents" bigint DEFAULT 0 NOT NULL,
	"auto_declined_at" integer,
	"created_at" timestamp with time zone NOT NULL,
	CONSTRAINT "tier_known" CHECK ("app"."customer"."tier" in ('vip', 'standard', 'auto')),
	CONSTRAINT "friendly_approvals_positive" CHECK ("app"."customer"."friendly_approvals" >= 0)
);
--> statement-breakpoint
CREATE TABLE "app"."event" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"name" text NOT NULL,
	"at" timestamp with time zone NOT NULL,
	"props" jsonb DEFAULT '{}'::jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE "app"."invoice" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"customer_id" uuid NOT NULL,
	"stripe_invoice_id" text NOT NULL,
	"number" text,
	"currency" text NOT NULL,
	"amount_total_cents" bigint NOT NULL,
	"amount_paid_cents" bigint DEFAULT 0 NOT NULL,
	"amount_remaining_cents" bigint NOT NULL,
	"issued_on" date,
	"due_date" date,
	"status" text NOT NULL,
	"payment_processing" boolean DEFAULT false NOT NULL,
	"hosted_invoice_url" text,
	"line_items" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"paid_at" timestamp with time zone,
	"late_at_connect" boolean DEFAULT false NOT NULL,
	"current_step" integer DEFAULT 0 NOT NULL,
	"last_sent_at" timestamp with time zone,
	"last_overdue_on" date,
	"last_tone" text,
	"snoozed_until" date,
	"pause_reason" text,
	"promise_date" date,
	"missed_promise" date,
	"live_position" jsonb,
	"page_id" text NOT NULL,
	"reply_token" text NOT NULL,
	"synced_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	CONSTRAINT "current_step_range" CHECK ("app"."invoice"."current_step" between 0 and 5),
	CONSTRAINT "promise_has_date" CHECK ("app"."invoice"."pause_reason" is distinct from 'promise' or "app"."invoice"."promise_date" is not null)
);
--> statement-breakpoint
CREATE TABLE "app"."owner_email" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"key" text NOT NULL,
	"sent_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "app"."payment" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"invoice_id" uuid NOT NULL,
	"stripe_payment_id" text NOT NULL,
	"amount_cents" bigint NOT NULL,
	"currency" text NOT NULL,
	"paid_at" timestamp with time zone NOT NULL,
	"created_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "app"."rate_limit" (
	"key" text PRIMARY KEY NOT NULL,
	"hits" integer NOT NULL,
	"expires_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "app"."sequence_step" (
	"workspace_id" uuid NOT NULL,
	"step" integer NOT NULL,
	"offset_days" integer NOT NULL,
	"tone" text NOT NULL,
	"channel" text DEFAULT 'email' NOT NULL,
	CONSTRAINT "sequence_step_workspace_id_step_pk" PRIMARY KEY("workspace_id","step")
);
--> statement-breakpoint
CREATE TABLE "app"."stripe_connection" (
	"workspace_id" uuid PRIMARY KEY NOT NULL,
	"encrypted_key" text NOT NULL,
	"account_name" text,
	"livemode" boolean NOT NULL,
	"status" text DEFAULT 'active' NOT NULL,
	"checked_at" timestamp with time zone NOT NULL,
	"first_sync_at" timestamp with time zone,
	"last_sync_at" timestamp with time zone,
	"last_error" text,
	"sync_wanted_at" timestamp with time zone,
	"sync_started_at" timestamp with time zone,
	"created_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "app"."subscription" (
	"workspace_id" uuid PRIMARY KEY NOT NULL,
	"provider_customer_id" text,
	"provider_subscription_id" text,
	"price_id" text,
	"interval" text,
	"founder" boolean DEFAULT false NOT NULL,
	"status" text DEFAULT 'trialing' NOT NULL,
	"trial_end" timestamp with time zone NOT NULL,
	"period_end" timestamp with time zone,
	"cancel_at_period_end" boolean DEFAULT false NOT NULL,
	"updated_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "app"."suppression" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"email" text NOT NULL,
	"reason" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	CONSTRAINT "email_lowercase" CHECK ("app"."suppression"."email" = lower("app"."suppression"."email"))
);
--> statement-breakpoint
CREATE TABLE "app"."tone_profile" (
	"workspace_id" uuid PRIMARY KEY NOT NULL,
	"examples" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"edit_pairs" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"signoff_name" text DEFAULT '' NOT NULL
);
--> statement-breakpoint
CREATE TABLE "app"."touch" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"workspace_id" uuid NOT NULL,
	"invoice_id" uuid NOT NULL,
	"customer_id" uuid NOT NULL,
	"step" integer NOT NULL,
	"tone" text NOT NULL,
	"kind" text DEFAULT 'sequence' NOT NULL,
	"channel" text DEFAULT 'email' NOT NULL,
	"recipients" text[] DEFAULT '{}' NOT NULL,
	"cc" text[] DEFAULT '{}' NOT NULL,
	"subject" text NOT NULL,
	"body" text NOT NULL,
	"edited_subject" text,
	"edited_body" text,
	"facts" jsonb NOT NULL,
	"changed" text,
	"source" text NOT NULL,
	"status" text DEFAULT 'draft' NOT NULL,
	"version" integer DEFAULT 0 NOT NULL,
	"held" boolean DEFAULT false NOT NULL,
	"is_test" boolean DEFAULT false NOT NULL,
	"due_on" date NOT NULL,
	"earliest" date NOT NULL,
	"approved_by" text,
	"actor_user_id" uuid,
	"approved_at" timestamp with time zone,
	"scheduled_for" timestamp with time zone,
	"claimed_at" timestamp with time zone,
	"first_attempt_at" timestamp with time zone,
	"attempts" integer DEFAULT 0 NOT NULL,
	"outgoing" jsonb,
	"sent_at" timestamp with time zone,
	"days_late_when_sent" integer,
	"provider_message_id" text,
	"abort_reason" text,
	"skip_note" text,
	"position_before" jsonb,
	"closed_at" timestamp with time zone,
	"idempotency_key" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	CONSTRAINT "firm_and_final_need_the_owner" CHECK ("app"."touch"."tone" not in ('firm', 'final') or "app"."touch"."status" not in ('queued', 'sending', 'sent') or ("app"."touch"."approved_by" = 'owner' and "app"."touch"."actor_user_id" is not null)),
	CONSTRAINT "queued_is_approved" CHECK ("app"."touch"."status" not in ('queued', 'sending', 'sent') or ("app"."touch"."approved_by" is not null and "app"."touch"."approved_at" is not null and "app"."touch"."scheduled_for" is not null)),
	CONSTRAINT "owner_approval_names_a_person" CHECK ("app"."touch"."approved_by" is distinct from 'owner' or "app"."touch"."actor_user_id" is not null),
	CONSTRAINT "tone_known" CHECK ("app"."touch"."tone" in ('friendly', 'standard', 'firm', 'final')),
	CONSTRAINT "step_range" CHECK ("app"."touch"."step" between 0 and 4)
);
--> statement-breakpoint
CREATE TABLE "app"."webhook_event" (
	"id" text PRIMARY KEY NOT NULL,
	"received_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "app"."workspace" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"owner_user_id" uuid NOT NULL,
	"owner_email" text NOT NULL,
	"owner_name" text DEFAULT '' NOT NULL,
	"company_name" text DEFAULT '' NOT NULL,
	"reply_to_email" text NOT NULL,
	"postal_address" text,
	"logo_version" integer,
	"brand_color" text,
	"timezone" text DEFAULT 'America/New_York' NOT NULL,
	"business_hours" jsonb DEFAULT '{"start":"09:00","end":"17:00"}'::jsonb NOT NULL,
	"currency" text DEFAULT 'usd' NOT NULL,
	"test_mode" boolean DEFAULT true NOT NULL,
	"went_live_at" timestamp with time zone,
	"undo_minutes" integer DEFAULT 15 NOT NULL,
	"amount_limit_cents" bigint DEFAULT 1000000 NOT NULL,
	"can_pause_work" boolean DEFAULT false NOT NULL,
	"late_fee_policy" text,
	"plan_status" text DEFAULT 'trialing' NOT NULL,
	"reminders_off_at" timestamp with time zone,
	"uncollectible_off_at" timestamp with time zone,
	"setup_done_at" timestamp with time zone,
	"created_at" timestamp with time zone NOT NULL,
	CONSTRAINT "undo_minutes_range" CHECK ("app"."workspace"."undo_minutes" between 0 and 120),
	CONSTRAINT "amount_limit_positive" CHECK ("app"."workspace"."amount_limit_cents" >= 0)
);
--> statement-breakpoint
CREATE TABLE "app"."workspace_logo" (
	"workspace_id" uuid PRIMARY KEY NOT NULL,
	"mime" text NOT NULL,
	"bytes" "bytea" NOT NULL,
	"updated_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
CREATE TABLE "app"."workspace_member" (
	"workspace_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"role" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	CONSTRAINT "workspace_member_workspace_id_user_id_pk" PRIMARY KEY("workspace_id","user_id")
);
--> statement-breakpoint
ALTER TABLE "app"."audit_log" ADD CONSTRAINT "audit_log_workspace_id_workspace_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "app"."workspace"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."client_event" ADD CONSTRAINT "client_event_workspace_id_workspace_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "app"."workspace"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."client_event" ADD CONSTRAINT "client_event_invoice_id_invoice_id_fk" FOREIGN KEY ("invoice_id") REFERENCES "app"."invoice"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."customer" ADD CONSTRAINT "customer_workspace_id_workspace_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "app"."workspace"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."event" ADD CONSTRAINT "event_workspace_id_workspace_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "app"."workspace"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."invoice" ADD CONSTRAINT "invoice_workspace_id_workspace_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "app"."workspace"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."invoice" ADD CONSTRAINT "invoice_customer_id_customer_id_fk" FOREIGN KEY ("customer_id") REFERENCES "app"."customer"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."owner_email" ADD CONSTRAINT "owner_email_workspace_id_workspace_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "app"."workspace"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."payment" ADD CONSTRAINT "payment_workspace_id_workspace_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "app"."workspace"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."payment" ADD CONSTRAINT "payment_invoice_id_invoice_id_fk" FOREIGN KEY ("invoice_id") REFERENCES "app"."invoice"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."sequence_step" ADD CONSTRAINT "sequence_step_workspace_id_workspace_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "app"."workspace"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."stripe_connection" ADD CONSTRAINT "stripe_connection_workspace_id_workspace_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "app"."workspace"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."subscription" ADD CONSTRAINT "subscription_workspace_id_workspace_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "app"."workspace"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."suppression" ADD CONSTRAINT "suppression_workspace_id_workspace_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "app"."workspace"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."tone_profile" ADD CONSTRAINT "tone_profile_workspace_id_workspace_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "app"."workspace"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."touch" ADD CONSTRAINT "touch_workspace_id_workspace_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "app"."workspace"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."touch" ADD CONSTRAINT "touch_invoice_id_invoice_id_fk" FOREIGN KEY ("invoice_id") REFERENCES "app"."invoice"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."touch" ADD CONSTRAINT "touch_customer_id_customer_id_fk" FOREIGN KEY ("customer_id") REFERENCES "app"."customer"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."workspace_logo" ADD CONSTRAINT "workspace_logo_workspace_id_workspace_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "app"."workspace"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."workspace_member" ADD CONSTRAINT "workspace_member_workspace_id_workspace_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "app"."workspace"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "audit_lead_created_at_index" ON "app"."audit_lead" USING btree ("created_at");--> statement-breakpoint
CREATE INDEX "audit_log_workspace_id_at_index" ON "app"."audit_log" USING btree ("workspace_id","at");--> statement-breakpoint
CREATE INDEX "audit_log_entity_entity_id_index" ON "app"."audit_log" USING btree ("entity","entity_id");--> statement-breakpoint
CREATE INDEX "client_event_workspace_id_handled_at_index" ON "app"."client_event" USING btree ("workspace_id","handled_at");--> statement-breakpoint
CREATE INDEX "client_event_invoice_id_created_at_index" ON "app"."client_event" USING btree ("invoice_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "client_event_workspace_id_external_id_index" ON "app"."client_event" USING btree ("workspace_id","external_id");--> statement-breakpoint
CREATE UNIQUE INDEX "customer_workspace_id_stripe_customer_id_index" ON "app"."customer" USING btree ("workspace_id","stripe_customer_id");--> statement-breakpoint
CREATE INDEX "event_name_at_index" ON "app"."event" USING btree ("name","at");--> statement-breakpoint
CREATE INDEX "event_workspace_id_name_index" ON "app"."event" USING btree ("workspace_id","name");--> statement-breakpoint
CREATE UNIQUE INDEX "invoice_workspace_id_stripe_invoice_id_index" ON "app"."invoice" USING btree ("workspace_id","stripe_invoice_id");--> statement-breakpoint
CREATE UNIQUE INDEX "invoice_page_id_index" ON "app"."invoice" USING btree ("page_id");--> statement-breakpoint
CREATE UNIQUE INDEX "invoice_reply_token_index" ON "app"."invoice" USING btree ("reply_token");--> statement-breakpoint
CREATE INDEX "invoice_workspace_id_status_due_date_index" ON "app"."invoice" USING btree ("workspace_id","status","due_date");--> statement-breakpoint
CREATE INDEX "invoice_customer_id_index" ON "app"."invoice" USING btree ("customer_id");--> statement-breakpoint
CREATE UNIQUE INDEX "owner_email_workspace_id_key_index" ON "app"."owner_email" USING btree ("workspace_id","key");--> statement-breakpoint
CREATE UNIQUE INDEX "payment_workspace_id_stripe_payment_id_index" ON "app"."payment" USING btree ("workspace_id","stripe_payment_id");--> statement-breakpoint
CREATE INDEX "payment_workspace_id_paid_at_index" ON "app"."payment" USING btree ("workspace_id","paid_at");--> statement-breakpoint
CREATE INDEX "payment_invoice_id_index" ON "app"."payment" USING btree ("invoice_id");--> statement-breakpoint
CREATE UNIQUE INDEX "suppression_workspace_id_email_index" ON "app"."suppression" USING btree ("workspace_id","email");--> statement-breakpoint
CREATE UNIQUE INDEX "touch_idempotency_key_index" ON "app"."touch" USING btree ("idempotency_key");--> statement-breakpoint
CREATE UNIQUE INDEX "touch_one_live_per_invoice" ON "app"."touch" USING btree ("invoice_id") WHERE "app"."touch"."status" in ('draft', 'queued', 'sending', 'snoozed');--> statement-breakpoint
CREATE INDEX "touch_status_scheduled_for_index" ON "app"."touch" USING btree ("status","scheduled_for");--> statement-breakpoint
CREATE INDEX "touch_workspace_id_status_index" ON "app"."touch" USING btree ("workspace_id","status");--> statement-breakpoint
CREATE INDEX "touch_invoice_id_sent_at_index" ON "app"."touch" USING btree ("invoice_id","sent_at");--> statement-breakpoint
CREATE INDEX "touch_provider_message_id_index" ON "app"."touch" USING btree ("provider_message_id");--> statement-breakpoint
CREATE UNIQUE INDEX "workspace_owner_user_id_index" ON "app"."workspace" USING btree ("owner_user_id");--> statement-breakpoint
CREATE INDEX "workspace_member_user_id_index" ON "app"."workspace_member" USING btree ("user_id");