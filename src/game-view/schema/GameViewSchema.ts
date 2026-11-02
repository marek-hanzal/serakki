import { z } from "zod";
import { IdSchema } from "~/game-value/schema/IdSchema";
import { NonNegativeIntegerSchema } from "~/game-value/schema/NonNegativeIntegerSchema";
import { TimeSchema } from "~/game-value/schema/TimeSchema";
import { RevisionSchema } from "~/item-revision/schema/RevisionSchema";
import { PositionSchema } from "~/item-location/schema/PositionSchema";
import { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
import { AtmosphereSweepSchema } from "~/atmosphere/schema/AtmosphereSweepSchema";
import { AtmosphereTransitionBlendSchema } from "~/atmosphere/schema/AtmosphereTransitionBlendSchema";
import { SfxEventEnumSchema } from "~/sfx-event/schema/SfxEventEnumSchema";
import { CounterNumberSchema } from "~/counter/schema/CounterNumberSchema";

const actorSchema = z
	.object({
		id: IdSchema,
		revision: RevisionSchema,
		itemUid: IdSchema,
		position: PositionSchema,
		materialUid: IdSchema,
		running: z.boolean(),
		shortcutAvailable: z.boolean(),
		progressRatio: z.number().min(0).max(1).optional(),
		badgeCount: NonNegativeIntegerSchema.optional(),
	})
	.strict();

const deliverySchema = z
	.object({
		itemId: IdSchema,
		itemUid: IdSchema,
		materialUid: IdSchema,
		generation: NonNegativeIntegerSchema,
		phase: z.enum([
			"outbound",
			"returning",
		]),
		origin: BoardLocationSchema,
		destination: BoardLocationSchema.nullable(),
		targetItemId: IdSchema.optional(),
	})
	.strict();

const environmentSchema = z
	.object({
		atmosphereUid: IdSchema.nullable(),
		assignmentRevision: NonNegativeIntegerSchema,
		transition: z
			.object({
				progress: z.number().min(0).max(1),
				sweep: AtmosphereSweepSchema,
				source: z.discriminatedUnion("kind", [
					z
						.object({
							kind: z.literal("atmosphere"),
							atmosphereUid: IdSchema,
						})
						.strict(),
					z
						.object({
							kind: z.literal("blend"),
							blend: AtmosphereTransitionBlendSchema,
						})
						.strict(),
				]),
			})
			.strict()
			.optional(),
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
		space: IdSchema,
		spaceUid: IdSchema,
		navigationNotice: navigationNoticeSchema.nullable(),
		actors: z.array(actorSchema),
		deliveries: z.array(deliverySchema),
		environment: environmentSchema,
	})
	.strict();

const ruleHintSchema = z
	.object({
		hint: z.string(),
		ruleSetUid: IdSchema,
		hintField: z
			.enum([
				"hintTrue",
				"hintFalse",
			])
			.optional(),
	})
	.strict();

const detailTargetSchema = z.discriminatedUnion("kind", [
	z
		.object({
			kind: z.literal("definition"),
			itemUid: IdSchema,
		})
		.strict(),
	z
		.object({
			kind: z.literal("live"),
			itemId: IdSchema,
			itemUid: IdSchema,
			revision: RevisionSchema,
		})
		.strict(),
	z
		.object({
			kind: z.literal("removed"),
			itemId: IdSchema,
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
	"waiting-inputs",
	"waiting-start",
	"running",
	"paused",
	"awaiting-outcome",
	"queued",
]);
const inputSchema = z.discriminatedUnion("type", [
	z
		.object({
			type: z.literal("materials"),
			inputIndex: NonNegativeIntegerSchema,
			filled: NonNegativeIntegerSchema,
			available: z.boolean(),
			availableQuantity: NonNegativeIntegerSchema,
			committed: z.boolean(),
			canWithdraw: z.boolean(),
			canAutofill: z.boolean(),
			clock: z
				.object({
					kind: z.enum([
						"expiry",
						"cycle",
					]),
					remainingMs: TimeSchema,
					durationMs: TimeSchema,
				})
				.strict()
				.optional(),
		})
		.strict(),
	z
		.object({
			type: z.literal("counter"),
			inputIndex: NonNegativeIntegerSchema,
			available: CounterNumberSchema.optional(),
			ready: z.boolean(),
			paid: z.boolean(),
		})
		.strict(),
]);

const lineSchema = z
	.object({
		executionUid: IdSchema,
		productionUid: IdSchema,
		lineUid: IdSchema,
		enabled: z.boolean(),
		blockingHint: ruleHintSchema.optional(),
		runtimeMs: TimeSchema.nullable(),
		selectedDefault: z.boolean(),
		materialVisualAvailable: z.boolean(),
		queueReady: z.boolean(),
		playReady: z.boolean(),
		controls: z
			.object({
				canSelectDefault: z.boolean(),
				canCancel: z.boolean(),
				canClear: z.boolean(),
				canRemoveLast: z.boolean(),
			})
			.strict(),
		work: z
			.object({
				status: workStatusSchema,
				queuedCount: NonNegativeIntegerSchema,
				jobId: IdSchema.optional(),
				firstQueueRequestId: IdSchema.optional(),
				lastQueueRequestId: IdSchema.optional(),
				remainingMs: TimeSchema.optional(),
				durationMs: TimeSchema.optional(),
			})
			.strict(),
		inputs: z.array(inputSchema),
	})
	.strict();

const detachedJobSchema = z
	.object({
		jobId: IdSchema,
		executionUid: IdSchema,
		lineUid: IdSchema,
		durationMs: TimeSchema,
		remainingMs: TimeSchema,
		status: workStatusSchema,
		ruleDisabled: z.boolean(),
		canCancel: z.boolean(),
		inputs: z.array(inputSchema),
	})
	.strict();

const reactionInputSchema = z.discriminatedUnion("type", [
	z
		.object({
			type: z.literal("materials"),
			inputIndex: NonNegativeIntegerSchema,
			storedQuantity: NonNegativeIntegerSchema,
			ready: z.boolean(),
		})
		.strict(),
	z
		.object({
			type: z.literal("counter"),
			inputIndex: NonNegativeIntegerSchema,
			available: CounterNumberSchema.optional(),
			ready: z.boolean(),
		})
		.strict(),
]);
const reactionSchema = z
	.object({
		uid: IdSchema,
		status: z
			.enum([
				"armed",
				"waiting",
				"fired",
				"faulted",
			])
			.optional(),
		observation: z
			.object({
				active: z.boolean(),
				hint: ruleHintSchema.optional(),
			})
			.strict()
			.optional(),
		candidates: z.array(
			z
				.object({
					executionUid: IdSchema,
					lineUid: IdSchema,
					requirementsMet: z.boolean().optional(),
					blockingHint: ruleHintSchema.optional(),
					inputs: z.array(reactionInputSchema),
				})
				.strict(),
		),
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
		lifetime: z
			.object({
				remainingMs: TimeSchema,
				totalMs: TimeSchema,
			})
			.strict()
			.optional(),
		interval: z
			.object({
				remainingMs: TimeSchema,
				durationMs: TimeSchema,
			})
			.strict()
			.optional(),
		activeJob: z
			.object({
				jobId: IdSchema,
				remainingMs: TimeSchema,
				durationMs: TimeSchema,
			})
			.strict()
			.optional(),
		defaultExecutionUid: IdSchema.nullable(),
		defaultLine: lineSchema.nullable(),
		canMake: z.boolean(),
		lines: z.array(lineSchema),
		detachedJobs: z.array(detachedJobSchema),
		reactions: z.array(reactionSchema),
	})
	.strict();

const dragSchema = z.discriminatedUnion("state", [
	z
		.object({
			gestureId: NonNegativeIntegerSchema,
			state: z.literal("active"),
			targetRevision: NonNegativeIntegerSchema,
			preview: z
				.union([
					z
						.object({
							kind: z.enum([
								"move",
								"swap",
								"interaction",
							]),
						})
						.strict(),
					z
						.object({
							kind: z.literal("ignored"),
							reason: z.literal("same-location"),
						})
						.strict(),
					z
						.object({
							kind: z.literal("reject"),
							reason: z.enum([
								"unsupported-target",
								"occupied",
								"blocked",
								"stale-source",
								"stale-target",
								"invalid-source",
								"invalid-target",
							]),
						})
						.strict(),
				])
				.nullable(),
			assistance: z
				.object({
					enabled: z.boolean(),
					clearItemIds: z.array(IdSchema),
				})
				.strict(),
		})
		.strict(),
	z
		.object({
			gestureId: NonNegativeIntegerSchema,
			state: z.literal("invalidated"),
			reason: z.enum([
				"source-unavailable",
				"source-moved",
				"board-retired",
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
const flightIdentitySchema = z
	.object({
		itemId: IdSchema,
		generation: NonNegativeIntegerSchema,
	})
	.strict();
const hintFields = {
	sequence: NonNegativeIntegerSchema,
	space: IdSchema,
};
const hintSchema = z.discriminatedUnion("kind", [
	z
		.object({
			...hintFields,
			kind: z.literal("production-started"),
			ownerItemId: IdSchema,
			executionUid: IdSchema,
		})
		.strict(),
	z
		.object({
			...hintFields,
			kind: z.literal("move-contact"),
			source: z
				.object({
					itemId: IdSchema,
					appearance: appearanceSchema,
					location: BoardLocationSchema,
				})
				.strict(),
			target: z
				.object({
					itemId: IdSchema,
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
					itemId: IdSchema,
					appearance: appearanceSchema,
					location: BoardLocationSchema,
				})
				.strict(),
			origin: z
				.object({
					itemId: IdSchema,
					location: BoardLocationSchema,
				})
				.strict()
				.optional(),
		})
		.strict(),
	z
		.object({
			...hintFields,
			kind: z.literal("delivery-departed"),
			delivery: deliverySchema,
			previousBoardLocation: BoardLocationSchema,
			appearance: appearanceSchema,
		})
		.strict(),
	z
		.object({
			...hintFields,
			kind: z.literal("delivery-retargeted"),
			flight: flightIdentitySchema,
			delivery: deliverySchema,
		})
		.strict(),
	z
		.object({
			...hintFields,
			kind: z.literal("delivery-ended"),
			flight: flightIdentitySchema,
			result: z.discriminatedUnion("kind", [
				z
					.object({
						kind: z.literal("board"),
						itemUid: IdSchema,
						location: BoardLocationSchema,
					})
					.strict(),
				z
					.object({
						kind: z.literal("off-board"),
						itemUid: IdSchema,
					})
					.strict(),
				z
					.object({
						kind: z.literal("removed"),
					})
					.strict(),
			]),
		})
		.strict(),
	z
		.object({
			...hintFields,
			kind: z.literal("audio"),
			event: SfxEventEnumSchema,
			strength: z.number().min(1).max(3),
		})
		.strict(),
]);

/** Process-independent semantic values; immutable content references resolve in the host's exact catalog. */
export const GameViewSchema = z
	.object({
		board: boardSchema.nullable(),
		detail: detailSchema.nullable(),
		drag: dragSchema.nullable(),
		hints: z.array(hintSchema).max(128),
	})
	.strict()
	.meta({
		id: "GameViewSchema",
	});
export type GameViewSchema = typeof GameViewSchema;
export namespace GameViewSchema {
	export type Type = z.infer<GameViewSchema>;
	export type Actor = z.infer<typeof actorSchema>;
	export type Delivery = z.infer<typeof deliverySchema>;
	export type Environment = z.infer<typeof environmentSchema>;
	export type Board = z.infer<typeof boardSchema>;
	export type NavigationNotice = z.infer<typeof navigationNoticeSchema>;
	export type RuleHint = z.infer<typeof ruleHintSchema>;
	export type DetailTarget = z.infer<typeof detailTargetSchema>;
	export type Detail = z.infer<typeof detailSchema>;
	export type DetailLine = z.infer<typeof lineSchema>;
	export type DetailInput = z.infer<typeof inputSchema>;
	export type DetachedJob = z.infer<typeof detachedJobSchema>;
	export type Reaction = z.infer<typeof reactionSchema>;
	export type ReactionInput = z.infer<typeof reactionInputSchema>;
	export type Drag = z.infer<typeof dragSchema>;
	export type DragPreview = NonNullable<
		Extract<
			Drag,
			{
				state: "active";
			}
		>["preview"]
	>;
	export type Hint = z.infer<typeof hintSchema>;
}
