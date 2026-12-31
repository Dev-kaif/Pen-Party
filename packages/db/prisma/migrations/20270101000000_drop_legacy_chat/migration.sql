-- Drawings were once saved as rows of "Chat". They live in "CanvasElement" now.
-- Never throws away old drawings: stops while there still are any.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM "Chat") THEN
    RAISE EXCEPTION 'The old "Chat" table still has rows. Import them with "pnpm --filter @repo/db backfill:legacy-canvas" from commit 5434b26, back up and empty the table, then migrate again.';
  END IF;
END $$;

DROP TABLE "Chat";
