-- The name becomes a label. A secret code decides who can join instead.
DROP INDEX "Room_slug_key";
ALTER TABLE "Room" RENAME COLUMN "slug" TO "name";

ALTER TABLE "Room" ADD COLUMN "joinCode" TEXT;
ALTER TABLE "Room" ADD COLUMN "joinRole" "RoomRole" NOT NULL DEFAULT 'EDITOR';

-- Eight characters from the random bytes of a UUID. Bytes 6 to 8 are left out,
-- because parts of them are fixed.
UPDATE "Room" SET "joinCode" = (
  SELECT string_agg(
    substr('0123456789ABCDEFGHJKMNPQRSTVWXYZ', (get_byte(random.bytes, i) & 31) + 1, 1),
    ''
  )
  FROM (
    SELECT decode(replace(gen_random_uuid()::text, '-', ''), 'hex') AS bytes
    WHERE "Room"."id" IS NOT NULL
  ) AS random,
  unnest(ARRAY[0, 1, 2, 3, 4, 5, 9, 10]) AS i
);

ALTER TABLE "Room" ALTER COLUMN "joinCode" SET NOT NULL;
CREATE UNIQUE INDEX "Room_joinCode_key" ON "Room"("joinCode");

-- Nobody can join without the code any more, so no room is public.
ALTER TABLE "Room" DROP COLUMN "visibility";
DROP TYPE "RoomVisibility";
