// long-file: 340 lines; one Game view contract: board, detail, interaction and hint schemas compose GameViewSchema, and its publication fields reuse the same interaction shape and hint budget.
import { RuntimeIdSchema } from "~/runtime-identity/schema/RuntimeIdSchema";
import { z } from "zod";
import { isMatching, P } from "ts-pattern";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { NonNegativeIntegerSchema } from "~/game-value/schema/NonNegativeIntegerSchema";
import { TimeSchema } from "~/game-value/schema/TimeSchema";
import { PositionSchema } from "~/item-location/schema/PositionSchema";
import { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
import { DropItemResultKind } from "~/item-interaction/constant/DropItemResultKind";
import { SfxEventEnumSchema } from "~/sfx-event/schema/SfxEventEnumSchema";
import { CounterNumberSchema } from "~/counter/schema/CounterNumberSchema";
import { AtmosphereTransitionStateSchema } from "~/atmosphere/schema/AtmosphereTransitionStateSchema";

const actorSchema = z
	.object({
		id: RuntimeIdSchema,
		itemUid: IdSchema,
		position: PositionSchema,
		materialUid: IdSchema,
		running: z.boolean(),
		shortcutAvailable: z.boolean(),
		jobProgress: z
			.strictObject({
				remainingMs: TimeSchema,
				durationMs: TimeSchema.positive(),
			})
			.optional(),
	})
	.strict();

const environmentSchema = z
	.object({
		atmosphereUid: IdSchema.nullable(),
		transition: AtmosphereTransitionStateSchema.optional(),
	})
	.strict();

const navigationNoticeSchema = z.discriminatedUnion("reason", [
	z
		.object({
			sequence: NonNegativeIntegerSchema,
			reason: z.literal("rebuilt"),
			destinationSpaceUid: IdSchema,
		})
		.strict(),
	z
		.object({
			sequence: NonNegativeIntegerSchema,
			reason: z.literal("destroyed"),
			destroyedSpaceUid: IdSchema,
			destinationSpaceUid: IdSchema,
			home: z.boolean(),
		})
		.strict(),
]);

const boardSchema = z
	.object({
		boardEpoch: NonNegativeIntegerSchema,
		space: RuntimeIdSchema,
		spaceUid: IdSchema,
		navigationNotice: navigationNoticeSchema.nullable(),
		actors: z.array(actorSchema),
		environment: environmentSchema,
	})
	.strict();

const ruleHintSchema = z
	.object({
		hint: z.string(),
		conditionUid: IdSchema,
	})
	.strict();

const detailTargetSchema = z.discriminatedUnion("kind", [
	z
		.object({
			kind: z.literal("live"),
			itemId: RuntimeIdSchema,
			itemUid: IdSchema,
			location: BoardLocationSchema,
		})
		.strict(),
	z
		.object({
			kind: z.literal("removed"),
			itemId: RuntimeIdSchema,
			itemUid: IdSchema,
			removedAtSequence: NonNegativeIntegerSchema,
		})
		.strict(),
	z
		.object({
			kind: z.literal("unavailable"),
		})
		.strict(),
]);

const workStatusSchema = z.enum([
	"idle",
	"running",
	"paused",
	"awaiting-outcome",
]);
const inputSchema = z
	.object({
		inputIndex: NonNegativeIntegerSchema,
		availableQuantity: NonNegativeIntegerSchema.optional(),
		ready: z.boolean().optional(),
		paid: z.boolean(),
	})
	.strict();

const lineSchema = z
	.object({
		productionUid: IdSchema,
		enabled: z.boolean(),
		blockingHint: ruleHintSchema.optional(),
		runtimeMs: TimeSchema,
		materialVisualAvailable: z.boolean(),
		playReady: z.boolean(),
		controls: z
			.object({
				canCancel: z.boolean(),
			})
			.strict(),
		work: z
			.object({
				status: workStatusSchema,
				jobId: RuntimeIdSchema.optional(),
				remainingMs: TimeSchema.optional(),
				durationMs: TimeSchema.optional(),
			})
			.strict(),
		inputs: z.array(inputSchema),
	})
	.strict();

const detailSchema = z
	.object({
		watchId: NonNegativeIntegerSchema,
		target: detailTargetSchema,
		materialUid: IdSchema.nullable(),
		counters: z.array(
			z
				.object({
					uid: IdSchema,
					value: CounterNumberSchema,
					min: CounterNumberSchema.optional(),
					max: CounterNumberSchema.optional(),
				})
				.strict(),
		),
		activeJob: z
			.object({
				jobId: RuntimeIdSchema,
				remainingMs: TimeSchema,
				durationMs: TimeSchema,
			})
			.strict()
			.optional(),
		actionLine: lineSchema.nullable(),
		canMake: z.boolean(),
		lines: z.array(lineSchema),
	})
	.strict();

const interactionSchema = z.discriminatedUnion("state", [
	z
		.object({
			interactionId: NonNegativeIntegerSchema,
			state: z.literal("active"),
			sourceItemId: RuntimeIdSchema,
			targetRevision: NonNegativeIntegerSchema,
			preview: z
				.object({
					kind: z.enum(DropItemResultKind),
				})
				.strict()
				.nullable(),
			assistance: z
				.object({
					enabled: z.boolean(),
					candidateItemIds: z.array(RuntimeIdSchema),
				})
				.strict(),
		})
		.strict(),
	z
		.object({
			interactionId: NonNegativeIntegerSchema,
			state: z.literal("invalidated"),
			reason: z.enum([
				"source-unavailable",
				"source-moved",
			]),
		})
		.strict(),
]);

const appearanceSchema = z
	.object({
		itemUid: IdSchema,
		materialUid: IdSchema,
	})
	.strict();
const hintFields = {
	sequence: NonNegativeIntegerSchema,
	space: RuntimeIdSchema,
};
const hintSchema = z.discriminatedUnion("kind", [
	z
		.object({
			...hintFields,
			kind: z.literal("production-started"),
			ownerItemId: RuntimeIdSchema,
			productionUid: IdSchema,
		})
		.strict(),
	z
		.object({
			...hintFields,
			kind: z.literal("material-consumed"),
			sourceItemId: RuntimeIdSchema,
			ownerItemId: RuntimeIdSchema,
		})
		.strict(),
	z
		.object({
			...hintFields,
			kind: z.literal("move-contact"),
			source: z
				.object({
					itemId: RuntimeIdSchema,
					appearance: appearanceSchema,
					location: BoardLocationSchema,
				})
				.strict(),
			target: z
				.object({
					itemId: RuntimeIdSchema,
					appearance: appearanceSchema,
					location: BoardLocationSchema,
				})
				.strict(),
		})
		.strict(),
	z
		.object({
			...hintFields,
			kind: z.literal("placement-origin"),
			item: z
				.object({
					itemId: RuntimeIdSchema,
					appearance: appearanceSchema,
					location: BoardLocationSchema,
				})
				.strict(),
			origin: z
				.object({
					itemId: RuntimeIdSchema,
					location: BoardLocationSchema,
				})
				.strict()
				.optional(),
		})
		.strict(),
	z
		.object({
			...hintFields,
			kind: z.literal("audio"),
			event: SfxEventEnumSchema,
			strengthQuarters: z.int().min(4).max(12),
		})
		.strict(),
]);

const maxHintsPerPublication = 128;

/** Process-independent semantic values; immutable content references resolve in the host's exact catalog. */
export const GameViewSchema = z
	.object({
		board: boardSchema.nullable(),
		detail: detailSchema.nullable(),
		interaction: interactionSchema.nullable(),
		hints: z.array(hintSchema).max(maxHintsPerPublication),
	})
	.strict()
	.meta({
		id: "GameViewSchema",
	});
export type GameViewSchema = typeof GameViewSchema;
export namespace GameViewSchema {
	export type Type = z.infer<GameViewSchema>;
	export type Actor = z.infer<typeof actorSchema>;
	export type Environment = z.infer<typeof environmentSchema>;
	export type Board = z.infer<typeof boardSchema>;
	export type NavigationNotice = z.infer<typeof navigationNoticeSchema>;
	export type RuleHint = z.infer<typeof ruleHintSchema>;
	export type Detail = z.infer<typeof detailSchema>;
	export type DetailLine = z.infer<typeof lineSchema>;
	export type DetailInput = z.infer<typeof inputSchema>;
	export type Interaction = z.infer<typeof interactionSchema>;
	export type InteractionPreview = NonNullable<
		Extract<
			Interaction,
			{
				state: "active";
			}
		>["preview"]
	>;
	export type Hint = z.infer<typeof hintSchema>;
}

// The Worker binds the native preview before publication. Both private hops check
// routing and the hint budget without walking candidates or copying cosmetic events.
const routingNumber = P.number.int().between(0, Number.MAX_SAFE_INTEGER);
export const GameViewPublicationFields = {
	interaction: z
		.custom<GameViewSchema.Interaction>(
			isMatching(
				P.union(
					{
						state: "active",
						interactionId: routingNumber,
						targetRevision: routingNumber,
					},
					{
						state: "invalidated",
						interactionId: routingNumber,
					},
				),
			),
		)
		.nullable(),
	hints: z.custom<GameViewSchema.Hint[]>(
		(hints) => Array.isArray(hints) && hints.length <= maxHintsPerPublication,
	),
};
