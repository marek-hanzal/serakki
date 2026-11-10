import { NonExhaustiveError } from "ts-pattern";
import { GameEventEnumSchema } from "~/game-event/schema/GameEventEnumSchema";
import type { EngineFact } from "~/game-event/type/EngineFact";

/** Ordered receipt expansion writes candidates once before endpoint membership coalescing. */
export const expandEngineFactsFn = (facts: readonly EngineFact[]): EngineFact.EventCandidate[] => {
	const candidates: EngineFact.EventCandidate[] = [];
	const appendSpaceResetFn = (effect: EngineFact.AppliedOutcome.SpaceReset) => {
		if (effect.evacuation !== undefined) candidates.push(effect.evacuation);
		for (const snapshot of effect.removed)
			candidates.push({
				type: GameEventEnumSchema.enum.ItemRemoved,
				snapshot,
			});
		candidates.push({
			type: GameEventEnumSchema.enum.SpaceReset,
			space: effect.space,
			spaceUid: effect.spaceUid,
		});
	};
	const appendFactsFn = (facts: readonly EngineFact[]) => {
		for (const fact of facts) {
			switch (fact.type) {
				case "outcome:applied":
					for (const effect of fact.effects) {
						switch (effect.type) {
							case "move":
							case "remove":
							case "replace":
							case "counter":
							case "order":
								appendFactsFn(effect.facts);
								continue;
							case "space-reset":
								appendSpaceResetFn(effect);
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
								if (effect.facts !== undefined) appendFactsFn(effect.facts);
								break;
							default:
								throw new NonExhaustiveError(effect satisfies never);
						}
					}
					break;
				case "space:rebuilt":
					appendSpaceResetFn(fact.effect);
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
	};
	appendFactsFn(facts);

	return candidates;
};
