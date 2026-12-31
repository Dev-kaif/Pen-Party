-- What someone drew in the canvas of another person stays when they delete
-- their account. It is only no longer known who drew it.
ALTER TABLE "CanvasOperation" DROP CONSTRAINT "CanvasOperation_actorId_fkey";
ALTER TABLE "CanvasOperation" ALTER COLUMN "actorId" DROP NOT NULL;
ALTER TABLE "CanvasOperation" ADD CONSTRAINT "CanvasOperation_actorId_fkey"
    FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
