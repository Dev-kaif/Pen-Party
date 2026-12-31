-- Messages between people. The older "Chat" table holds drawings.
CREATE TABLE "ChatMessage" (
  "id" SERIAL NOT NULL,
  "roomId" INTEGER NOT NULL,
  "userId" INTEGER NOT NULL,
  "clientId" TEXT NOT NULL,
  "text" VARCHAR(1000) NOT NULL,
  "command" TEXT,
  "elementIds" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "ChatMessage_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "ChatMessage_roomId_id_idx" ON "ChatMessage"("roomId", "id");
CREATE UNIQUE INDEX "ChatMessage_userId_clientId_key" ON "ChatMessage"("userId", "clientId");
ALTER TABLE "ChatMessage" ADD CONSTRAINT "ChatMessage_roomId_fkey"
  FOREIGN KEY ("roomId") REFERENCES "Room"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "ChatMessage" ADD CONSTRAINT "ChatMessage_userId_fkey"
  FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- The last message each member has seen.
ALTER TABLE "RoomMember" ADD COLUMN "chatReadId" INTEGER NOT NULL DEFAULT 0;
