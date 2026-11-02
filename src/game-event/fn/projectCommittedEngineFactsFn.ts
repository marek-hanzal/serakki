import { isMatching, match, P } from "ts-pattern";

import { GameEventEnumSchema } from "~/game-event/schema/GameEventEnumSchema";
import type { GameEventSchema } from "~/game-event/schema/GameEventSchema";
import type { EngineFact } from "~/game-event/type/EngineFact";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";

type LifecycleFact = Extract<
	EngineFact,
	{
		type: "lifecycle:settled";
	}
>;
type Candidate = GameEventSchema.Type | LifecycleFact;

const expandOutcomeFactsFn = (facts: readonly EngineFact[]): EngineFact[] =>
	facts.flatMap((fact): EngineFact[] =>
		match(fact)
			.with(
				{
					type: "outcome:applied",
				},
				(fact) =>
					fact.effects.flatMap((effect): EngineFact[] => {
						if (
							isMatching(
								{
									type: P.union("move", "remove", "replace", "counter", "order"),
								},
								effect,
							)
						)
							return expandOutcomeFactsFn(effect.facts);
						const applied: EngineFact = {
							...fact,
							effects: [
								effect,
							],
						};
						return match(effect)
							.with(
								{
									type: "item",
									facts: P.not(undefined),
								},
								({ facts }) => [
									applied,
									...expandOutcomeFactsFn(facts),
								],
							)
							.otherwise(() => [
								applied,
							]);
					}),
			)
			.otherwise((fact) => [
				fact,
			]),
	);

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

/** Turns calculation receipts into public events once the complete Runtime draft is known. */
export const projectCommittedEngineFactsFn = ({
	previousRuntime,
	runtime,
	facts,
}: {
	readonly previousRuntime: RuntimeSchema.Type;
	readonly runtime: RuntimeSchema.Type;
	readonly facts: readonly EngineFact[];
}): GameEventSchema.Type[] => {
	const finalItemsById = new Map(
		runtime.items.map((item) => [
			item.id,
			item,
		]),
	);
	const candidates: Candidate[] = [];
	for (const fact of expandOutcomeFactsFn(facts)) {
		match(fact)
			.with(
				{
					type: "outcome:applied",
				},
				(fact) => {
					for (const effect of fact.effects) {
						if (
							isMatching(
								{
									type: P.union("move", "remove", "replace", "counter", "order"),
								},
								effect,
							)
						)
							continue;
						if (effect.type === "space-reset") {
							candidates.push(...projectSpaceResetEventsFn(effect));
							continue;
						}
						for (const spawned of effect.placement.spawn) {
							candidates.push({
								type: GameEventEnumSchema.enum.ItemSpawned,
								itemId: spawned.id,
								itemUid: spawned.item.uid,
								originItemId: fact.originItemId,
								...(fact.originSpace === undefined
									? {}
									: {
											originSpace: fact.originSpace.space,
											originGeneration: fact.originSpace.generation,
										}),
								location: spawned.location,
							});
						}
					}
				},
			)
			.with(
				{
					type: "space:rebuilt",
				},
				(fact) => {
					candidates.push(...projectSpaceResetEventsFn(fact.effect));
				},
			)
			.with(
				{
					type: "autofill:admitted",
				},
				(fact) => {
					const quantity = fact.deliveries.filter(({ id, revision }) => {
						const item = finalItemsById.get(id);
						return isMatching(
							{
								revision,
								location: {
									scope: "delivery",
									phase: "outbound",
									target: {
										kind: "line-input",
										ownerItemId: fact.ownerItemId,
										executionUid: fact.executionUid,
									},
								},
							},
							item,
						);
					}).length;
					if (quantity > 0)
						candidates.push({
							type: GameEventEnumSchema.enum.LineInputAutofillStarted,
							space: fact.space,
							ownerItemId: fact.ownerItemId,
							itemUid: fact.itemUid,
							executionUid: fact.executionUid,
							scheduledQuantity: quantity,
						});
				},
			)
			.with(
				{
					type: "job:admitted",
				},
				(fact) => {
					candidates.push({
						type: GameEventEnumSchema.enum.JobStarted,
						space: fact.space,
						jobId: fact.jobId,
						ownerItemId: fact.ownerItemId,
						itemUid: fact.itemUid,
						executionUid: fact.executionUid,
					});
				},
			)
			.otherwise((fact) => {
				candidates.push(fact);
			});
	}

	const previousIds = new Set(previousRuntime.items.map((item) => item.id));
	const liveOrSettledJobIds = new Set(runtime.jobs.map((job) => job.id));
	for (const candidate of candidates) {
		if (
			isMatching(
				{
					type: P.union(
						GameEventEnumSchema.enum.JobCompleted,
						GameEventEnumSchema.enum.JobAborted,
					),
				},
				candidate,
			)
		)
			liveOrSettledJobIds.add(candidate.jobId);
	}
	const capturedIds = new Set<string>();
	const committed: Candidate[] = [];
	for (let index = candidates.length - 1; index >= 0; index -= 1) {
		const candidate = candidates[index];
		// A same-commit birth and death never exposed its identity to subscribers.
		if (
			isMatching(
				{
					type: P.union(
						"lifecycle:settled",
						GameEventEnumSchema.enum.ItemExpired,
						GameEventEnumSchema.enum.CounterChanged,
					),
				},
				candidate,
			) &&
			!previousIds.has(candidate.itemId) &&
			!finalItemsById.has(candidate.itemId)
		)
			continue;
		if (
			isMatching(
				{
					type: P.union(
						GameEventEnumSchema.enum.ItemSpawned,
						GameEventEnumSchema.enum.ItemPlaced,
					),
				},
				candidate,
			)
		) {
			const position = match(finalItemsById.get(candidate.itemId))
				.with(
					{
						item: {
							uid: candidate.itemUid,
						},
						location: {
							scope: "board",
							space: candidate.location.space,
							position: P.select(),
						},
					},
					(position) => position,
				)
				.otherwise(() => undefined);
			// Strict numeric equality keeps -0 and 0 on the same cell.
			if (
				position === undefined ||
				position.x !== candidate.location.position.x ||
				position.y !== candidate.location.position.y
			)
				continue;
		}
		if (
			candidate.type === GameEventEnumSchema.enum.JobStarted &&
			!liveOrSettledJobIds.has(candidate.jobId)
		)
			continue;
		if (candidate.type === GameEventEnumSchema.enum.ItemRemoved) {
			if (
				!previousIds.has(candidate.snapshot.id) ||
				finalItemsById.has(candidate.snapshot.id) ||
				capturedIds.has(candidate.snapshot.id)
			)
				continue;
			capturedIds.add(candidate.snapshot.id);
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
		const lifecycleEventType = match(candidate.cause)
			.with("expired", () => GameEventEnumSchema.enum.ItemExpired)
			.with("removed", () => undefined)
			.exhaustive();
		if (lifecycleEventType !== undefined)
			events.push({
				type: lifecycleEventType,
				itemId: candidate.itemId,
				itemUid: candidate.itemUid,
				location: candidate.location,
			});
		if (
			candidate.visible &&
			!finalItemsById.has(candidate.itemId) &&
			!candidate.replacementItemIds.some((id) => finalItemsById.has(id))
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
