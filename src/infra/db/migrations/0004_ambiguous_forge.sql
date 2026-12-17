CREATE TABLE "month_close" (
	"user_id" text NOT NULL,
	"period" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "month_close_pkey" PRIMARY KEY("user_id","period"),
	CONSTRAINT "month_close_period_check" CHECK ("month_close"."period" ~ '^[0-9]{4}-(0[1-9]|1[0-2])$')
);
--> statement-breakpoint
CREATE TABLE "review_item" (
	"id" uuid PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"budget_id" uuid,
	"period" text NOT NULL,
	"amount" numeric(20, 4) NOT NULL,
	"status" text NOT NULL,
	"next_remind_on" date,
	"resolved_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "review_item_user_budget_period_unique" UNIQUE NULLS NOT DISTINCT("user_id","budget_id","period"),
	CONSTRAINT "review_item_amount_check" CHECK ("review_item"."amount" > 0),
	CONSTRAINT "review_item_status_check" CHECK ("review_item"."status" IN ('pending', 'moved', 'kept', 'written_off', 'superseded')),
	CONSTRAINT "review_item_period_check" CHECK ("review_item"."period" ~ '^[0-9]{4}-(0[1-9]|1[0-2])$')
);
--> statement-breakpoint
ALTER TABLE "month_close" ADD CONSTRAINT "month_close_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "review_item" ADD CONSTRAINT "review_item_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "review_item" ADD CONSTRAINT "review_item_budget_fk" FOREIGN KEY ("user_id","budget_id") REFERENCES "public"."budget"("user_id","id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "review_item_user_status_idx" ON "review_item" USING btree ("user_id","status");