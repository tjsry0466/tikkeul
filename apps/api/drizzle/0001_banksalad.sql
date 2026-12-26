ALTER TYPE "public"."account_kind" ADD VALUE 'other';--> statement-breakpoint
ALTER TYPE "public"."category_source" ADD VALUE 'source';--> statement-breakpoint
ALTER TABLE "import_batches" ALTER COLUMN "account_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "transactions" ADD COLUMN "source_category" text;--> statement-breakpoint
ALTER TABLE "transactions" ADD COLUMN "missing_since" timestamp with time zone;