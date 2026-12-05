CREATE TYPE "public"."eval_quiet_scenario" AS ENUM('room_light', 'sun', 'dusk', 'full_cover', 'hand_wave');--> statement-breakpoint
CREATE TYPE "public"."eval_run_kind" AS ENUM('trial', 'quiet');--> statement-breakpoint
CREATE TYPE "public"."push_event" AS ENUM('started', 'cleared');--> statement-breakpoint
CREATE TYPE "public"."push_platform" AS ENUM('ios', 'android', 'other');--> statement-breakpoint
CREATE TABLE "eval_runs" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "eval_runs_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"session_id" bigint NOT NULL,
	"kind" "eval_run_kind" NOT NULL,
	"expected_type" "fault_type",
	"demo" boolean,
	"method" text,
	"chain_from" bigint,
	"quiet_scenario" "eval_quiet_scenario",
	"window_s" integer,
	"clear_window_s" integer,
	"started_at" timestamp with time zone NOT NULL,
	"restored_at" timestamp with time zone,
	"ended_at" timestamp with time zone,
	"aborted" boolean DEFAULT false NOT NULL,
	"invalid" boolean DEFAULT false NOT NULL,
	"invalid_reason" text,
	"note" text,
	CONSTRAINT "eval_runs_kind_fields" CHECK (("eval_runs"."kind" = 'trial' and "eval_runs"."expected_type" is not null and "eval_runs"."demo" is not null and "eval_runs"."method" is not null and "eval_runs"."window_s" is not null and "eval_runs"."clear_window_s" is not null and "eval_runs"."quiet_scenario" is null)
        or ("eval_runs"."kind" = 'quiet' and "eval_runs"."quiet_scenario" is not null and "eval_runs"."expected_type" is null and "eval_runs"."demo" is null and "eval_runs"."method" is null and "eval_runs"."chain_from" is null and "eval_runs"."window_s" is null and "eval_runs"."clear_window_s" is null and "eval_runs"."restored_at" is null)),
	CONSTRAINT "eval_runs_chain_only_demo" CHECK ("eval_runs"."chain_from" is null or "eval_runs"."demo"),
	CONSTRAINT "eval_runs_offline_not_demo" CHECK ("eval_runs"."expected_type" <> 'offline' or not "eval_runs"."demo"),
	CONSTRAINT "eval_runs_method_length" CHECK ("eval_runs"."method" is null or char_length("eval_runs"."method") between 1 and 80),
	CONSTRAINT "eval_runs_windows_positive" CHECK ("eval_runs"."window_s" > 0 and "eval_runs"."clear_window_s" > 0),
	CONSTRAINT "eval_runs_restored_after_started" CHECK ("eval_runs"."restored_at" >= "eval_runs"."started_at"),
	CONSTRAINT "eval_runs_ended_after_started" CHECK ("eval_runs"."ended_at" >= "eval_runs"."started_at"),
	CONSTRAINT "eval_runs_invalid_reason" CHECK ("eval_runs"."invalid" = ("eval_runs"."invalid_reason" is not null)),
	CONSTRAINT "eval_runs_invalid_only_ended" CHECK (not "eval_runs"."invalid" or "eval_runs"."ended_at" is not null)
);
--> statement-breakpoint
CREATE TABLE "eval_sessions" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "eval_sessions_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"label" text NOT NULL,
	"note" text,
	"started_at" timestamp with time zone NOT NULL,
	"ended_at" timestamp with time zone,
	"limits" jsonb,
	"offline_after_s" integer NOT NULL,
	"excluded" boolean DEFAULT false NOT NULL,
	"exclude_reason" text,
	CONSTRAINT "eval_sessions_label_length" CHECK (char_length("eval_sessions"."label") between 1 and 80),
	CONSTRAINT "eval_sessions_ended_after_started" CHECK ("eval_sessions"."ended_at" >= "eval_sessions"."started_at"),
	CONSTRAINT "eval_sessions_exclude_reason" CHECK ("eval_sessions"."excluded" = ("eval_sessions"."exclude_reason" is not null))
);
--> statement-breakpoint
CREATE TABLE "push_receipts" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "push_receipts_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"fault_id" bigint NOT NULL,
	"subscription_id" bigint,
	"event" "push_event" NOT NULL,
	"platform" "push_platform" NOT NULL,
	"received_at" timestamp with time zone NOT NULL,
	CONSTRAINT "push_receipts_once" UNIQUE("fault_id","subscription_id","event")
);
--> statement-breakpoint
CREATE TABLE "push_sends" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "push_sends_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"fault_id" bigint NOT NULL,
	"subscription_id" bigint,
	"platform" "push_platform" NOT NULL,
	"event" "push_event" NOT NULL,
	"attempt" smallint NOT NULL,
	"sent_at" timestamp with time zone NOT NULL,
	"status_code" smallint,
	"accepted" boolean NOT NULL,
	CONSTRAINT "push_sends_attempt_check" CHECK ("push_sends"."attempt" in (1, 2))
);
--> statement-breakpoint
ALTER TABLE "push_subscriptions" ADD COLUMN "platform" "push_platform" DEFAULT 'other' NOT NULL;--> statement-breakpoint
ALTER TABLE "eval_runs" ADD CONSTRAINT "eval_runs_session_id_eval_sessions_id_fk" FOREIGN KEY ("session_id") REFERENCES "public"."eval_sessions"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "eval_runs" ADD CONSTRAINT "eval_runs_chain_from_eval_runs_id_fk" FOREIGN KEY ("chain_from") REFERENCES "public"."eval_runs"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "push_receipts" ADD CONSTRAINT "push_receipts_fault_id_faults_id_fk" FOREIGN KEY ("fault_id") REFERENCES "public"."faults"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "push_receipts" ADD CONSTRAINT "push_receipts_subscription_id_push_subscriptions_id_fk" FOREIGN KEY ("subscription_id") REFERENCES "public"."push_subscriptions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "push_sends" ADD CONSTRAINT "push_sends_fault_id_faults_id_fk" FOREIGN KEY ("fault_id") REFERENCES "public"."faults"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "push_sends" ADD CONSTRAINT "push_sends_subscription_id_push_subscriptions_id_fk" FOREIGN KEY ("subscription_id") REFERENCES "public"."push_subscriptions"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "eval_runs_session_id_idx" ON "eval_runs" USING btree ("session_id");--> statement-breakpoint
CREATE UNIQUE INDEX "eval_runs_one_open" ON "eval_runs" USING btree ((true)) WHERE "eval_runs"."ended_at" is null;--> statement-breakpoint
CREATE UNIQUE INDEX "eval_sessions_one_open" ON "eval_sessions" USING btree ((true)) WHERE "eval_sessions"."ended_at" is null;--> statement-breakpoint
CREATE INDEX "push_receipts_received_at_idx" ON "push_receipts" USING btree ("received_at");--> statement-breakpoint
CREATE INDEX "push_sends_fault_id_idx" ON "push_sends" USING btree ("fault_id");