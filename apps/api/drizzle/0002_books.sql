CREATE TYPE "public"."rule_direction" AS ENUM('in', 'out');--> statement-breakpoint
ALTER TABLE "accounts" ADD COLUMN "book" text DEFAULT '개인' NOT NULL;--> statement-breakpoint
ALTER TABLE "category_rules" ADD COLUMN "direction" "rule_direction";--> statement-breakpoint
ALTER TABLE "category_rules" ADD COLUMN "min_amount" bigint;--> statement-breakpoint
ALTER TABLE "category_rules" ADD COLUMN "max_amount" bigint;--> statement-breakpoint
ALTER TABLE "category_rules" ADD COLUMN "book" text;--> statement-breakpoint
ALTER TABLE "category_rules" ADD COLUMN "source_prefix" text;--> statement-breakpoint
ALTER TABLE "category_rules" ADD COLUMN "counter_book" text;