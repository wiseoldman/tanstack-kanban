-- Expand step for Card identifiers (#224): a Board key, a Card number and
-- the Board's counter. Key and number stay nullable, so code already
-- deployed keeps adding Boards and Cards without them; #227 makes them
-- required. Unique constraints let nulls repeat.
ALTER TABLE "board" ADD COLUMN "key" text;--> statement-breakpoint
ALTER TABLE "board" ADD COLUMN "last_card_number" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "card" ADD COLUMN "board_id" uuid;--> statement-breakpoint
ALTER TABLE "card" ADD COLUMN "number" integer;--> statement-breakpoint
ALTER TABLE "board" ADD CONSTRAINT "board_owner_id_key_key" UNIQUE("owner_id","key");--> statement-breakpoint
ALTER TABLE "board_column" ADD CONSTRAINT "board_column_id_board_id_key" UNIQUE("id","board_id");--> statement-breakpoint
ALTER TABLE "card" ADD CONSTRAINT "card_column_id_board_id_fk" FOREIGN KEY ("column_id","board_id") REFERENCES "public"."board_column"("id","board_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "card" ADD CONSTRAINT "card_board_id_number_key" UNIQUE("board_id","number");--> statement-breakpoint
-- Backfill: every Board gets a key by the rules of `boardKey`
-- (src/features/board/board-key.ts; keep the two in step), oldest first, so
-- in a clash the older Board keeps the plain key.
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
-- Every Card on a Board gets that Board, and its number in creation order
-- (ties, like Cards copied from a Template together, in board order).
UPDATE "card" SET "board_id" = "board_column"."board_id"
FROM "board_column"
WHERE "card"."column_id" = "board_column"."id" AND "board_column"."board_id" IS NOT NULL;--> statement-breakpoint
UPDATE "card" SET "number" = "numbered"."n"
FROM (
	SELECT "card"."id", row_number() OVER (
		PARTITION BY "card"."board_id"
		ORDER BY "card"."created_at", "board_column"."position" COLLATE "C", "card"."position" COLLATE "C", "card"."id"
	) AS "n"
	FROM "card" JOIN "board_column" ON "board_column"."id" = "card"."column_id"
	WHERE "card"."board_id" IS NOT NULL
) AS "numbered"
WHERE "card"."id" = "numbered"."id";--> statement-breakpoint
UPDATE "board" SET "last_card_number" = "numbered"."n"
FROM (SELECT "board_id", max("number") AS "n" FROM "card" WHERE "board_id" IS NOT NULL GROUP BY "board_id") AS "numbered"
WHERE "board"."id" = "numbered"."board_id";
