import { z } from "zod";
import {
  CHAT_MAX_LENGTH,
  DRAWING_MAX_LENGTH,
  type DrawnElement,
} from "./chat.js";

const aiCoordinate = z.number().finite().min(-100_000).max(100_000);
const aiPositiveDimension = z.number().finite().positive().max(100_000);
const aiStyle = {
  strokeColor: z
    .string()
    .regex(/^#[0-9a-f]{3,8}$/i)
    .optional(),
  strokeWidth: z.number().finite().min(0).max(100).optional(),
  fillColor: z
    .string()
    .regex(/^#[0-9a-f]{3,8}$/i)
    .optional(),
  opacity: z.number().finite().min(0).max(1).optional(),
  fillOpacity: z.number().finite().min(0).max(1).optional(),
  strokeOpacity: z.number().finite().min(0).max(1).optional(),
  fontSize: z.number().finite().min(1).max(512).optional(),
  fontFamily: z.string().min(1).max(100).optional(),
  fontWeight: z.enum(["normal", "bold"]).optional(),
  textAlign: z.enum(["start", "end", "left", "right", "center"]).optional(),
  rotation: z.number().finite().min(-1000).max(1000).optional(),
  lineCap: z.enum(["butt", "round", "square"]).optional(),
  lineJoin: z.enum(["bevel", "round", "miter"]).optional(),
  fillRule: z.enum(["nonzero", "evenodd"]).optional(),
};
const aiPathCommand = z.discriminatedUnion("command", [
  z
    .object({ command: z.literal("M"), x: aiCoordinate, y: aiCoordinate })
    .strict(),
  z
    .object({ command: z.literal("L"), x: aiCoordinate, y: aiCoordinate })
    .strict(),
  z
    .object({
      command: z.literal("Q"),
      x1: aiCoordinate,
      y1: aiCoordinate,
      x: aiCoordinate,
      y: aiCoordinate,
    })
    .strict(),
  z
    .object({
      command: z.literal("C"),
      x1: aiCoordinate,
      y1: aiCoordinate,
      x2: aiCoordinate,
      y2: aiCoordinate,
      x: aiCoordinate,
      y: aiCoordinate,
    })
    .strict(),
  z.object({ command: z.literal("Z") }).strict(),
]);
const aiMathDefinition = z
  .object({
    schemaVersion: z.literal(1),
    mode: z.enum(["cartesian", "polar", "parametric", "implicit"]),
    expressions: z.array(z.string().min(1).max(256)).min(1).max(2),
    variables: z
      .record(z.string().max(32), z.number().finite().min(-1e6).max(1e6))
      .refine((value) => Object.keys(value).length <= 16),
    domain: z.tuple([
      z.number().finite().min(-1e6).max(1e6),
      z.number().finite().min(-1e6).max(1e6),
    ]),
    settings: z
      .object({
        samples: z.number().int().min(32).max(2000).optional(),
        scale: z.number().finite().min(0.01).max(1000).optional(),
        axes: z.boolean().optional(),
        grid: z.boolean().optional(),
      })
      .strict(),
    animation: z
      .object({
        name: z.string().max(80).optional(),
        duration: z.number().finite().min(0.01).max(3600),
        loop: z.boolean(),
        speed: z.number().finite().min(0.01).max(16),
        dynamicGeometry: z.boolean().optional(),
        positionExpressions: z
          .tuple([z.string().min(1).max(256), z.string().min(1).max(256)])
          .optional(),
        trailSeconds: z.number().finite().min(0).max(3600).optional(),
        epicycles: z
          .array(
            z
              .object({
                radius: z.number().finite().min(-1000).max(1000),
                frequency: z.number().finite().min(-100).max(100),
              })
              .strict(),
          )
          .max(16)
          .optional(),
      })
      .strict()
      .optional(),
  })
  .strict()
  .superRefine((value, ctx) => {
    if (value.expressions.length !== (value.mode === "parametric" ? 2 : 1))
      ctx.addIssue({
        code: "custom",
        message: "Expression count does not match math mode",
        path: ["expressions"],
      });
    if (
      value.domain[1] <= value.domain[0] ||
      value.domain[1] - value.domain[0] > 1e6
    )
      ctx.addIssue({
        code: "custom",
        message: "Invalid math domain",
        path: ["domain"],
      });
  });

const aiGeneratedElement = z.discriminatedUnion("type", [
  z
    .object({
      type: z.literal("rectangle"),
      x: aiCoordinate,
      y: aiCoordinate,
      width: aiPositiveDimension,
      height: aiPositiveDimension,
      ...aiStyle,
    })
    .strict(),
  z
    .object({
      type: z.literal("circle"),
      x: aiCoordinate,
      y: aiCoordinate,
      radiusX: aiPositiveDimension,
      radiusY: aiPositiveDimension,
      ...aiStyle,
    })
    .strict(),
  z
    .object({
      type: z.literal("line"),
      x1: aiCoordinate,
      y1: aiCoordinate,
      x2: aiCoordinate,
      y2: aiCoordinate,
      ...aiStyle,
    })
    .strict(),
  z
    .object({
      type: z.literal("arrow"),
      x1: aiCoordinate,
      y1: aiCoordinate,
      x2: aiCoordinate,
      y2: aiCoordinate,
      ...aiStyle,
    })
    .strict(),
  z
    .object({
      type: z.literal("triangle"),
      x1: aiCoordinate,
      y1: aiCoordinate,
      x2: aiCoordinate,
      y2: aiCoordinate,
      x3: aiCoordinate,
      y3: aiCoordinate,
      ...aiStyle,
    })
    .strict(),
  z
    .object({
      type: z.literal("vectorPath"),
      x: aiCoordinate,
      y: aiCoordinate,
      commands: z.array(aiPathCommand).min(2).max(2000),
      ...aiStyle,
    })
    .strict(),
  z
    .object({
      type: z.literal("polygon"),
      x: aiCoordinate,
      y: aiCoordinate,
      points: z
        .array(z.object({ x: aiCoordinate, y: aiCoordinate }).strict())
        .min(3)
        .max(2000),
      ...aiStyle,
    })
    .strict(),
  z
    .object({
      type: z.literal("polyline"),
      x: aiCoordinate,
      y: aiCoordinate,
      points: z
        .array(z.object({ x: aiCoordinate, y: aiCoordinate }).strict())
        .min(2)
        .max(2000),
      ...aiStyle,
    })
    .strict(),
  z
    .object({
      type: z.literal("text"),
      x: aiCoordinate,
      y: aiCoordinate,
      content: z.string().min(1).max(2000),
      ...aiStyle,
    })
    .strict(),
  z
    .object({
      type: z.literal("mathematical"),
      x: aiCoordinate,
      y: aiCoordinate,
      definition: aiMathDefinition,
      ...aiStyle,
    })
    .strict(),
]);

const optionalText = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullish()
    .transform((value) => value || undefined);
/** Boxes and connections only. The canvas works out where everything goes. */
export const AIDiagramSchema = z
  .object({
    kind: z.literal("diagram"),
    layout: z.enum(["flow", "mindmap", "cycle"]).catch("flow"),
    direction: z.enum(["down", "right"]).catch("down"),
    title: optionalText(120),
    nodes: z
      .array(
        z.object({
          id: z.coerce.string().min(1).max(64),
          label: z.string().trim().min(1).max(200),
          shape: z.enum(["box", "ellipse", "diamond"]).catch("box"),
          color: z
            .enum([
              "gray",
              "blue",
              "green",
              "amber",
              "red",
              "purple",
              "teal",
              "pink",
            ])
            .optional()
            .catch(undefined),
        }),
      )
      .min(1)
      .max(60),
    edges: z
      .array(
        z.object({
          from: z.coerce.string(),
          to: z.coerce.string(),
          label: optionalText(80),
          dashed: z.boolean().optional().catch(undefined),
        }),
      )
      .max(120),
  })
  .superRefine((value, ctx) => {
    const ids = new Set(value.nodes.map((node) => node.id));
    if (ids.size !== value.nodes.length)
      ctx.addIssue({
        code: "custom",
        message: "Node ids must be unique",
        path: ["nodes"],
      });
    value.edges.forEach((edge, index) => {
      for (const end of [edge.from, edge.to])
        if (!ids.has(end))
          ctx.addIssue({
            code: "custom",
            message: `There is no node with id "${end.slice(0, 64)}"`,
            path: ["edges", index],
          });
    });
  });

export const AIVectorContentSchema = z.discriminatedUnion("kind", [
  AIDiagramSchema,
  z
    .object({
      kind: z.literal("elements"),
      elements: z.array(aiGeneratedElement).min(1).max(100),
    })
    .strict(),
  z
    .object({ kind: z.literal("svg"), svg: z.string().min(1).max(100_000) })
    .strict(),
  z.object({ kind: z.literal("math"), definition: aiMathDefinition }).strict(),
]);

export const RoomSchema = z.object({
  name: z.string().trim().min(1).max(50),
});

/** The code of a room, the way people type it: any case, dashes, O for 0. */
export const JoinCodeSchema = z
  .string()
  .max(40)
  .transform((value) =>
    value
      .toUpperCase()
      .replace(/[\s-]/g, "")
      .replace(/O/g, "0")
      .replace(/[IL]/g, "1"),
  )
  .pipe(z.string().regex(/^[0-9A-HJKMNP-TV-Z]{8}$/));
const socketPayload = z.union([
  z.string().min(1).max(100_000),
  z.record(z.string(), z.unknown()),
]);
const operationId = z.string().min(1).max(128);
const canvasElement = z
  .record(z.string(), z.unknown())
  .refine(
    (value) => typeof value.id === "string" && typeof value.type === "string",
    "Canvas elements require string id and type fields",
  )
  .superRefine((value, ctx) => {
    if (value.type !== "mathematical") return;
    const definition = value.definition as Record<string, unknown> | undefined;
    const validModes = ["cartesian", "polar", "parametric", "implicit"];
    if (
      !definition ||
      definition.schemaVersion !== 1 ||
      !validModes.includes(String(definition.mode))
    ) {
      ctx.addIssue({
        code: "custom",
        message: "Invalid mathematical element definition",
      });
      return;
    }
    const expressions = definition.expressions;
    if (
      !Array.isArray(expressions) ||
      expressions.length !== (definition.mode === "parametric" ? 2 : 1) ||
      expressions.some(
        (expression) =>
          typeof expression !== "string" || expression.length > 256,
      )
    )
      ctx.addIssue({
        code: "custom",
        message: "Invalid mathematical expressions",
      });
    const domain = definition.domain;
    if (
      !Array.isArray(domain) ||
      domain.length !== 2 ||
      !domain.every((n) => typeof n === "number" && Number.isFinite(n)) ||
      domain[1]! <= domain[0]! ||
      domain[1]! - domain[0]! > 1e6
    )
      ctx.addIssue({ code: "custom", message: "Invalid mathematical domain" });
    const settings = definition.settings as Record<string, unknown> | undefined;
    if (
      settings?.samples !== undefined &&
      (typeof settings.samples !== "number" ||
        !Number.isInteger(settings.samples) ||
        settings.samples < 32 ||
        settings.samples > 4000)
    )
      ctx.addIssue({
        code: "custom",
        message: "Invalid mathematical sample limit",
      });
    const variables = definition.variables;
    if (
      !variables ||
      typeof variables !== "object" ||
      Object.values(variables).length > 16 ||
      Object.values(variables).some(
        (n) => typeof n !== "number" || !Number.isFinite(n),
      )
    )
      ctx.addIssue({
        code: "custom",
        message: "Invalid mathematical variables",
      });
    const animation = definition.animation;
    if (animation !== undefined) {
      if (
        !animation ||
        typeof animation !== "object" ||
        Array.isArray(animation)
      ) {
        ctx.addIssue({
          code: "custom",
          message: "Invalid mathematical animation",
        });
      } else {
        const config = animation as Record<string, unknown>;
        if (
          typeof config.duration !== "number" ||
          !Number.isFinite(config.duration) ||
          config.duration < 0.01 ||
          config.duration > 3600 ||
          typeof config.speed !== "number" ||
          !Number.isFinite(config.speed) ||
          config.speed < 0.01 ||
          config.speed > 16 ||
          typeof config.loop !== "boolean"
        )
          ctx.addIssue({
            code: "custom",
            message: "Invalid mathematical animation settings",
          });
        if (
          config.dynamicGeometry !== undefined &&
          typeof config.dynamicGeometry !== "boolean"
        )
          ctx.addIssue({
            code: "custom",
            message: "Invalid dynamic geometry setting",
          });
        if (
          config.positionExpressions !== undefined &&
          (!Array.isArray(config.positionExpressions) ||
            config.positionExpressions.length !== 2 ||
            config.positionExpressions.some(
              (expression) =>
                typeof expression !== "string" || expression.length > 256,
            ))
        )
          ctx.addIssue({
            code: "custom",
            message: "Invalid simulation position expressions",
          });
        if (
          config.trailSeconds !== undefined &&
          (typeof config.trailSeconds !== "number" ||
            !Number.isFinite(config.trailSeconds) ||
            config.trailSeconds < 0 ||
            config.trailSeconds > 3600)
        )
          ctx.addIssue({
            code: "custom",
            message: "Invalid simulation trail duration",
          });
        if (
          config.epicycles !== undefined &&
          (!Array.isArray(config.epicycles) ||
            config.epicycles.length > 16 ||
            config.epicycles.some((term) => {
              if (!term || typeof term !== "object") return true;
              const { radius, frequency } = term as Record<string, unknown>;
              return (
                typeof radius !== "number" ||
                !Number.isFinite(radius) ||
                Math.abs(radius) > 1000 ||
                typeof frequency !== "number" ||
                !Number.isFinite(frequency) ||
                Math.abs(frequency) > 100
              );
            }))
        )
          ctx.addIssue({
            code: "custom",
            message: "Invalid Fourier epicycle terms",
          });
      }
    }
  });
const canvasMutation = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("create"), operationId, element: canvasElement }),
  z.object({ kind: z.literal("update"), operationId, element: canvasElement }),
  z.object({
    kind: z.literal("delete"),
    operationId,
    elementId: z.string().min(1).max(512),
  }),
]);
const chatRoomId = z.number().int().positive();
const messageId = z.number().int().positive().max(2_147_483_647);
/** Made by the sender, so that sending again never posts twice. */
const clientId = z.uuid();

