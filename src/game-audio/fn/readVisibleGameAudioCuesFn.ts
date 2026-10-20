import { match } from "ts-pattern";
import type { GameConfig } from "~/game-config/type/GameConfig";
import type { GameAudioCue } from "~/game-audio/type/GameAudioCue";
import { GameEventEnumSchema } from "~/game-event/schema/GameEventEnumSchema";
import type { CommittedTransitionSchema } from "~/game-runtime/schema/CommittedTransitionSchema";
import { readGameAudioCuesFn } from "~/game-audio/fn/readGameAudioCuesFn";

/** Filters by the captured event-time Space; endpoint snapshots cannot reconstruct earlier movement or ancestry. */
export const readVisibleGameAudioCuesFn = (
	transition: CommittedTransitionSchema.Type,
	items: GameConfig["itemById"],
): ReadonlyArray<GameAudioCue> => {
	const visibleEvents = transition.events.filter((event) => {
		const space = match(event)
			.with(
				{
					type: GameEventEnumSchema.enum.CurrentSpaceChanged,
				},
				() => transition.runtime.currentSpace,
			)
			.with(
				{
					type: GameEventEnumSchema.enum.BoardTemplateApplied,
				},
				{
					type: GameEventEnumSchema.enum.ItemRemoved,
				},
				() => undefined,
			)
			.with(
				{
					type: GameEventEnumSchema.enum.ItemExpired,
				},
				{
					type: GameEventEnumSchema.enum.ItemSpawned,
				},
				{
					type: GameEventEnumSchema.enum.ItemPlaced,
				},
				{
					type: GameEventEnumSchema.enum.ItemMoved,
				},
				{
					type: GameEventEnumSchema.enum.ItemUnitSpent,
				},
				{
					type: GameEventEnumSchema.enum.ItemDepleted,
				},
				(event) => event.location.space,
			)
			.with(
				{
					type: GameEventEnumSchema.enum.ItemSwapped,
				},
				(event) => event.sourceLocation.space,
			)
			.with(
				{
					type: GameEventEnumSchema.enum.ItemInputStored,
				},
				(event) => event.previousSourceLocation.space,
			)
			.with(
				{
					type: GameEventEnumSchema.enum.ItemConsumed,
				},
				{
					type: GameEventEnumSchema.enum.ItemMerged,
				},
				{
					type: GameEventEnumSchema.enum.LineInputAutofillStarted,
				},
				{
					type: GameEventEnumSchema.enum.JobQueued,
				},
				{
					type: GameEventEnumSchema.enum.JobQueueCleared,
				},
				{
					type: GameEventEnumSchema.enum.JobStarted,
				},
				{
					type: GameEventEnumSchema.enum.JobCompleted,
				},
				{
					type: GameEventEnumSchema.enum.JobAborted,
				},
				{
					type: GameEventEnumSchema.enum.ItemDiscarded,
				},
				{
					type: GameEventEnumSchema.enum.ItemDisappeared,
				},
				(event) => event.space,
			)
			.exhaustive();
		return space === transition.runtime.currentSpace;
	});
	return visibleEvents.length === 0
		? []
		: readGameAudioCuesFn(
				{
					events: visibleEvents,
				},
				items,
			);
};
