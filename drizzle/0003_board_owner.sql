-- Boards made before owners have no User to belong to, and production holds
-- no real data yet (#110), so they go. The seed adds its Boards back, owned.
DELETE FROM "board";--> statement-breakpoint
ALTER TABLE "board" ADD COLUMN "owner_id" text;--> statement-breakpoint
ALTER TABLE "board" ADD CONSTRAINT "board_owner_id_user_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "board_owner_id_idx" ON "board" USING btree ("owner_id");
