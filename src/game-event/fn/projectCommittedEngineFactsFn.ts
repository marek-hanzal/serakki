import { isMatching, match, P } from "ts-pattern";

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
		// biome-ignore lint/plugin/no-switch: Profiled receipt hot path: matchers dominated small-Board membership preparation.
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
						if (
							isMatching(
								{
									type: "space-reset",
								},
								effect,
							)
						) {
							candidates.push(...projectSpaceResetEventsFn(effect));
							continue;
						}
						for (const spawned of effect.placement.spawn) {
							candidates.push({
								type: GameEventEnumSchema.enum.ItemSpawned,
								itemId: spawned.id,
								itemUid: spawned.item.uid,
								originItemId: fact.originItemId,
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
					type: "job:admitted",
				},
				(fact) => {
					candidates.push({
						type: GameEventEnumSchema.enum.JobStarted,
						space: fact.space,
						jobId: fact.jobId,
						ownerItemId: fact.ownerItemId,
						itemUid: fact.itemUid,
						productionUid: fact.productionUid,
					});
				},
			)
			.otherwise((fact) => {
				candidates.push(fact);
			});
	}

	const previousIds = readPreviousIdsFn(previousRuntime.items, candidates);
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
					type: P.union("lifecycle:settled", GameEventEnumSchema.enum.CounterChanged),
				},
				candidate,
			) &&
			!previousIds.has(candidate.itemId) &&
			readFinalItemFn(candidate.itemId) === undefined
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
			const position = match(readFinalItemFn(candidate.itemId))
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
				readFinalItemFn(candidate.snapshot.id) !== undefined ||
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
		const evacuation = candidates.find((candidate) =>
			isMatching(
				{
					type: GameEventEnumSchema.enum.CurrentSpaceChanged,
					previousSpace: previousRuntime.currentSpace,
					destroyedSpaceUid: P.not(undefined),
				},
				candidate,
			),
		);
		events.push({
			type: GameEventEnumSchema.enum.CurrentSpaceChanged,
			previousSpace: previousRuntime.currentSpace,
			currentSpace: runtime.currentSpace,
			...(evacuation !== undefined &&
			!Object.hasOwn(runtime.spaceUidByInstance, previousRuntime.currentSpace)
				? {
						destroyedSpaceUid: evacuation.destroyedSpaceUid,
					}
				: {}),
		});
	}
	return events;
};
