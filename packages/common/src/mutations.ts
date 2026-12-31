type Element = { id: string; type: string };

/** A change to one element of a canvas, as clients send it. */
export type Mutation<T extends Element = Element & Record<string, unknown>> = {
  operationId: string;
} & (
  | { kind: "create"; element: T }
  /** `changed` names the properties that differ. Without it, all of them do. */
  | { kind: "update"; element: T; changed?: string[] }
  | { kind: "delete"; elementId: string }
);

/** Whether two JSON values are equal. A missing property is as undefined. */
export function isSame(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (!a || !b || typeof a !== "object" || typeof b !== "object") return false;
  if (Array.isArray(a) || Array.isArray(b))
    return (
      Array.isArray(a) &&
      Array.isArray(b) &&
      a.length === b.length &&
      a.every((value, i) => isSame(value, b[i]))
    );
  const [left, right] = [a, b] as Array<Record<string, unknown>>;
  return [...new Set([...Object.keys(left!), ...Object.keys(right!)])].every(
    (key) => isSame(left![key], right![key]),
  );
}

export function changedKeys(before: Element, after: Element) {
  const [left, right] = [before, after] as unknown as Array<
    Record<string, unknown>
  >;
  return [...new Set([...Object.keys(left!), ...Object.keys(right!)])].filter(
    (key) => !isSame(left![key], right![key]),
  );
}

export const changedId = (mutation: Mutation<Element>) =>
  mutation.kind === "delete" ? mutation.elementId : mutation.element.id;

/**
 * What an element becomes, or undefined when it is gone. The server and the
 * clients share this rule, so that they end up with the same drawing: two
 * people can change different properties of one element, and an element that
 * was deleted stays deleted, whatever else was still being changed about it.
 */
export function applyMutation<T extends Element>(
  before: T | undefined,
  mutation: Mutation<T>,
): T | undefined {
  if (mutation.kind === "delete") return undefined;
  const { element } = mutation;
  if (mutation.kind === "create") return element;
  if (!before) return undefined;
  if (!mutation.changed || before.type !== element.type) return element;
  const merged = new Map<string, unknown>(Object.entries(before));
  for (const key of mutation.changed) {
    const value = Object.hasOwn(element, key)
      ? (element as Record<string, unknown>)[key]
      : undefined;
    if (value === undefined) merged.delete(key);
    else merged.set(key, value);
  }
  return Object.fromEntries(merged) as T;
}
