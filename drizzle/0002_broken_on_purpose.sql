-- Throwaway: fails on purpose to prove a failed migration stops a preview deploy (#17). Never merge.
ALTER TABLE "table_that_does_not_exist" ADD COLUMN "x" text;
