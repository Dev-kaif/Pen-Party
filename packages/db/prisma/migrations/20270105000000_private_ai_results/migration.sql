-- What people ask the AI is for them alone until they keep the result.
ALTER TABLE "ChatMessage" ADD COLUMN "isPrivate" BOOLEAN NOT NULL DEFAULT false;
