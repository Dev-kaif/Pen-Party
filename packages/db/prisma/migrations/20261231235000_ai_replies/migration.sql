-- What the AI answered, as data. Set only on messages from the AI.
ALTER TABLE "ChatMessage" ADD COLUMN "reply" JSONB;
-- The command an AI message answers, or the solution a question is about.
ALTER TABLE "ChatMessage" ADD COLUMN "replyToId" INTEGER;
ALTER TABLE "ChatMessage" ADD CONSTRAINT "ChatMessage_replyToId_fkey"
  FOREIGN KEY ("replyToId") REFERENCES "ChatMessage"("id") ON DELETE CASCADE ON UPDATE CASCADE;
CREATE INDEX "ChatMessage_replyToId_idx" ON "ChatMessage"("replyToId");
