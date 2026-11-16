export type Point = { x: number; y: number; pressure?: number };

export type PathCommand =
  | { command: "M"; x: number; y: number }
  | { command: "L"; x: number; y: number }
  | { command: "Q"; x1: number; y1: number; x: number; y: number }
  | {
      command: "C";
      x1: number;
      y1: number;
      x2: number;
      y2: number;
      x: number;
      y: number;
    }
  | { command: "Z" };

export type ElementStyle = {
  id: string;
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  rotation?: number;
  opacity?: number;
  fillOpacity?: number;
  strokeOpacity?: number;
  fontSize?: number;
  fontFamily?: string;
  fontWeight?: string;
  textAlign?: CanvasTextAlign;
  strokeColor?: string;
  strokeWidth?: number;
  fillColor?: string;
  order?: number;
  groupId?: string;
  lineCap?: CanvasLineCap;
  lineJoin?: CanvasLineJoin;
  fillRule?: CanvasFillRule;
};

export type CanvasElement =
  | (ElementStyle & {
      type: "rectangle";
      x: number;
      y: number;
      width: number;
      height: number;
    })
  | (ElementStyle & {
      type: "circle";
      x: number;
      y: number;
      radiusX: number;
      radiusY: number;
    })
  | (ElementStyle & {
      type: "line" | "arrow";
      x1: number;
      y1: number;
      x2: number;
      y2: number;
    })
  | (ElementStyle & {
      type: "triangle";
      x1: number;
      y1: number;
      x2: number;
      y2: number;
      x3: number;
      y3: number;
    })
  | (ElementStyle & {
      type: "vectorPath";
      x: number;
      y: number;
      commands: PathCommand[];
    })
  | (ElementStyle & {
      type: "mathematical";
      x: number;
      y: number;
      definition: {
        schemaVersion: 1;
        mode: "cartesian" | "polar" | "parametric" | "implicit";
        expressions: string[];
        variables: Record<string, number>;
        domain: [number, number];
        animation?: {
          name?: string;
          duration: number;
          loop: boolean;
          speed: number;
          dynamicGeometry?: boolean;
          positionExpressions?: [string, string];
          trailSeconds?: number;
          epicycles?: Array<{ radius: number; frequency: number }>;
        };
        settings: {
          samples?: number;
          tolerance?: number;
          axes?: boolean;
          grid?: boolean;
          scale?: number;
        };
      };
    })
  | (ElementStyle & {
      type: "polygon" | "polyline";
      x: number;
      y: number;
      points: Point[];
    })
  | (ElementStyle & {
      type: "freehand" | "eraser";
      points: Point[];
      size?: number;
    })
  | (ElementStyle & { type: "text"; x: number; y: number; content: string })
  | (ElementStyle & {
      type: "image";
      x: number;
      y: number;
      width: number;
      height: number;
      src?: string;
      assetId?: string;
    });

export type VersionedElement = { schemaVersion: 1; element: CanvasElement };

/** Preserves legacy geometry as-is; normalization only adds the version envelope. */
export function fromLegacyElement(value: unknown): VersionedElement | null {
  if (!value || typeof value !== "object") return null;
  const element = value as Record<string, unknown>;
  if (typeof element.id !== "string" || typeof element.type !== "string")
    return null;
  // Preserve unknown historical types for a later compatibility renderer.
  return {
    schemaVersion: 1,
    element: structuredClone(element) as CanvasElement,
  };
}
