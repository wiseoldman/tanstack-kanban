-- Contract step for Workspaces (#365): a Board or Template written without one
-- by code from before #360 goes in its owner's oldest, and the references
-- become required.
-- Owners with none get "Personal", with the id `defaultWorkspace`
-- (src/features/workspaces/queries.ts) gives it; keep the two in step.
INSERT INTO "workspace" ("id", "name", "owner_id")
SELECT md5('workspace:' || "owner_id")::uuid, 'Personal', "owner_id" FROM (
	SELECT "owner_id" FROM "board" WHERE "workspace_id" IS NULL
	UNION
	SELECT "owner_id" FROM "template" WHERE "workspace_id" IS NULL
) AS "missing"
WHERE NOT EXISTS (
	SELECT 1 FROM "workspace" WHERE "workspace"."owner_id" = "missing"."owner_id"
)
-- The running app may make the same one meanwhile.
ON CONFLICT ("id") DO NOTHING;--> statement-breakpoint
UPDATE "board" SET "workspace_id" = (
	SELECT "id" FROM "workspace" WHERE "workspace"."owner_id" = "board"."owner_id"
	ORDER BY "created_at", "created_seq" LIMIT 1
) WHERE "workspace_id" IS NULL;--> statement-breakpoint
UPDATE "template" SET "workspace_id" = (
	SELECT "id" FROM "workspace" WHERE "workspace"."owner_id" = "template"."owner_id"
	ORDER BY "created_at", "created_seq" LIMIT 1
) WHERE "workspace_id" IS NULL;--> statement-breakpoint
ALTER TABLE "board" ALTER COLUMN "workspace_id" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "template" ALTER COLUMN "workspace_id" SET NOT NULL;
