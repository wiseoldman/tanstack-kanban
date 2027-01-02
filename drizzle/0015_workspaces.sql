-- Expand step for Workspaces (#360): every User gets a "Personal" Workspace
-- holding their Boards and Templates. The references stay nullable, so code
-- already deployed keeps adding both without one; #365 makes them required.
CREATE TABLE "workspace" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"owner_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"created_seq" bigint GENERATED ALWAYS AS IDENTITY (sequence name "workspace_created_seq_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "board" ADD COLUMN "workspace_id" uuid;--> statement-breakpoint
ALTER TABLE "template" ADD COLUMN "workspace_id" uuid;--> statement-breakpoint
ALTER TABLE "workspace" ADD CONSTRAINT "workspace_owner_id_user_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "workspace_owner_id_idx" ON "workspace" USING btree ("owner_id");--> statement-breakpoint
ALTER TABLE "board" ADD CONSTRAINT "board_workspace_id_workspace_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspace"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "template" ADD CONSTRAINT "template_workspace_id_workspace_id_fk" FOREIGN KEY ("workspace_id") REFERENCES "public"."workspace"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "board_workspace_id_idx" ON "board" USING btree ("workspace_id");--> statement-breakpoint
CREATE INDEX "template_workspace_id_idx" ON "template" USING btree ("workspace_id");--> statement-breakpoint
-- The id is the one `defaultWorkspace` (src/features/workspaces/queries.ts)
-- gives a User's first Workspace; keep the two in step.
INSERT INTO "workspace" ("id", "name", "owner_id")
SELECT md5('workspace:' || "id")::uuid, 'Personal', "id" FROM "user";--> statement-breakpoint
UPDATE "board" SET "workspace_id" = md5('workspace:' || "owner_id")::uuid;--> statement-breakpoint
UPDATE "template" SET "workspace_id" = md5('workspace:' || "owner_id")::uuid;
