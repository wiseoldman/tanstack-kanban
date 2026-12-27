CREATE TABLE "card_comment" (
	"id" bigint PRIMARY KEY DEFAULT nextval('card_activity_id_seq') NOT NULL,
	"card_id" uuid NOT NULL,
	"user_id" text NOT NULL,
	"body" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "card_comment" ADD CONSTRAINT "card_comment_card_id_card_id_fk" FOREIGN KEY ("card_id") REFERENCES "public"."card"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "card_comment" ADD CONSTRAINT "card_comment_user_id_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "card_comment_card_id_id_idx" ON "card_comment" USING btree ("card_id","id");--> statement-breakpoint
CREATE INDEX "card_comment_user_id_idx" ON "card_comment" USING btree ("user_id");