const drawnElement = canvasElement.transform((value) => value as DrawnElement);
const aiText = (max: number) =>
  z
    .string()
    .trim()
    .min(1)
    .max(max)
    // PostgreSQL cannot store the null character.
    .refine((text) => !text.includes("\0"));
const solvedProblem = z.object({
  problem: z
    .string()
    .max(1000)
    .refine((text) => !text.includes("\0")),
  steps: z.array(aiText(500)).max(30),
  answer: aiText(300).nullable(),
  missing: aiText(200).optional(),
});
export const SolvedProblemsSchema = z.array(solvedProblem).max(12);
export const AiReplySchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("solution"), problems: SolvedProblemsSchema }),
  z.object({ kind: z.literal("text"), text: aiText(2000) }),
  z
    .object({
      kind: z.literal("drawing"),
      title: aiText(80),
      elements: z.array(drawnElement).max(500),
      before: z.array(drawnElement).max(500).optional(),
    })
    .refine((value) => {
      const json = JSON.stringify(value);
      return (
        json.length <= DRAWING_MAX_LENGTH + 1000 && !json.includes("\\u0000")
      );
    }, "The drawing is too large"),
]);
/** A question about a solution, with what was asked about it before. */
export const FollowUpSchema = z.object({
  problems: SolvedProblemsSchema.min(1),
  earlier: z
    .array(z.object({ question: aiText(1000), answer: aiText(2000) }))
    .max(6),
  question: aiText(1000),
});

