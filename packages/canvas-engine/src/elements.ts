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

/** Ties one end of an arrow to a place in a shape: 0 to 1 across its box. */
export type ElementBinding = { id: string; x: number; y: number };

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
  strokeStyle?: "solid" | "dashed" | "dotted";
  fillColor?: string;
  order?: number;
  groupId?: string;
  lineCap?: CanvasLineCap;
  lineJoin?: CanvasLineJoin;
  fillRule?: CanvasFillRule;
  /** Arrows and connector paths: the shapes their ends stay attached to. */
  startBinding?: ElementBinding;
  endBinding?: ElementBinding;
  /** Labels: the connector path they move with. */
  connectorId?: string;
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
      /**
       * Where a bent line passes halfway, seen from the middle between its
       * ends: along the line and across it, as parts of its length.
       */
      bend?: { x: number; y: number };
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
