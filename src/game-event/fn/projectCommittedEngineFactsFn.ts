import { NonExhaustiveError } from "ts-pattern";

import { GameEventEnumSchema } from "~/game-event/schema/GameEventEnumSchema";
import type { GameEventSchema } from "~/game-event/schema/GameEventSchema";
import type { EngineFact } from "~/game-event/type/EngineFact";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import type { RuntimeItemSchema } from "~/game-runtime/schema/RuntimeItemSchema";
import type { IdSchema } from "~/game-value/schema/IdSchema";

type LifecycleFact = Extract<
	EngineFact,
	{
		type: "lifecycle:settled";
	}
>;
type Candidate = GameEventSchema.Type | LifecycleFact;

/** Only receipt participants need previous membership; finding them all proves the rest irrelevant. */
const readPreviousIdsFn = (
	previousItems: readonly RuntimeItemSchema.Type[],
	candidates: readonly Candidate[],
) => {
	const requestedIds = new Set<IdSchema.Type>();
	for (const candidate of candidates) {
		switch (candidate.type) {
			case "lifecycle:settled":
			case GameEventEnumSchema.enum.CounterChanged:
				requestedIds.add(candidate.itemId);
				continue;
			case GameEventEnumSchema.enum.ItemRemoved:
				requestedIds.add(candidate.snapshot.id);
				continue;
			case GameEventEnumSchema.enum.SpaceReset:
			case GameEventEnumSchema.enum.CurrentSpaceChanged:
			case GameEventEnumSchema.enum.JobStarted:
			case GameEventEnumSchema.enum.JobCompleted:
			case GameEventEnumSchema.enum.JobAborted:
			case GameEventEnumSchema.enum.ItemInteracted:
			case GameEventEnumSchema.enum.ItemSpawned:
			case GameEventEnumSchema.enum.ItemPlaced:
			case GameEventEnumSchema.enum.ItemMoved:
			case GameEventEnumSchema.enum.ItemSwapped:
			case GameEventEnumSchema.enum.ItemConsumed:
			case GameEventEnumSchema.enum.ItemDisappeared:
				continue;
		}
		candidate satisfies never;
	}
	const previousIds = new Set<IdSchema.Type>();
	if (requestedIds.size === 0) return previousIds;
	for (const item of previousItems) {
		if (!requestedIds.has(item.id)) continue;
		previousIds.add(item.id);
		if (previousIds.size === requestedIds.size) break;
	}
	return previousIds;
};

const expandOutcomeFactsFn = (facts: readonly EngineFact[]): EngineFact[] =>
	facts.flatMap((fact): EngineFact[] => {
		if (fact.type !== "outcome:applied")
			return [
				fact,
			];
		return fact.effects.flatMap((effect): EngineFact[] => {
			switch (effect.type) {
				case "move":
				case "remove":
				case "replace":
				case "counter":
				case "order":
					return expandOutcomeFactsFn(effect.facts);
				case "item": {
					const applied: EngineFact = {
						...fact,
						effects: [
							effect,
						],
					};
					return effect.facts === undefined
						? [
								applied,
							]
						: [
								applied,
								...expandOutcomeFactsFn(effect.facts),
							];
				}
				case "space-reset":
					return [
						{
							...fact,
							effects: [
								effect,
							],
						},
					];
				default:
					throw new NonExhaustiveError(effect satisfies never);
			}
		});
	});

const projectSpaceResetEventsFn = (
	effect: EngineFact.AppliedOutcome.SpaceReset,
): GameEventSchema.Type[] => [
	...(effect.evacuation === undefined
		? []
		: [
				effect.evacuation,
			]),
	...effect.removed.map(
		(snapshot): GameEventSchema.Type => ({
			type: GameEventEnumSchema.enum.ItemRemoved,
			snapshot,
		}),
	),
	{
		type: GameEventEnumSchema.enum.SpaceReset,
		space: effect.space,
		spaceUid: effect.spaceUid,
	},
];

