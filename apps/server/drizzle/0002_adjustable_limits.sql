ALTER TABLE "settings" ADD COLUMN "overheat_c" real;--> statement-breakpoint
ALTER TABLE "settings" ADD COLUMN "low_output_w" real;--> statement-breakpoint
ALTER TABLE "settings" ADD COLUMN "shading_pct" real;--> statement-breakpoint
ALTER TABLE "settings" ADD COLUMN "updated_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "settings" ADD CONSTRAINT "settings_overheat_c_range" CHECK ("settings"."overheat_c" between 30 and 80);--> statement-breakpoint
ALTER TABLE "settings" ADD CONSTRAINT "settings_low_output_w_range" CHECK ("settings"."low_output_w" between 0.5 and 20);--> statement-breakpoint
ALTER TABLE "settings" ADD CONSTRAINT "settings_shading_pct_range" CHECK ("settings"."shading_pct" between 15 and 54);--> statement-breakpoint
ALTER TABLE "settings" ADD CONSTRAINT "settings_board_limits_together" CHECK (num_nonnulls("settings"."overheat_c", "settings"."low_output_w", "settings"."shading_pct") in (0, 3));