CREATE TABLE "budget" (
	"id" uuid PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"name" text NOT NULL,
	"kind" text NOT NULL,
	"percentage" numeric(5, 2) NOT NULL,
	"role" text,
	"status" text NOT NULL,
	"sort_order" smallint NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "budget_user_id_id_key" UNIQUE("user_id","id"),
	CONSTRAINT "budget_kind_check" CHECK ("budget"."kind" IN ('spending', 'savings')),
	CONSTRAINT "budget_role_check" CHECK ("budget"."role" IN ('investment')),
	CONSTRAINT "budget_status_check" CHECK ("budget"."status" IN ('active', 'archived')),
	CONSTRAINT "budget_percentage_check" CHECK ("budget"."percentage" BETWEEN 0 AND 100)
);
--> statement-breakpoint
CREATE TABLE "fixed_income_period" (
	"user_id" text NOT NULL,
	"period" text NOT NULL,
	"status" text NOT NULL,
	"income_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "fixed_income_period_pkey" PRIMARY KEY("user_id","period"),
	CONSTRAINT "fixed_income_period_status_check" CHECK ("fixed_income_period"."status" IN ('registered', 'skipped')),
	CONSTRAINT "fixed_income_period_format_check" CHECK ("fixed_income_period"."period" ~ '^[0-9]{4}-(0[1-9]|1[0-2])$')
);
--> statement-breakpoint
CREATE TABLE "income" (
	"id" uuid PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"amount" numeric(20, 4) NOT NULL,
	"currency" text NOT NULL,
	"received_on" date NOT NULL,
	"source" text NOT NULL,
	"distribution_mode" text NOT NULL,
	"target_budget_id" uuid,
	"note" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"voided_at" timestamp with time zone,
	"void_reason" text,
	CONSTRAINT "income_user_id_id_key" UNIQUE("user_id","id"),
	CONSTRAINT "income_amount_check" CHECK ("income"."amount" > 0),
	CONSTRAINT "income_currency_check" CHECK ("income"."currency" IN ('COP', 'USD')),
	CONSTRAINT "income_source_check" CHECK ("income"."source" IN ('manual', 'fixed_auto', 'fixed_confirmed')),
	CONSTRAINT "income_mode_check" CHECK ("income"."distribution_mode" IN ('all', 'single', 'none')),
	CONSTRAINT "income_target_check" CHECK (("income"."target_budget_id" IS NOT NULL) = ("income"."distribution_mode" = 'single'))
);
--> statement-breakpoint
CREATE TABLE "ledger_entry" (
	"id" uuid PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"budget_id" uuid,
	"type" text NOT NULL,
	"amount" numeric(20, 4) NOT NULL,
	"currency" text NOT NULL,
	"occurred_on" date NOT NULL,
	"income_id" uuid,
	"transfer_group_id" uuid,
	"note" text DEFAULT '' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"voided_at" timestamp with time zone,
	"void_reason" text,
	CONSTRAINT "ledger_entry_type_check" CHECK ("ledger_entry"."type" IN ('allocation', 'expense', 'transfer_in', 'transfer_out', 'savings_withdrawal', 'unrecorded_adjustment', 'investment_funding', 'portfolio_return')),
	CONSTRAINT "ledger_entry_currency_check" CHECK ("ledger_entry"."currency" IN ('COP', 'USD')),
	CONSTRAINT "ledger_entry_sign_check" CHECK (("ledger_entry"."type" IN ('allocation', 'transfer_in', 'portfolio_return') AND "ledger_entry"."amount" > 0) OR ("ledger_entry"."type" IN ('expense', 'transfer_out', 'savings_withdrawal', 'unrecorded_adjustment', 'investment_funding') AND "ledger_entry"."amount" < 0))
);
--> statement-breakpoint
CREATE TABLE "savings_goal" (
	"id" uuid PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"budget_id" uuid NOT NULL,
	"target_amount" numeric(20, 4) NOT NULL,
	"status" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"completed_at" timestamp with time zone,
	"acknowledged_at" timestamp with time zone,
	CONSTRAINT "savings_goal_status_check" CHECK ("savings_goal"."status" IN ('active', 'completed', 'cancelled')),
	CONSTRAINT "savings_goal_target_check" CHECK ("savings_goal"."target_amount" > 0)
);
--> statement-breakpoint
ALTER TABLE "budget" ADD CONSTRAINT "budget_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fixed_income_period" ADD CONSTRAINT "fixed_income_period_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "fixed_income_period" ADD CONSTRAINT "fixed_income_period_income_fk" FOREIGN KEY ("user_id","income_id") REFERENCES "public"."income"("user_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "income" ADD CONSTRAINT "income_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "income" ADD CONSTRAINT "income_target_budget_fk" FOREIGN KEY ("user_id","target_budget_id") REFERENCES "public"."budget"("user_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ledger_entry" ADD CONSTRAINT "ledger_entry_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ledger_entry" ADD CONSTRAINT "ledger_entry_budget_fk" FOREIGN KEY ("user_id","budget_id") REFERENCES "public"."budget"("user_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ledger_entry" ADD CONSTRAINT "ledger_entry_income_fk" FOREIGN KEY ("user_id","income_id") REFERENCES "public"."income"("user_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "savings_goal" ADD CONSTRAINT "savings_goal_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "savings_goal" ADD CONSTRAINT "savings_goal_budget_fk" FOREIGN KEY ("user_id","budget_id") REFERENCES "public"."budget"("user_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "budget_one_active_investment_idx" ON "budget" USING btree ("user_id") WHERE "budget"."role" = 'investment' AND "budget"."status" = 'active';--> statement-breakpoint
CREATE INDEX "budget_user_status_sort_idx" ON "budget" USING btree ("user_id","status","sort_order");--> statement-breakpoint
CREATE INDEX "income_user_received_idx" ON "income" USING btree ("user_id","received_on");--> statement-breakpoint
CREATE INDEX "ledger_entry_user_budget_idx" ON "ledger_entry" USING btree ("user_id","budget_id");--> statement-breakpoint
CREATE INDEX "ledger_entry_user_occurred_idx" ON "ledger_entry" USING btree ("user_id","occurred_on");--> statement-breakpoint
CREATE INDEX "ledger_entry_user_income_idx" ON "ledger_entry" USING btree ("user_id","income_id");--> statement-breakpoint
CREATE UNIQUE INDEX "savings_goal_one_active_idx" ON "savings_goal" USING btree ("budget_id") WHERE "savings_goal"."status" = 'active';--> statement-breakpoint
CREATE INDEX "savings_goal_user_status_idx" ON "savings_goal" USING btree ("user_id","status");