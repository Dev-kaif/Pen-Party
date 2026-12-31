/** Someone counts as drawing if they changed the canvas this recently. */
export const DRAWING_WINDOW_MS = 2 * 60_000;
/** Changes closer together than this are told as one. */
const SAME_SITTING_MS = 10 * 60_000;

export type Operation = {
  actorId: number;
  actor: { name: string };
  kind: string;
  payload: unknown;
  createdAt: Date;
};

export type Activity = {
  userId: number;
  name: string;
  verb: "added" | "changed" | "removed" | "cleared";
  count: number;
  /** "note", "shape" and so on. */
  noun: "shape" | "text" | "line" | "stroke" | "image" | "graph";
  at: Date;
};

const NOUNS: Record<string, Activity["noun"]> = {
  text: "text",
  line: "line",
  arrow: "line",
  freehand: "stroke",
  image: "image",
  mathematical: "graph",
};

function target(payload: unknown) {
  const value = (payload ?? {}) as {
    id?: string;
    element?: { id?: string; type?: string };
  };
  return { id: value.element?.id ?? value.id, type: value.element?.type };
}

/**
 * Turns saved operations into a short history, newest first. Dragging a shape
 * saves many changes, so each shape is counted once per sitting.
 */
export function summarize(oldestFirst: Operation[], limit = 3): Activity[] {
  const groups: (Omit<Activity, "count" | "noun"> & {
    ids: Set<string>;
    nouns: Set<Activity["noun"]>;
  })[] = [];
  for (const operation of oldestFirst) {
    const verb =
      operation.kind === "create_element"
        ? "added"
        : operation.kind === "update_element"
          ? "changed"
          : operation.kind === "delete_element"
            ? "removed"
            : "cleared";
    const { id = "", type } = target(operation.payload);
    const last = groups.at(-1);
    const sameSitting =
      last?.userId === operation.actorId &&
      operation.createdAt.getTime() - last.at.getTime() < SAME_SITTING_MS;
    // Still arranging what was just added.
    if (sameSitting && verb === "changed" && last.ids.has(id)) {
      last.at = operation.createdAt;
      continue;
    }
    const noun = NOUNS[type ?? ""] ?? "shape";
    if (sameSitting && last.verb === verb) {
      last.ids.add(id);
      if (type) last.nouns.add(noun);
      last.at = operation.createdAt;
    } else
      groups.push({
        userId: operation.actorId,
        name: operation.actor.name,
        verb,
        at: operation.createdAt,
        ids: new Set([id]),
        nouns: new Set(type ? [noun] : []),
      });
  }
  return groups
    .slice(-limit)
    .reverse()
    .map(({ ids, nouns, ...group }) => ({
      ...group,
      count: ids.size,
      noun: nouns.size === 1 ? [...nouns][0]! : "shape",
    }));
}
