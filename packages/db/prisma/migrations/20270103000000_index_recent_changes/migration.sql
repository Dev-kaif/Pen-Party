-- The dashboard asks which canvases changed in the last minutes.
CREATE INDEX "CanvasOperation_canvasId_createdAt_idx" ON "CanvasOperation"("canvasId", "createdAt");
