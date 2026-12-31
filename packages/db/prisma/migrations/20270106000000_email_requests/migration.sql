-- How many emails were asked for lately, for whom and by whom, as hashes.
CREATE TABLE "EmailRequest" (
    "id" SERIAL NOT NULL,
    "recipient" TEXT NOT NULL,
    "sender" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "EmailRequest_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "EmailRequest_createdAt_idx" ON "EmailRequest"("createdAt");