/** Receipt expansion precedes membership coalescing; no Runtime endpoint participates here. */
const readEventCandidatesFn = (facts: readonly EngineFact[]): Candidate[] => {
	const candidates: Candidate[] = [];
	for (const fact of expandOutcomeFactsFn(facts)) {
		switch (fact.type) {
			case "outcome:applied":
				for (const effect of fact.effects) {
					switch (effect.type) {
						case "move":
						case "remove":
						case "replace":
						case "counter":
						case "order":
							continue;
						case "space-reset":
							candidates.push(...projectSpaceResetEventsFn(effect));
							continue;
						case "item":
							for (const spawned of effect.placement.spawn) {
								candidates.push({
									type: GameEventEnumSchema.enum.ItemSpawned,
									itemId: spawned.id,
									itemUid: spawned.item.uid,
									originItemId: fact.originItemId,
									location: spawned.location,
								});
							}
							break;
						default:
							throw new NonExhaustiveError(effect satisfies never);
					}
				}
				break;
			case "space:rebuilt":
				candidates.push(...projectSpaceResetEventsFn(fact.effect));
				break;
			case "job:admitted":
				candidates.push({
					type: GameEventEnumSchema.enum.JobStarted,
					space: fact.space,
					jobId: fact.jobId,
					ownerItemId: fact.ownerItemId,
					itemUid: fact.itemUid,
					productionUid: fact.productionUid,
				});
				break;
			case "lifecycle:settled":
			case GameEventEnumSchema.enum.CounterChanged:
			case GameEventEnumSchema.enum.SpaceReset:
			case GameEventEnumSchema.enum.CurrentSpaceChanged:
			case GameEventEnumSchema.enum.JobStarted:
			case GameEventEnumSchema.enum.JobCompleted:
			case GameEventEnumSchema.enum.JobAborted:
			case GameEventEnumSchema.enum.ItemInteracted:
			case GameEventEnumSchema.enum.ItemSpawned:
			case GameEventEnumSchema.enum.ItemPlaced:
			case GameEventEnumSchema.enum.ItemMoved:
			case GameEventEnumSchema.enum.ItemSwapped:
			case GameEventEnumSchema.enum.ItemConsumed:
			case GameEventEnumSchema.enum.ItemDisappeared:
			case GameEventEnumSchema.enum.ItemRemoved:
				candidates.push(fact);
				break;
			default:
				throw new NonExhaustiveError(fact satisfies never);
		}
	}

	return candidates;
};

/**
 * Turns calculation receipts into public events once the complete Runtime draft is known.
 * Endpoint filtering, reverse removal deduplication and final navigation share
 * one publication order and one lazy final-Item lookup.
 */
