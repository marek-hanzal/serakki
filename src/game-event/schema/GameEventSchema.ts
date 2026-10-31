import { StackLocationSchema } from "~/item-location/schema/StackLocationSchema";
import { z } from "zod";
import { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";

import { IdSchema } from "~/game-value/schema/IdSchema";
import { NonNegativeIntegerSchema } from "~/game-value/schema/NonNegativeIntegerSchema";
import { PositiveIntegerSchema } from "~/game-value/schema/PositiveIntegerSchema";
import { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
import { InputLocationSchema } from "~/item-location/schema/InputLocationSchema";
import { LocationSchema } from "~/item-location/schema/LocationSchema";
import { ReservedLocationSchema } from "~/item-location/schema/ReservedLocationSchema";
import { SourceActionSchema } from "~/item-merge/schema/SourceActionSchema";
import { TargetEffectSchema } from "~/item-merge/schema/TargetEffectSchema";

import { GameEventEnumSchema } from "./GameEventEnumSchema";

const spaceResetEventSchema = z
	.object({
		type: GameEventEnumSchema.extract([
			"SpaceReset",
		]),
		space: IdSchema,
		spaceUid: IdSchema,
	})
	.strict();

const currentSpaceChangedEventSchema = z
	.object({
		type: GameEventEnumSchema.extract([
			"CurrentSpaceChanged",
		]),
		previousSpace: IdSchema,
		currentSpace: IdSchema,
	})
	.strict();

const lineInputAutofillStartedEventSchema = z
	.object({
		type: GameEventEnumSchema.extract([
			"LineInputAutofillStarted",
		]),
		space: IdSchema.describe("The physical Space where this event occurred."),
		ownerItemId: IdSchema,
		itemUid: IdSchema,
		executionUid: IdSchema,
		scheduledQuantity: PositiveIntegerSchema,
	})
	.strict();

const jobQueuedEventSchema = z
	.object({
		type: GameEventEnumSchema.extract([
			"JobQueued",
		]),
		space: IdSchema.describe("The physical Space where this event occurred."),
		requestId: IdSchema,
		ownerItemId: IdSchema,
		itemUid: IdSchema,
		executionUid: IdSchema,
	})
	.strict();

const jobQueueClearedEventSchema = z
	.object({
		type: GameEventEnumSchema.extract([
			"JobQueueCleared",
		]),
		space: IdSchema.describe("The physical Space where this event occurred."),
		ownerItemId: IdSchema,
		itemUid: IdSchema,
		clearedRequestCount: PositiveIntegerSchema,
	})
	.strict();

const jobStartedEventSchema = z
	.object({
		type: GameEventEnumSchema.extract([
			"JobStarted",
		]),
		space: IdSchema.describe("The physical Space where this event occurred."),
		jobId: IdSchema,
		ownerItemId: IdSchema,
		itemUid: IdSchema,
		executionUid: IdSchema,
	})
	.strict();

const jobCompletedEventSchema = z
	.object({
		type: GameEventEnumSchema.extract([
			"JobCompleted",
		]),
		space: IdSchema.describe("The physical Space where this event occurred."),
		jobId: IdSchema,
		ownerItemId: IdSchema,
		itemUid: IdSchema,
		executionUid: IdSchema,
	})
	.strict();

const jobAbortedEventSchema = z
	.object({
		type: GameEventEnumSchema.extract([
			"JobAborted",
		]),
		space: IdSchema.describe("The physical Space where this event occurred."),
		jobId: IdSchema,
		ownerItemId: IdSchema,
		itemUid: IdSchema,
		executionUid: IdSchema,
		reason: z.enum([
			"owner-removed",
			"material-expired",
			"material-depleted",
			"material-transformed",
			"material-removed",
			"player-cancelled",
		]),
	})
	.strict();

const itemDiscardedEventSchema = z
	.object({
		type: GameEventEnumSchema.extract([
			"ItemDiscarded",
		]),
		space: IdSchema.describe("The physical Space where this event occurred."),
		ownerItemId: IdSchema,
		itemUid: IdSchema,
		itemId: IdSchema.optional(),
		quantity: PositiveIntegerSchema,
		source: z.enum([
			"consumed-input",
			"reservation",
			"buffer",
			"expiry-outcome",
			"depletion-outcome",
		]),
		reason: z.enum([
			"job-aborted",
			"board:full",
		]),
	})
	.strict();

const itemMergedEventSchema = z
	.object({
		type: GameEventEnumSchema.extract([
			"ItemMerged",
		]),
		space: IdSchema.describe("The physical Space where this event occurred."),
		sourceItemId: IdSchema,
		sourceItemUid: IdSchema,
		targetItemId: IdSchema,
		targetItemUid: IdSchema,
		action: SourceActionSchema,
		effect: TargetEffectSchema,
		resultItemUid: IdSchema.optional(),
		via: z
			.enum([
				"move",
				"placement",
			])
			.optional(),
		targetLocation: BoardLocationSchema.optional(),
	})
	.strict();

const itemExpiredEventSchema = z
	.object({
		type: GameEventEnumSchema.extract([
			"ItemExpired",
		]),
		itemId: IdSchema,
		itemUid: IdSchema,
		location: BoardLocationSchema,
	})
	.strict();

const itemSpawnedEventSchema = z
	.object({
		type: GameEventEnumSchema.extract([
			"ItemSpawned",
		]),
		itemId: IdSchema,
		itemUid: IdSchema,
		originItemId: IdSchema,
		location: BoardLocationSchema,
	})
	.strict();

const itemSwappedEventSchema = z
	.object({
		type: GameEventEnumSchema.extract([
			"ItemSwapped",
		]),
		sourceItemId: IdSchema,
		sourceItemUid: IdSchema,
		targetItemId: IdSchema,
		targetItemUid: IdSchema,
		sourceLocation: BoardLocationSchema,
		targetLocation: BoardLocationSchema,
	})
	.strict();

const itemPlacedEventSchema = z
	.object({
		type: GameEventEnumSchema.extract([
			"ItemPlaced",
		]),
		itemId: IdSchema,
		itemUid: IdSchema,
		originItemId: IdSchema,
		previousLocation: z.union([
			StackLocationSchema,
			InputLocationSchema,
			ReservedLocationSchema,
			BoardLocationSchema,
		]),
		location: BoardLocationSchema,
	})
	.strict();

const itemMovedEventSchema = z
	.object({
		type: GameEventEnumSchema.extract([
			"ItemMoved",
		]),
		itemId: IdSchema,
		itemUid: IdSchema,
		previousLocation: BoardLocationSchema,
		location: BoardLocationSchema,
	})
	.strict();

const itemConsumedEventSchema = z
	.object({
		type: GameEventEnumSchema.extract([
			"ItemConsumed",
		]),
		space: IdSchema.describe("The physical Space where this event occurred."),
		sourceItemId: IdSchema,
		itemUid: IdSchema,
		sourceLocation: InputLocationSchema,
	})
	.strict();

const itemInputStoredEventSchema = z
	.object({
		type: GameEventEnumSchema.extract([
			"ItemInputStored",
		]),
		sourceItemId: IdSchema,
		itemUid: IdSchema,
		previousSourceLocation: BoardLocationSchema,
		ownerItemId: IdSchema,
		executionUid: IdSchema,
		inputIndex: z.number().int().nonnegative(),
	})
	.strict();

const itemUnitSpentEventSchema = z
	.object({
		type: GameEventEnumSchema.extract([
			"ItemUnitSpent",
		]),
		itemId: IdSchema,
		itemUid: IdSchema,
		location: BoardLocationSchema,
		previousUnits: z.number().int().positive(),
		resultingUnits: NonNegativeIntegerSchema,
	})
	.strict()
	.refine((event) => event.resultingUnits < event.previousUnits, {
		message: "resultingUnits must be less than previousUnits",
	});

const itemDepletedEventSchema = z
	.object({
		type: GameEventEnumSchema.extract([
			"ItemDepleted",
		]),
		itemId: IdSchema,
		itemUid: IdSchema,
		location: BoardLocationSchema,
	})
	.strict();

const itemDisappearedEventSchema = z
	.object({
		type: GameEventEnumSchema.extract([
			"ItemDisappeared",
		]),
		space: IdSchema.describe("The physical Space where this event occurred."),
		itemId: IdSchema,
		itemUid: IdSchema,
		location: LocationSchema,
	})
	.strict();

const itemRemovedEventSchema = z
	.object({
		type: GameEventEnumSchema.extract([
			"ItemRemoved",
		]),
		/** Exact terminal instance value captured by the removal operation, not the previous commit. */
		snapshot: RuntimeItemSchema,
	})
	.strict();

/**
 * Exact semantic facts emitted by successful engine commits.
 *
 * This union deliberately excludes animation, timing, and renderer intent.
 * Presentation may derive cues from committed facts, but engine commands must
 * never encode choreography into the authoritative event vocabulary.
 */
export const GameEventSchema = z.discriminatedUnion("type", [
	spaceResetEventSchema,
	itemRemovedEventSchema,
	currentSpaceChangedEventSchema,
	jobQueuedEventSchema,
	lineInputAutofillStartedEventSchema,
	jobQueueClearedEventSchema,
	jobStartedEventSchema,
	jobCompletedEventSchema,
	jobAbortedEventSchema,
	itemDiscardedEventSchema,
	itemMergedEventSchema,
	itemExpiredEventSchema,
	itemSpawnedEventSchema,
	itemPlacedEventSchema,
	itemMovedEventSchema,
	itemSwappedEventSchema,
	itemConsumedEventSchema,
	itemInputStoredEventSchema,
	itemUnitSpentEventSchema,
	itemDepletedEventSchema,
	itemDisappearedEventSchema,
]);

export type GameEventSchema = typeof GameEventSchema;

export namespace GameEventSchema {
	export type Type = z.infer<GameEventSchema>;
}
