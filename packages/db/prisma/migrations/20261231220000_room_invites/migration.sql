-- One code for editing and one for viewing, instead of one code whose meaning
-- could change after it was sent.
CREATE TABLE "RoomInvite" (
  "code" TEXT NOT NULL,
  "roomId" INTEGER NOT NULL,
  "role" "RoomRole" NOT NULL,

  CONSTRAINT "RoomInvite_pkey" PRIMARY KEY ("code"),
  CONSTRAINT "RoomInvite_role_check" CHECK ("role" <> 'OWNER')
);
CREATE UNIQUE INDEX "RoomInvite_roomId_role_key" ON "RoomInvite"("roomId", "role");
ALTER TABLE "RoomInvite" ADD CONSTRAINT "RoomInvite_roomId_fkey"
  FOREIGN KEY ("roomId") REFERENCES "Room"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Codes already sent keep working, and keep what they give today.
INSERT INTO "RoomInvite" ("code", "roomId", "role")
SELECT "joinCode", "id", "joinRole" FROM "Room";

-- The other code, made like in the migration that added the first one.
INSERT INTO "RoomInvite" ("code", "roomId", "role")
SELECT (
  SELECT string_agg(
    substr('0123456789ABCDEFGHJKMNPQRSTVWXYZ', (get_byte(random.bytes, i) & 31) + 1, 1),
    ''
  )
  FROM (
    SELECT decode(replace(gen_random_uuid()::text, '-', ''), 'hex') AS bytes
    WHERE "Room"."id" IS NOT NULL
  ) AS random,
  unnest(ARRAY[0, 1, 2, 3, 4, 5, 9, 10]) AS i
), "id", (CASE "joinRole" WHEN 'EDITOR' THEN 'VIEWER' ELSE 'EDITOR' END)::"RoomRole"
FROM "Room";

ALTER TABLE "Room" DROP COLUMN "joinCode", DROP COLUMN "joinRole";
