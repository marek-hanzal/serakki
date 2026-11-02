import { isMatching, match } from "ts-pattern";

import type { GameEventBatchSchema } from "~/game-event/schema/GameEventBatchSchema";
import type { GameEventSchema } from "~/game-event/schema/GameEventSchema";
import { GameEventEnumSchema } from "~/game-event/schema/GameEventEnumSchema";
import type { GameAudioCue } from "~/game-audio/type/GameAudioCue";

type AudibleGameEvent = Exclude<
	GameEventEnumSchema.Type,
	"item:removed" | "space:reset" | "counter:changed"
>;
type GameEventAudioCue = GameAudioCue & {
	readonly event: AudibleGameEvent;
};

const maximumBatchCues = 6;

const cuePriority: Record<AudibleGameEvent, number> = {
	[GameEventEnumSchema.enum.CurrentSpaceChanged]: 1,
	[GameEventEnumSchema.enum.JobQueued]: 1,
	[GameEventEnumSchema.enum.LineInputAutofillStarted]: 2,
	[GameEventEnumSchema.enum.JobQueueCleared]: 2,
	[GameEventEnumSchema.enum.JobStarted]: 2,
	[GameEventEnumSchema.enum.JobCompleted]: 3,
	[GameEventEnumSchema.enum.JobAborted]: 3,
	[GameEventEnumSchema.enum.ItemDiscarded]: 3,
	[GameEventEnumSchema.enum.ItemInteracted]: 3,
	[GameEventEnumSchema.enum.ItemExpired]: 3,
	[GameEventEnumSchema.enum.ItemSpawned]: 2,
	[GameEventEnumSchema.enum.ItemPlaced]: 2,
	[GameEventEnumSchema.enum.ItemMoved]: 2,
	[GameEventEnumSchema.enum.ItemSwapped]: 2,
	[GameEventEnumSchema.enum.ItemConsumed]: 2,
	[GameEventEnumSchema.enum.ItemInputStored]: 2,
	[GameEventEnumSchema.enum.ItemDisappeared]: 3,
};

const clampStrengthFn = (strength: number) => Math.min(3, Math.max(1, strength));

const strengthForQuantityFn = (quantity: number) =>
	clampStrengthFn(1 + Math.log2(Math.max(1, quantity)));

const cueFn = (event: AudibleGameEvent, strength: number): GameEventAudioCue => ({
	event,
	strength: clampStrengthFn(strength),
});