const chatSend = z.object({
  type: z.literal("chat:send"),
  roomId: chatRoomId,
  clientId,
  // PostgreSQL cannot store the null character.
  text: z
    .string()
    .trim()
    .min(1)
    .max(CHAT_MAX_LENGTH)
    .refine((text) => !text.includes("\0")),
  /** Where the sender points, for a message shown beside their cursor. */
  at: z.object({ x: z.number(), y: z.number() }).optional(),
  /** The solution this asks the AI about. */
  about: messageId.optional(),
});
/** What the AI answered to a message of the sender. */
const chatReply = z.object({
  type: z.literal("chat:reply"),
  roomId: chatRoomId,
  id: messageId,
  reply: AiReplySchema,
});
const chatResult = z.object({
  type: z.literal("chat:result"),
  roomId: chatRoomId,
  id: messageId,
  elementIds: z.array(z.string().min(1).max(64)).min(1).max(500),
});
const chatTyping = z.object({
  type: z.literal("chat:typing"),
  roomId: chatRoomId,
  typing: z.boolean(),
});
const chatRead = z.object({
  type: z.literal("chat:read"),
  roomId: chatRoomId,
  id: messageId,
});

export const WebSocketMessageSchema = z.discriminatedUnion("type", [
  z.object({
    type: z.literal("join_room"),
    roomId: z.number().int().positive(),
  }),
  z.object({
    type: z.literal("leave_room"),
    roomId: z.number().int().positive(),
  }),
  z.object({
    type: z.literal("chat"),
    roomId: z.number().int().positive(),
    message: socketPayload,
  }),
  chatSend,
  chatReply,
  chatResult,
  chatTyping,
  chatRead,
  z.object({
    type: z.literal("canvas:create"),
    roomId: z.number().int().positive(),
    operationId,
    element: canvasElement,
  }),
  z.object({
    type: z.literal("canvas:update"),
    roomId: z.number().int().positive(),
    operationId,
    element: canvasElement,
  }),
  z.object({
    type: z.literal("canvas:delete"),
    roomId: z.number().int().positive(),
    operationId,
    elementId: z.string().min(1).max(512),
  }),
  z.object({
    type: z.literal("canvas:batch"),
    roomId: z.number().int().positive(),
    clear: z.boolean().optional(),
    expectedRevision: z.number().int().nonnegative().safe().optional(),
    operations: z
      .array(canvasMutation)
      .min(1)
      .max(100)
      .superRefine((ops, ctx) => {
        const ids = new Set<string>();
        ops.forEach((op, index) => {
          if (ids.has(op.operationId)) {
            ctx.addIssue({
              code: "custom",
              message: "Duplicate operationId in batch",
              path: [index, "operationId"],
            });
          }
          ids.add(op.operationId);
        });
      }),
  }),
  z.object({
    type: z.literal("canvas:preview"),
    roomId: z.number().int().positive(),
    preview: z.record(z.string(), z.unknown()),
  }),
  z.object({
    type: z.literal("canvas:sync"),
    roomId: z.number().int().positive(),
    afterRevision: z.number().int().nonnegative().safe().optional(),
  }),
  z.object({
    type: z.literal("presence:update"),
    roomId: z.number().int().positive(),
    presence: z.record(z.string(), z.unknown()),
  }),
]);
export type WebSocketMessage = z.infer<typeof WebSocketMessageSchema>;
