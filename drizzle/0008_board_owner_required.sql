-- Contract step for Board owners (#119), after v0.2.0 shipped the nullable
-- column (0003) and code that always sets it. If a Board without an owner is
-- still there, this fails rather than deleting it.
ALTER TABLE "board" ALTER COLUMN "owner_id" SET NOT NULL;