import { match } from "ts-pattern";

import type { GameEventBatchSchema } from "~/game-event/schema/GameEventBatchSchema";
import type { GameEventSchema } from "~/game-event/schema/GameEventSchema";
import { GameEventEnumSchema } from "~/game-event/schema/GameEventEnumSchema";
import type { GameConfig } from "~/game-config/type/GameConfig";
import type { GameAudioCue } from "~/game-audio/type/GameAudioCue";

type AudibleGameEvent = Exclude<
	GameEventEnumSchema.Type,
	"item:removed" | "board:template-applied"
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
	[GameEventEnumSchema.enum.ItemMerged]: 3,
	[GameEventEnumSchema.enum.ItemExpired]: 3,
	[GameEventEnumSchema.enum.ItemSpawned]: 2,
	[GameEventEnumSchema.enum.ItemPlaced]: 2,
	[GameEventEnumSchema.enum.ItemMoved]: 2,
	[GameEventEnumSchema.enum.ItemSwapped]: 2,
	[GameEventEnumSchema.enum.ItemConsumed]: 2,
	[GameEventEnumSchema.enum.ItemInputStored]: 2,
	[GameEventEnumSchema.enum.ItemUnitSpent]: 2,
	[GameEventEnumSchema.enum.ItemDepleted]: 3,
	[GameEventEnumSchema.enum.ItemDisappeared]: 3,
};

const clampStrengthFn = (strength: number) => Math.min(3, Math.max(1, strength));

const strengthForQuantityFn = (quantity: number) =>
	clampStrengthFn(1 + Math.log2(Math.max(1, quantity)));

const cueFn = (event: AudibleGameEvent, strength: number): GameEventAudioCue => ({
	event,
	strength: clampStrengthFn(strength),
});

const readJobAudioCueFn = (
	event: {
		readonly type: AudibleGameEvent;
		readonly itemUid: string;
	},
	items: GameConfig["itemById"],
	strength: number,
): GameEventAudioCue | undefined => {
	const ui = items.get(event.itemUid)?.ui;
	return ui === "simple" || ui === "direct" ? undefined : cueFn(event.type, strength);
};

const readGameAudioCueFn = (
	event: GameEventSchema.Type,
	items: GameConfig["itemById"],
): GameEventAudioCue | undefined =>
	match(event)
		.with(
			{
				type: GameEventEnumSchema.enum.BoardTemplateApplied,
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
			(event) =>
				readJobAudioCueFn(event, items, strengthForQuantityFn(event.scheduledQuantity)),
		)
		.with(
			{
				type: GameEventEnumSchema.enum.JobQueued,
			},
			(event) => readJobAudioCueFn(event, items, 1),
		)
		.with(
			{
				type: GameEventEnumSchema.enum.JobQueueCleared,
			},
			(event) =>
				readJobAudioCueFn(event, items, strengthForQuantityFn(event.clearedRequestCount)),
		)
		.with(
			{
				type: GameEventEnumSchema.enum.JobStarted,
			},
			(event) => readJobAudioCueFn(event, items, 1),
		)
		.with(
			{
				type: GameEventEnumSchema.enum.JobCompleted,
			},
			(event) => readJobAudioCueFn(event, items, 2),
		)
		.with(
			{
				type: GameEventEnumSchema.enum.JobAborted,
			},
			(event) => readJobAudioCueFn(event, items, 2),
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
				type: GameEventEnumSchema.enum.ItemMerged,
			},
			() => cueFn(GameEventEnumSchema.enum.ItemMerged, 2),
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
				type: GameEventEnumSchema.enum.ItemUnitSpent,
			},
			(event) =>
				cueFn(
					GameEventEnumSchema.enum.ItemUnitSpent,
					event.previousUnits - event.resultingUnits,
				),
		)
		.with(
			{
				type: GameEventEnumSchema.enum.ItemDepleted,
			},
			() => cueFn(GameEventEnumSchema.enum.ItemDepleted, 1),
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
	items: GameConfig["itemById"],
): ReadonlyArray<GameEventAudioCue> => {
	const cues: Array<GameEventAudioCue> = [];
	const indexByEvent = new Map<GameEventEnumSchema.Type, number>();
	// Move owns this identity's relocation sound, including a Move-triggered merge return.
	// Placement facts still serve presentation; unrelated identities keep their placement SFX.
	const movedItemIds = new Set(
		events.flatMap((event) =>
			event.type === GameEventEnumSchema.enum.ItemMoved
				? [
						event.itemId,
					]
				: [],
		),
	);

	for (const event of events) {
		if (event.type === GameEventEnumSchema.enum.ItemPlaced && movedItemIds.has(event.itemId))
			continue;
		const next = readGameAudioCueFn(event, items);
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
	items: GameConfig["itemById"],
): ReadonlyArray<GameAudioCue> => {
	const cues = coalesceCuesFn(batch.events, items);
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
