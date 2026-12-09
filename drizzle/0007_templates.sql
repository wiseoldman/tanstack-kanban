CREATE TABLE "template" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"owner_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_seq" bigint GENERATED ALWAYS AS IDENTITY (sequence name "template_created_seq_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "board_column" ALTER COLUMN "board_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "label" ALTER COLUMN "board_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "board_column" ADD COLUMN "template_id" uuid;--> statement-breakpoint
ALTER TABLE "label" ADD COLUMN "template_id" uuid;--> statement-breakpoint
ALTER TABLE "template" ADD CONSTRAINT "template_owner_id_user_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "template_owner_id_idx" ON "template" USING btree ("owner_id");--> statement-breakpoint
ALTER TABLE "board_column" ADD CONSTRAINT "board_column_template_id_template_id_fk" FOREIGN KEY ("template_id") REFERENCES "public"."template"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "label" ADD CONSTRAINT "label_template_id_template_id_fk" FOREIGN KEY ("template_id") REFERENCES "public"."template"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE UNIQUE INDEX "label_template_id_name_key" ON "label" USING btree ("template_id",lower("name"));--> statement-breakpoint
ALTER TABLE "board_column" ADD CONSTRAINT "board_column_template_id_position_key" UNIQUE("template_id","position");--> statement-breakpoint
ALTER TABLE "board_column" ADD CONSTRAINT "board_column_board_or_template_check" CHECK (num_nonnulls("board_column"."board_id", "board_column"."template_id") = 1);--> statement-breakpoint
ALTER TABLE "label" ADD CONSTRAINT "label_board_or_template_check" CHECK (num_nonnulls("label"."board_id", "label"."template_id") = 1);