export const projectCommittedEngineFactsFn = ({
	previousRuntime,
	runtime,
	facts,
}: {
	readonly previousRuntime: RuntimeSchema.Type;
	readonly runtime: RuntimeSchema.Type;
	readonly facts: readonly EngineFact[];
}): GameEventSchema.Type[] => {
	// Navigation can emit from Runtime endpoints even without an explicit receipt.
	if (facts.length === 0 && previousRuntime.currentSpace === runtime.currentSpace) return [];
	let finalItemsById: Map<IdSchema.Type, RuntimeItemSchema.Type> | undefined;
	// This call prepares final membership only when endpoint filtering needs it.
	// Previous membership alone settles ordinary Counter facts.
	const readFinalItemFn = (itemId: IdSchema.Type) => {
		if (finalItemsById === undefined) {
			finalItemsById = new Map();
			for (const item of runtime.items) finalItemsById.set(item.id, item);
		}
		return finalItemsById.get(itemId);
	};
	const candidates = readEventCandidatesFn(facts);

	const previousIds = readPreviousIdsFn(previousRuntime.items, candidates);
	const liveOrSettledJobIds = new Set(runtime.jobs.map((job) => job.id));
	for (const candidate of candidates) {
		if (
			candidate.type === GameEventEnumSchema.enum.JobCompleted ||
			candidate.type === GameEventEnumSchema.enum.JobAborted
		)
			liveOrSettledJobIds.add(candidate.jobId);
	}
	const capturedIds = new Set<string>();
	const committed: Candidate[] = [];
	for (let index = candidates.length - 1; index >= 0; index -= 1) {
		const candidate = candidates[index];
		switch (candidate.type) {
			case "lifecycle:settled":
			case GameEventEnumSchema.enum.CounterChanged:
				// A same-commit birth and death never exposed its identity to subscribers.
				if (
					!previousIds.has(candidate.itemId) &&
					readFinalItemFn(candidate.itemId) === undefined
				)
					continue;
				break;
			case GameEventEnumSchema.enum.ItemSpawned:
			case GameEventEnumSchema.enum.ItemPlaced: {
				const finalItem = readFinalItemFn(candidate.itemId);
				if (
					finalItem === undefined ||
					finalItem.item.uid !== candidate.itemUid ||
					finalItem.location.scope !== "board" ||
					finalItem.location.space !== candidate.location.space
				)
					continue;
				const position = finalItem.location.position;
				// Strict numeric equality keeps -0 and 0 on the same cell.
				if (
					position.x !== candidate.location.position.x ||
					position.y !== candidate.location.position.y
				)
					continue;
				break;
			}
			case GameEventEnumSchema.enum.JobStarted:
				if (!liveOrSettledJobIds.has(candidate.jobId)) continue;
				break;
			case GameEventEnumSchema.enum.ItemRemoved:
				if (
					!previousIds.has(candidate.snapshot.id) ||
					readFinalItemFn(candidate.snapshot.id) !== undefined ||
					capturedIds.has(candidate.snapshot.id)
				)
					continue;
				capturedIds.add(candidate.snapshot.id);
				break;
			case GameEventEnumSchema.enum.SpaceReset:
			case GameEventEnumSchema.enum.CurrentSpaceChanged:
			case GameEventEnumSchema.enum.JobCompleted:
			case GameEventEnumSchema.enum.JobAborted:
			case GameEventEnumSchema.enum.ItemInteracted:
			case GameEventEnumSchema.enum.ItemMoved:
			case GameEventEnumSchema.enum.ItemSwapped:
			case GameEventEnumSchema.enum.ItemConsumed:
			case GameEventEnumSchema.enum.ItemDisappeared:
				break;
			default:
				throw new NonExhaustiveError(candidate satisfies never);
		}
		committed.push(candidate);
	}
	committed.reverse();
	const events: GameEventSchema.Type[] = [];
	for (const candidate of committed) {
		if (candidate.type !== "lifecycle:settled") {
			if (candidate.type !== GameEventEnumSchema.enum.CurrentSpaceChanged)
				events.push(candidate);
			continue;
		}
		if (
			candidate.visible &&
			readFinalItemFn(candidate.itemId) === undefined &&
			!candidate.replacementItemIds.some((id) => readFinalItemFn(id) !== undefined)
		)
			events.push({
				type: GameEventEnumSchema.enum.ItemDisappeared,
				space: candidate.location.space,
				itemId: candidate.itemId,
				itemUid: candidate.itemUid,
				location: candidate.location,
			});
	}
	if (previousRuntime.currentSpace !== runtime.currentSpace) {
		// Only destruction of the published view needs an explanation. Draft-only visits stay hidden;
		// later explicit navigation still determines the destination of this one public event.
		const evacuation = candidates.find(
			(candidate) =>
				candidate.type === GameEventEnumSchema.enum.CurrentSpaceChanged &&
				candidate.previousSpace === previousRuntime.currentSpace &&
				candidate.destroyedSpaceUid !== undefined,
		);
		events.push({
			type: GameEventEnumSchema.enum.CurrentSpaceChanged,
			previousSpace: previousRuntime.currentSpace,
			currentSpace: runtime.currentSpace,
			...(evacuation?.type === GameEventEnumSchema.enum.CurrentSpaceChanged &&
			!Object.hasOwn(runtime.spaceUidByInstance, previousRuntime.currentSpace)
				? {
						destroyedSpaceUid: evacuation.destroyedSpaceUid,
					}
				: {}),
		});
	}
	return events;
};
