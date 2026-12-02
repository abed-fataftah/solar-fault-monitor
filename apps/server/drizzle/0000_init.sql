CREATE TYPE "public"."fault_type" AS ENUM('overheat', 'low_output', 'panel_cut', 'shading', 'offline');--> statement-breakpoint
CREATE TYPE "public"."locale" AS ENUM('ar', 'en');--> statement-breakpoint
CREATE TABLE "board_state" (
	"id" smallint PRIMARY KEY DEFAULT 1 NOT NULL,
	"last_seen_at" timestamp with time zone,
	"last_demo" boolean DEFAULT false NOT NULL,
	"limits" jsonb,
	"limits_updated_at" timestamp with time zone,
	CONSTRAINT "board_state_single_row" CHECK ("board_state"."id" = 1)
);
--> statement-breakpoint
CREATE TABLE "faults" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "faults_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"type" "fault_type" NOT NULL,
	"demo" boolean NOT NULL,
	"trigger_value" real NOT NULL,
	"limit_value" real,
	"worst_value" real NOT NULL,
	"detected_at" timestamp with time zone NOT NULL,
	"opened_at" timestamp with time zone NOT NULL,
	"push_sent_at" timestamp with time zone,
	"cleared_at" timestamp with time zone,
	"open_reading_id" bigint,
	"clear_reading_id" bigint,
	CONSTRAINT "faults_cleared_after_opened" CHECK ("faults"."cleared_at" >= "faults"."opened_at")
);
--> statement-breakpoint
CREATE TABLE "push_subscriptions" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "push_subscriptions_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"endpoint" text NOT NULL,
	"p256dh" text NOT NULL,
	"auth" text NOT NULL,
	"locale" "locale" NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "push_subscriptions_endpoint_unique" UNIQUE("endpoint")
);
--> statement-breakpoint
CREATE TABLE "readings" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "readings_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"received_at" timestamp with time zone NOT NULL,
	"session_id" text NOT NULL,
	"seq" bigint NOT NULL,
	"voltage_v" real NOT NULL,
	"current_a" real NOT NULL,
	"temp_c" real NOT NULL,
	"light_pct" real NOT NULL,
	"dust_pct" real NOT NULL,
	"raw_voltage" smallint NOT NULL,
	"raw_current" smallint NOT NULL,
	"raw_temp" smallint NOT NULL,
	"raw_light" smallint NOT NULL,
	"raw_dust" smallint NOT NULL,
	"fault_mask" smallint NOT NULL,
	"dark" boolean NOT NULL,
	"demo" boolean NOT NULL,
	CONSTRAINT "readings_session_seq_unique" UNIQUE("session_id","seq"),
	CONSTRAINT "readings_raw_counts_check" CHECK ("readings"."raw_voltage" between 0 and 1023 and "readings"."raw_current" between 0 and 1023 and "readings"."raw_temp" between 0 and 1023 and "readings"."raw_light" between 0 and 1023 and "readings"."raw_dust" between 0 and 1023),
	CONSTRAINT "readings_fault_mask_check" CHECK ("readings"."fault_mask" between 0 and 15)
);
--> statement-breakpoint
CREATE TABLE "settings" (
	"id" smallint PRIMARY KEY DEFAULT 1 NOT NULL,
	"offline_after_s" integer DEFAULT 30 NOT NULL,
	"retention_days" integer DEFAULT 30 NOT NULL,
	CONSTRAINT "settings_single_row" CHECK ("settings"."id" = 1),
	CONSTRAINT "settings_offline_after_s_range" CHECK ("settings"."offline_after_s" between 10 and 600),
	CONSTRAINT "settings_retention_days_range" CHECK ("settings"."retention_days" between 1 and 365)
);
--> statement-breakpoint
ALTER TABLE "faults" ADD CONSTRAINT "faults_open_reading_id_readings_id_fk" FOREIGN KEY ("open_reading_id") REFERENCES "public"."readings"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "faults" ADD CONSTRAINT "faults_clear_reading_id_readings_id_fk" FOREIGN KEY ("clear_reading_id") REFERENCES "public"."readings"("id") ON DELETE restrict ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "faults_one_open_per_type" ON "faults" USING btree ("type") WHERE "faults"."cleared_at" is null;--> statement-breakpoint
CREATE INDEX "faults_opened_at_idx" ON "faults" USING btree ("opened_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "readings_received_at_idx" ON "readings" USING btree ("received_at" DESC NULLS LAST);--> statement-breakpoint
-- Seeds (spec 0002, AC-5): exactly one row each, with the column defaults.
INSERT INTO "board_state" ("id") VALUES (1);--> statement-breakpoint
INSERT INTO "settings" ("id") VALUES (1);
