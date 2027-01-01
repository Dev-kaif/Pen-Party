import {
  applyMutation,
  changedId,
  isSame,
  type Mutation,
} from "@repo/common/mutations";
import { client } from "./index.js";
import type { Prisma, RoomRole } from "./generated/prisma/client.js";

export type CanvasMutation = Mutation;

type OperationResult = {
  operationId: string;
  revision: number;
  duplicate?: boolean;
  unchanged?: boolean;
};

export type PersistCanvasResult = {
  allowed: boolean;
  conflict?: boolean;
  role?: RoomRole;
  roles: Map<number, RoomRole>;
  revision: number;
  results: OperationResult[];
  operations: Array<CanvasMutation & { revision: number }>;
};

function elementId(canvasId: number, shapeId: string) {
  return `${canvasId}:${shapeId}`;
}

type PersistInput = {
  roomId: number;
  userId: number;
  activeUserIds: number[];
  mutations: CanvasMutation[];
  requireOwner?: boolean;
  expectedRevision?: number;
};

/** What Postgres itself answered, for errors that came from it. */
function postgresCode(error: unknown) {
  const { meta } = (error ?? {}) as {
    meta?: { driverAdapterError?: { cause?: { originalCode?: unknown } } };
  };
  return String(meta?.driverAdapterError?.cause?.originalCode ?? "");
}

/** Text that cannot be stored, such as half an emoji. Trying again is no use. */
export const isUnstorable = (error: unknown) =>
  postgresCode(error).startsWith("22");

const isWriteConflict = (error: unknown) =>
  (error as { code?: unknown } | null)?.code === "P2034" ||
  ["40P01", "40001"].includes(postgresCode(error));

const MAX_ATTEMPTS = 3;

/** Saves all of the changes or none. The same change is never saved twice. */
export async function persistCanvasMutations(input: PersistInput) {
  for (let attempt = 1; ; attempt++) {
    try {
      return await persistOnce(input);
    } catch (error) {
      if (attempt === MAX_ATTEMPTS || !isWriteConflict(error)) throw error;
    }
  }
}

