ALTER TABLE "user_settings" ADD COLUMN "fixed_income_since" date;--> statement-breakpoint
-- Existing setups start counting today (in each user's timezone): no card or auto
-- registration appears for a past month the old rules had already given up on.
UPDATE "user_settings" SET "fixed_income_since" = (now() AT TIME ZONE "timezone")::date WHERE "fixed_income_amount" IS NOT NULL;
