-- Someone's own rooms have different names, whatever the case or spacing.
-- Rooms of different people can still have the same one.
UPDATE "Room" SET "name" = btrim(regexp_replace("name", '\s+', ' ', 'g'))
WHERE "name" <> btrim(regexp_replace("name", '\s+', ' ', 'g'));

-- The oldest keeps its name. The others become "Physics (2)", "Physics (3)", ...
DO $$
DECLARE
  room RECORD;
  n INTEGER;
  candidate TEXT;
BEGIN
  FOR room IN
    SELECT "id", "adminId", "name" FROM (
      SELECT "id", "adminId", "name", row_number() OVER (
        PARTITION BY "adminId", lower("name") ORDER BY "id"
      ) AS place
      FROM "Room"
    ) numbered
    WHERE place > 1 ORDER BY "id"
  LOOP
    n := 2;
    LOOP
      -- Names have at most 50 characters.
      candidate := rtrim(left(room."name", 47 - length(n::text))) || ' (' || n || ')';
      EXIT WHEN NOT EXISTS (
        SELECT 1 FROM "Room"
        WHERE "adminId" = room."adminId" AND lower("name") = lower(candidate)
      );
      n := n + 1;
    END LOOP;
    UPDATE "Room" SET "name" = candidate WHERE "id" = room."id";
  END LOOP;
END $$;

CREATE UNIQUE INDEX "Room_adminId_name_key" ON "Room" ("adminId", lower("name"));
