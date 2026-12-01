CREATE TABLE "user_secret" (
	"user_id" text NOT NULL,
	"provider" text NOT NULL,
	"ciphertext" "bytea" NOT NULL,
	"iv" "bytea" NOT NULL,
	"auth_tag" "bytea" NOT NULL,
	"key_version" smallint NOT NULL,
	"last4" text NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "user_secret_user_id_provider_pk" PRIMARY KEY("user_id","provider"),
	CONSTRAINT "user_secret_provider_check" CHECK ("user_secret"."provider" IN ('profit', 'anthropic'))
);
--> statement-breakpoint
CREATE TABLE "user_settings" (
	"user_id" text PRIMARY KEY NOT NULL,
	"base_currency" text NOT NULL,
	"timezone" text NOT NULL,
	"fixed_income_amount" numeric(20, 4),
	"fixed_income_day" smallint,
	"fixed_income_auto" boolean DEFAULT false NOT NULL,
	"review_every_days" smallint DEFAULT 14 NOT NULL,
	"theme" text NOT NULL,
	"ai_model" text NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "user_settings_base_currency_check" CHECK ("user_settings"."base_currency" IN ('COP', 'USD')),
	CONSTRAINT "user_settings_theme_check" CHECK ("user_settings"."theme" IN ('light', 'dark', 'system')),
	CONSTRAINT "user_settings_ai_model_check" CHECK ("user_settings"."ai_model" IN ('claude-opus-5-5', 'claude-sonnet-5-5', 'claude-haiku-5-5')),
	CONSTRAINT "user_settings_fixed_income_amount_check" CHECK ("user_settings"."fixed_income_amount" > 0),
	CONSTRAINT "user_settings_fixed_income_day_check" CHECK ("user_settings"."fixed_income_day" BETWEEN 1 AND 31),
	CONSTRAINT "user_settings_fixed_income_pair_check" CHECK (("user_settings"."fixed_income_amount" IS NULL) = ("user_settings"."fixed_income_day" IS NULL)),
	CONSTRAINT "user_settings_review_every_days_check" CHECK ("user_settings"."review_every_days" BETWEEN 1 AND 90)
);
--> statement-breakpoint
ALTER TABLE "user_secret" ADD CONSTRAINT "user_secret_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "user_settings" ADD CONSTRAINT "user_settings_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;