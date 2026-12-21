-- Contract step for Card identifiers (#227), after #224's expand step
-- (0010) shipped in v0.5.0. Code from before it could still add Boards
-- without a key and Cards without a Board or number until v0.5.0 deployed,
-- so fill those in by 0010's rules first, then require them.
--
-- Board keys: the same backfill as 0010, which only touches Boards with no
-- key and skips keys the owner already has (keep both in step with `boardKey`
-- in src/features/board/board-key.ts).
DO $$
DECLARE
	b record;
	words text[];
	base text;
	stem text;
	candidate text;
	n integer;
BEGIN
	FOR b IN SELECT "id", "owner_id", "name" FROM "board" WHERE "key" IS NULL ORDER BY "created_at", "created_seq" LOOP
		words := array_remove(
			regexp_split_to_array(
				regexp_replace(normalize(b."name", NFKD), '[\u0300-\u036f]', '', 'g'),
				'[^A-Za-z0-9]+'
			),
			''
		);
		IF cardinality(words) = 1 THEN
			base := upper(left(words[1], 3));
		ELSE
			base := upper(coalesce(
				(SELECT string_agg(left(w, 1), '' ORDER BY i) FROM unnest(words) WITH ORDINALITY AS u(w, i)),
				''
			));
		END IF;
		base := left(base, 5);
		IF length(base) >= 2 AND NOT EXISTS (
			SELECT 1 FROM "board" WHERE "owner_id" = b."owner_id" AND "key" = base
		) THEN
			candidate := base;
		ELSE
			IF length(base) >= 2 THEN
				stem := base;
				n := 2;
			ELSE
				stem := 'B';
				n := 1;
			END IF;
			LOOP
				candidate := left(stem, 5 - length(n::text)) || n::text;
				EXIT WHEN NOT EXISTS (
					SELECT 1 FROM "board" WHERE "owner_id" = b."owner_id" AND "key" = candidate
				);
				n := n + 1;
			END LOOP;
		END IF;
		UPDATE "board" SET "key" = candidate WHERE "id" = b."id";
	END LOOP;
END $$;--> statement-breakpoint
-- A Card on a Board without its Board gets it.
UPDATE "card" SET "board_id" = "board_column"."board_id"
FROM "board_column"
WHERE "card"."column_id" = "board_column"."id"
	AND "board_column"."board_id" IS NOT NULL
	AND "card"."board_id" IS NULL;--> statement-breakpoint
-- A Card without a number takes the next ones after its Board's counter, in
-- 0010's order, so it never clashes with a number already given.
UPDATE "card" SET "number" = "numbered"."n"
FROM (
	SELECT "card"."id", "board"."last_card_number" + row_number() OVER (
		PARTITION BY "card"."board_id"
		ORDER BY "card"."created_at", "board_column"."position" COLLATE "C", "card"."position" COLLATE "C", "card"."id"
	) AS "n"
	FROM "card"
	JOIN "board_column" ON "board_column"."id" = "card"."column_id"
	JOIN "board" ON "board"."id" = "card"."board_id"
	WHERE "card"."number" IS NULL
) AS "numbered"
WHERE "card"."id" = "numbered"."id";--> statement-breakpoint
UPDATE "board" SET "last_card_number" = "numbered"."n"
FROM (SELECT "board_id", max("number") AS "n" FROM "card" WHERE "board_id" IS NOT NULL GROUP BY "board_id") AS "numbered"
WHERE "board"."id" = "numbered"."board_id" AND "board"."last_card_number" < "numbered"."n";--> statement-breakpoint
ALTER TABLE "board" ALTER COLUMN "key" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "card" ADD CONSTRAINT "card_board_id_number_check" CHECK (("card"."board_id" IS NULL) = ("card"."number" IS NULL));