async function persistOnce(input: PersistInput) {
  const userIds = [...new Set([input.userId, ...input.activeUserIds])];
  const placeholders = userIds.map((_, index) => `$${index + 2}`).join(", ");

  return client.$transaction(async (tx): Promise<PersistCanvasResult> => {
    const rows = await tx.$queryRawUnsafe<
      Array<{
        canvasId: number;
        revision: bigint;
        userId: number;
        role: RoomRole;
      }>
    >(
      `SELECT c."id" AS "canvasId", c."revision", m."userId", m."role" FROM "Canvas" c JOIN "RoomMember" m ON m."roomId" = c."roomId" WHERE c."roomId" = $1 AND m."userId" IN (${placeholders}) FOR UPDATE OF c FOR SHARE OF m`,
      input.roomId,
      ...userIds,
    );
    const roles = new Map(rows.map((row) => [row.userId, row.role]));
    const canvas = rows[0];
    const senderRole = roles.get(input.userId);
    const initialRevision = canvas ? Number(canvas.revision) : 0;
    const result = (
      allowed: boolean,
      role?: RoomRole,
    ): PersistCanvasResult => ({
      allowed,
      role,
      roles,
      revision: initialRevision,
      results: [],
      operations: [],
    });
    if (!canvas || !senderRole) return result(false);
    if (input.requireOwner && senderRole !== "OWNER")
      return result(false, senderRole);
    if (senderRole === "VIEWER") return result(false, senderRole);
    const { mutations } = input;
    if (mutations.length === 0)
      return { ...result(true, senderRole), results: [] };

    const existingOperations = await tx.canvasOperation.findMany({
      where: {
        operationId: { in: mutations.map((mutation) => mutation.operationId) },
      },
      select: { operationId: true, canvasId: true, revision: true },
    });
    const operationById = new Map(
      existingOperations.map((operation) => [operation.operationId, operation]),
    );
    if (
      existingOperations.some(
        (operation) => operation.canvasId !== canvas.canvasId,
      )
    )
      return { ...result(false, senderRole), conflict: true };
    if (
      input.expectedRevision !== undefined &&
      input.expectedRevision !== initialRevision &&
      mutations.some((mutation) => !operationById.has(mutation.operationId))
    )
      return { ...result(false, senderRole), conflict: true };

    const touchedShapeIds = [...new Set(mutations.map(changedId))];
    const existingElements = await tx.canvasElement.findMany({
      where: {
        canvasId: canvas.canvasId,
        id: { in: touchedShapeIds.map((id) => elementId(canvas.canvasId, id)) },
      },
      select: { id: true, revision: true, properties: true },
    });
    const initial = new Map(
      existingElements.map((element) => [
        element.id,
        element.properties as { id: string; type: string },
      ]),
    );
    const virtual = new Map(initial);
    const lastRevision = new Map<string, bigint>();
    const writes: Array<{
      operationId: string;
      revision: bigint;
      kind: string;
      payload: object;
    }> = [];
    const results: OperationResult[] = [];
    const operations: Array<CanvasMutation & { revision: number }> = [];
    let revision = canvas.revision;

    for (const mutation of mutations) {
      const existingOperation = operationById.get(mutation.operationId);
      if (existingOperation) {
        results.push({
          operationId: mutation.operationId,
          revision: Number(existingOperation.revision),
          duplicate: true,
        });
        continue;
      }

      const shapeId = changedId(mutation);
      const before = virtual.get(elementId(canvas.canvasId, shapeId));
      const after = applyMutation(before, mutation);
      if (mutation.kind === "create" && before && !isSame(before, after))
        return { ...result(false, senderRole), conflict: true };
      if (isSame(before, after)) {
        results.push({
          operationId: mutation.operationId,
          revision: Number(revision),
          unchanged: true,
        });
        continue;
      }

      revision += 1n;
      lastRevision.set(shapeId, revision);
      if (after) virtual.set(elementId(canvas.canvasId, shapeId), after);
      else virtual.delete(elementId(canvas.canvasId, shapeId));
      writes.push({
        operationId: mutation.operationId,
        revision,
        kind:
          mutation.kind === "delete"
            ? "delete_element"
            : `${mutation.kind}_element`,
        payload: after ? { element: after } : { id: shapeId },
      });
      results.push({
        operationId: mutation.operationId,
        revision: Number(revision),
      });
      const { operationId } = mutation;
      operations.push({
        operationId,
        revision: Number(revision),
        // The others get the whole element, as it is now.
        ...(after
          ? { kind: mutation.kind as "create" | "update", element: after }
          : { kind: "delete", elementId: shapeId }),
      });
    }

    if (writes.length === 0)
      return {
        allowed: true,
        role: senderRole,
        roles,
        revision: Number(revision),
        results,
        operations,
      };

    const toDelete: string[] = [];
    const toCreate: Array<{
      id: string;
      canvasId: number;
      revision: bigint;
      properties: Prisma.InputJsonValue;
    }> = [];
    const toUpdate: Array<{
      id: string;
      revision: bigint;
      properties: Prisma.InputJsonValue;
    }> = [];
    for (const shapeId of touchedShapeIds) {
      const key = elementId(canvas.canvasId, shapeId);
      const before = initial.get(key);
      const after = virtual.get(key);
      if (isSame(before, after)) continue;
      if (!after) {
        if (before) toDelete.push(key);
        continue;
      }
      const row = {
        id: key,
        revision: lastRevision.get(shapeId) ?? revision,
        properties: after as Prisma.InputJsonValue,
      };
      if (before) toUpdate.push(row);
      else toCreate.push({ ...row, canvasId: canvas.canvasId });
    }

    await tx.canvas.update({
      where: { id: canvas.canvasId },
      data: { revision },
    });
    if (toDelete.length > 0) {
      await tx.canvasElement.deleteMany({
        where: { canvasId: canvas.canvasId, id: { in: toDelete } },
      });
    }
    if (toCreate.length > 0)
      await tx.canvasElement.createMany({ data: toCreate });
    // All at once. One by one, filling a drawing of 60 shapes would wait for the
    // database 60 times, which takes longer than a transaction may.
    if (toUpdate.length > 0)
      await tx.$executeRaw`
        UPDATE "CanvasElement" element
        SET "revision" = next."revision",
            "properties" = next."properties",
            "updatedAt" = ${new Date()}
        FROM jsonb_to_recordset(${JSON.stringify(
          toUpdate.map((row) => ({ ...row, revision: Number(row.revision) })),
        )}::jsonb) AS next("id" text, "revision" bigint, "properties" jsonb)
        WHERE element."id" = next."id"`;
    await tx.canvasOperation.createMany({
      data: writes.map((operation) => ({
        ...operation,
        canvasId: canvas.canvasId,
        actorId: input.userId,
        payload: operation.payload as Prisma.InputJsonValue,
      })),
    });

    return {
      allowed: true,
      role: senderRole,
      roles,
      revision: Number(revision),
      results,
      operations,
    };
  });
}

/** The changes since a revision, or the whole drawing. */
export function getCanvasSync(roomId: number, afterRevision?: number) {
  // One view of the database, so the elements are exactly those of the revision.
  return client.$transaction((tx) => readCanvas(tx, roomId, afterRevision), {
    isolationLevel: "RepeatableRead",
  });
}

async function readCanvas(
  tx: Prisma.TransactionClient,
  roomId: number,
  afterRevision?: number,
) {
  const canvas = await tx.canvas.findUnique({
    where: { roomId },
    select: { id: true, revision: true },
  });
  if (!canvas) return null;
  const currentRevision = Number(canvas.revision);

  if (afterRevision !== undefined && afterRevision <= currentRevision) {
    const rows = await tx.canvasOperation.findMany({
      where: { canvasId: canvas.id, revision: { gt: BigInt(afterRevision) } },
      orderBy: { revision: "asc" },
      take: 501,
      select: { operationId: true, revision: true, kind: true, payload: true },
    });
    let expected = BigInt(afterRevision) + 1n;
    const contiguous = rows.every((row) => {
      if (row.revision !== expected) return false;
      expected += 1n;
      return true;
    });
    if (
      contiguous &&
      (rows.length === 501 || expected - 1n === canvas.revision)
    ) {
      const operations = rows.slice(0, 500).map((row) => ({
        operationId: row.operationId,
        revision: Number(row.revision),
        kind: row.kind,
        payload: row.payload,
      }));
      return {
        mode: "operations" as const,
        revision: operations.at(-1)?.revision ?? afterRevision,
        currentRevision,
        hasMore:
          operations.length === 500 &&
          operations.at(-1)!.revision < currentRevision,
        operations,
      };
    }
  }

  const elements = await tx.canvasElement.findMany({
    where: { canvasId: canvas.id },
    orderBy: [{ createdAt: "asc" }, { id: "asc" }],
    select: { properties: true },
  });
  return {
    mode: "snapshot" as const,
    revision: currentRevision,
    elements: elements.map(({ properties }) => properties),
  };
}
