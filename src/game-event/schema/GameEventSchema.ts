import { RuntimeIdSchema } from "~/runtime-identity/schema/RuntimeIdSchema";
import { CounterStateSchema } from "~/counter/schema/CounterStateSchema";
import { z } from "zod";
import { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";

import { IdSchema } from "~/game-value/schema/IdSchema";
import { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";

import { GameEventEnumSchema } from "./GameEventEnumSchema";

const spaceResetEventSchema = z
	.object({
		type: GameEventEnumSchema.extract([
			"SpaceReset",
		]),
		space: RuntimeIdSchema,
		spaceUid: IdSchema,
	})
	.strict();

const currentSpaceChangedEventSchema = z
	.object({
		type: GameEventEnumSchema.extract([
			"CurrentSpaceChanged",
		]),
		previousSpace: RuntimeIdSchema.or(z.literal(0)),
		currentSpace: RuntimeIdSchema,
		/** Captured active definition of the viewed instance destroyed during this transition. */
		destroyedSpaceUid: IdSchema.optional(),
	})
	.strict();

const jobStartedEventSchema = z
	.object({
		type: GameEventEnumSchema.extract([
			"JobStarted",
		]),
		space: RuntimeIdSchema.describe("The physical Space where this event occurred."),
		jobId: RuntimeIdSchema,
		ownerItemId: RuntimeIdSchema,
		itemUid: IdSchema,
		productionUid: IdSchema,
	})
	.strict();

const jobCompletedEventSchema = z
	.object({
		type: GameEventEnumSchema.extract([
			"JobCompleted",
		]),
		space: RuntimeIdSchema.describe("The physical Space where this event occurred."),
		jobId: RuntimeIdSchema,
		ownerItemId: RuntimeIdSchema,
		itemUid: IdSchema,
		productionUid: IdSchema,
	})
	.strict();

const jobAbortedEventSchema = z
	.object({
		type: GameEventEnumSchema.extract([
			"JobAborted",
		]),
		space: RuntimeIdSchema.describe("The physical Space where this event occurred."),
		jobId: RuntimeIdSchema,
		ownerItemId: RuntimeIdSchema,
		itemUid: IdSchema,
		productionUid: IdSchema,
		reason: z.enum([
			"owner-removed",
			"player-cancelled",
		]),
	})
	.strict();

const itemInteractedEventSchema = z
	.object({
		type: GameEventEnumSchema.extract([
			"ItemInteracted",
		]),
		space: RuntimeIdSchema.describe("The physical Space where this event occurred."),
		sourceItemId: RuntimeIdSchema,
		sourceItemUid: IdSchema,
		targetItemId: RuntimeIdSchema,
		targetItemUid: IdSchema,
		interactionUid: IdSchema,
		on: z.enum([
			"apply",
			"receive",
		]),
		via: z.literal("move").optional(),
		targetLocation: BoardLocationSchema.optional(),
	})
	.strict();

const itemSpawnedEventSchema = z
	.object({
		type: GameEventEnumSchema.extract([
			"ItemSpawned",
		]),
		itemId: RuntimeIdSchema,
		itemUid: IdSchema,
		originItemId: RuntimeIdSchema,
		location: BoardLocationSchema,
	})
	.strict();

const itemSwappedEventSchema = z
	.object({
		type: GameEventEnumSchema.extract([
			"ItemSwapped",
		]),
		sourceItemId: RuntimeIdSchema,
		sourceItemUid: IdSchema,
		targetItemId: RuntimeIdSchema,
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
		itemId: RuntimeIdSchema,
		itemUid: IdSchema,
		originItemId: RuntimeIdSchema,
		previousLocation: BoardLocationSchema,
		location: BoardLocationSchema,
	})
	.strict();

const itemMovedEventSchema = z
	.object({
		type: GameEventEnumSchema.extract([
			"ItemMoved",
		]),
		itemId: RuntimeIdSchema,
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
		space: RuntimeIdSchema.describe("The physical Space where this event occurred."),
		sourceItemId: RuntimeIdSchema,
		ownerItemId: RuntimeIdSchema,
		itemUid: IdSchema,
		sourceLocation: BoardLocationSchema,
	})
	.strict();

const itemDisappearedEventSchema = z
	.object({
		type: GameEventEnumSchema.extract([
			"ItemDisappeared",
		]),
		space: RuntimeIdSchema.describe("The physical Space where this event occurred."),
		itemId: RuntimeIdSchema,
		itemUid: IdSchema,
		location: BoardLocationSchema,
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
	z
		.object({
			type: z.literal("counter:changed"),
			itemId: RuntimeIdSchema,
			itemUid: IdSchema,
			counterUid: IdSchema,
			previous: CounterStateSchema,
			state: CounterStateSchema,
		})
		.strict(),
	spaceResetEventSchema,
	itemRemovedEventSchema,
	currentSpaceChangedEventSchema,
	jobStartedEventSchema,
	jobCompletedEventSchema,
	jobAbortedEventSchema,
	itemInteractedEventSchema,
	itemSpawnedEventSchema,
	itemPlacedEventSchema,
	itemMovedEventSchema,
	itemSwappedEventSchema,
	itemConsumedEventSchema,
	itemDisappearedEventSchema,
]);

export type GameEventSchema = typeof GameEventSchema;

export namespace GameEventSchema {
	export type Type = z.infer<GameEventSchema>;
	export type CurrentSpaceChanged = z.infer<typeof currentSpaceChangedEventSchema>;
}
