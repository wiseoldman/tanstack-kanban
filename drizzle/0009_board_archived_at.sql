-- Expand step for archiving Boards (#209): null means active, so every
-- existing Board stays active, and code already deployed ignores the column.
ALTER TABLE "board" ADD COLUMN "archived_at" timestamp with time zone;