const readGameAudioCueFn = (event: GameEventSchema.Type): GameEventAudioCue | undefined =>
	match(event)
		.with(
			{
				type: GameEventEnumSchema.enum.CounterChanged,
			},
			{
				type: GameEventEnumSchema.enum.SpaceReset,
			},
			() => undefined,
		)
		.with(
			{
				type: GameEventEnumSchema.enum.ItemRemoved,
			},
			() => undefined,
		)
		.with(
			{
				type: GameEventEnumSchema.enum.CurrentSpaceChanged,
			},
			() => cueFn(GameEventEnumSchema.enum.CurrentSpaceChanged, 1),
		)
		.with(
			{
				type: GameEventEnumSchema.enum.LineInputAutofillStarted,
			},
			(event) => cueFn(event.type, strengthForQuantityFn(event.scheduledQuantity)),
		)
		.with(
			{
				type: GameEventEnumSchema.enum.JobQueued,
			},
			(event) => cueFn(event.type, 1),
		)
		.with(
			{
				type: GameEventEnumSchema.enum.JobQueueCleared,
			},
			(event) => cueFn(event.type, strengthForQuantityFn(event.clearedRequestCount)),
		)
		.with(
			{
				type: GameEventEnumSchema.enum.JobStarted,
			},
			(event) => cueFn(event.type, 1),
		)
		.with(
			{
				type: GameEventEnumSchema.enum.JobCompleted,
			},
			(event) => cueFn(event.type, 2),
		)
		.with(
			{
				type: GameEventEnumSchema.enum.JobAborted,
			},
			(event) => cueFn(event.type, 2),
		)
		.with(
			{
				type: GameEventEnumSchema.enum.ItemDiscarded,
			},
			(event) =>
				cueFn(
					GameEventEnumSchema.enum.ItemDiscarded,
					strengthForQuantityFn(event.quantity),
				),
		)
		.with(
			{
				type: GameEventEnumSchema.enum.ItemInteracted,
			},
			() => cueFn(GameEventEnumSchema.enum.ItemInteracted, 2),
		)
		.with(
			{
				type: GameEventEnumSchema.enum.ItemExpired,
			},
			() => cueFn(GameEventEnumSchema.enum.ItemExpired, 1),
		)
		.with(
			{
				type: GameEventEnumSchema.enum.ItemSpawned,
			},
			() => cueFn(GameEventEnumSchema.enum.ItemSpawned, 1),
		)
		.with(
			{
				type: GameEventEnumSchema.enum.ItemPlaced,
			},
			() => cueFn(GameEventEnumSchema.enum.ItemPlaced, 1),
		)
		.with(
			{
				type: GameEventEnumSchema.enum.ItemMoved,
			},
			() => cueFn(GameEventEnumSchema.enum.ItemMoved, 1),
		)
		.with(
			{
				type: GameEventEnumSchema.enum.ItemConsumed,
			},
			() => cueFn(GameEventEnumSchema.enum.ItemConsumed, 1),
		)
		.with(
			{
				type: GameEventEnumSchema.enum.ItemInputStored,
			},
			() => cueFn(GameEventEnumSchema.enum.ItemInputStored, 1),
		)
		.with(
			{
				type: GameEventEnumSchema.enum.ItemDisappeared,
			},
			() => cueFn(GameEventEnumSchema.enum.ItemDisappeared, 1),
		)
		.with(
			{
				type: GameEventEnumSchema.enum.ItemSwapped,
			},
			() => cueFn(GameEventEnumSchema.enum.ItemSwapped, 1),
		)
		.exhaustive();

const coalesceCuesFn = (
	events: ReadonlyArray<GameEventSchema.Type>,
): ReadonlyArray<GameEventAudioCue> => {
	const cues: Array<GameEventAudioCue> = [];
	const indexByEvent = new Map<GameEventEnumSchema.Type, number>();
	// Move owns this identity's relocation sound, including a Move-triggered interaction return.
	// Placement facts still serve presentation; unrelated identities keep their placement SFX.
	const movedItemIds = new Set(
		events.flatMap((event) =>
			match(event)
				.with(
					{
						type: GameEventEnumSchema.enum.ItemMoved,
					},
					({ itemId }) => [
						itemId,
					],
				)
				.otherwise(() => []),
		),
	);

	for (const event of events) {
		if (
			isMatching(
				{
					type: GameEventEnumSchema.enum.ItemPlaced,
				},
				event,
			) &&
			movedItemIds.has(event.itemId)
		)
			continue;
		const next = readGameAudioCueFn(event);
		if (next === undefined) continue;
		const existingIndex = indexByEvent.get(next.event);
		if (existingIndex === undefined) {
			indexByEvent.set(next.event, cues.length);
			cues.push(next);
			continue;
		}
		const existing = cues[existingIndex];
		if (existing === undefined) continue;
		cues[existingIndex] = {
			...existing,
			strength: clampStrengthFn(Math.max(existing.strength, next.strength) + 0.25),
		};
	}

	return cues;
};

/** Projects one committed event batch into a small, readable set of audio intentions. */
export const readGameAudioCuesFn = (
	batch: GameEventBatchSchema.Type,
): ReadonlyArray<GameAudioCue> => {
	const cues = coalesceCuesFn(batch.events);
	if (cues.length <= maximumBatchCues) return cues;

	const ranked = cues
		.map((candidate, index) => ({
			candidate,
			index,
		}))
		.sort(
			(left, right) =>
				cuePriority[right.candidate.event] - cuePriority[left.candidate.event] ||
				left.index - right.index,
		);

	return ranked
		.slice(0, maximumBatchCues)
		.sort((left, right) => left.index - right.index)
		.map(({ candidate }) => candidate);
};
