import type { CSSProperties } from "react";

/** The place of an element in a staggered group. */
export const order = (i: number) => ({ "--i": i }) as CSSProperties;
