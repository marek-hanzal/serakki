import { ItemStackFx } from "~/item-stack/context/ItemStackFx";
import { discardRuntimeStackFx } from "~/game-runtime/fx/discardRuntimeStackFx";
import { MergeTransportUnavailableError } from "~/item-merge/error/MergeTransportUnavailableError";
import { resolveSpaceDropOriginFx } from "~/item-placement/fx/resolveSpaceDropOriginFx";
import { resolveSpaceInstanceFx } from "~/space/fx/resolveSpaceInstanceFx";
import { PreviousSpaceUnavailableError } from "~/item-merge/error/PreviousSpaceUnavailableError";
import { relocateBoardItemFx } from "~/item-placement/fx/relocateBoardItemFx";
import { Effect } from "effect";
import { match, P } from "ts-pattern";

import type { EngineFact } from "~/game-event/type/EngineFact";
import { ItemStatefulError } from "~/game-runtime/error/ItemStatefulError";
import { resolveItemFx } from "~/item-resolution/fx/resolveItemFx";
import type { ItemSchema } from "~/item-definition/schema/ItemSchema";
import type { MergeSchema } from "~/item-merge/schema/MergeSchema";
import { SourceActionSchema } from "~/item-merge/schema/SourceActionSchema";
import { TargetEffectSchema } from "~/item-merge/schema/TargetEffectSchema";
import { assertOwnerIdleFx } from "~/production-job/fx/assertOwnerIdleFx";
import { spendActionUnitValueFx } from "~/production-action/fx/spendActionUnitValueFx";
import { attemptUnitsLineFx } from "~/production-action/fx/attemptUnitsLineFx";
import { resolveOutcomeTableFx } from "~/outcome/fx/resolveOutcomeTableFx";
import { readBoardRuntimeItemByIdFx } from "~/game-runtime/fx/readBoardRuntimeItemByIdFx";
import { reviseRuntimeItemFx } from "~/game-runtime/fx/reviseRuntimeItemFx";
import { applyOutcomeTableFx } from "~/outcome/fx/applyOutcomeTableFx";
import { createRuntimeItemFx } from "~/game-runtime/fx/createRuntimeItemFx";
import { discardRuntimeItemOwnedStateFx } from "~/game-runtime/fx/discardRuntimeItemOwnedStateFx";
import { removeRuntimeItemFx } from "~/game-runtime/fx/removeRuntimeItemFx";
import { removeRuntimeItemIdentityFx } from "~/game-runtime/fx/removeRuntimeItemIdentityFx";
import type { BoardRuntimeItemSchema } from "~/game-runtime/schema/BoardRuntimeItemSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { isSameGridLocationFn } from "~/item-location/fn/isSameGridLocationFn";

/** Replacement cannot discard identity-owned state. */
const hasMergeReplacementBlockingStateFn = ({
	item,
	runtime,
}: {
	readonly item: BoardRuntimeItemSchema.Type;
	readonly runtime: RuntimeSchema.Type;
}) => {
	if (
		item.schedule !== undefined ||
		item.remainingUnits !== undefined ||
		Object.hasOwn(runtime.defaultProductionByOwnerItemId, item.id)
	)
		return true;
	return (
		runtime.items.some(({ location }) =>
			match(location)
				.with(
					{
						scope: "input",
						ownerItemId: item.id,
					},
					{
						scope: "delivery",
						phase: "outbound",
						target: {
							ownerItemId: item.id,
						},
					},
					() => true,
				)
				.otherwise(() => false),
		) ||
		runtime.jobs.some((job) => job.ownerItemId === item.id) ||
		runtime.jobQueue.some((request) => request.ownerItemId === item.id)
	);
};

const applyMergeSourceActionFx = Effect.fn("applyMergeSourceActionFx")(function* ({
	action,
	runtime,
	source,
}: {
	readonly action: Exclude<SourceActionSchema.Type, "space">;
	readonly runtime: RuntimeSchema.Type;
	readonly source: BoardRuntimeItemSchema.Type;
}) {
	yield* assertOwnerIdleFx({
		ownerItemId: source.id,
		runtime,
	});
	if (action === SourceActionSchema.enum.Spend) {
		const spent = yield* spendActionUnitValueFx({
			cost: 1,
			itemId: source.id,
			runtime,
		});
		return {
			facts: spent.facts,
			runtime: spent.runtime,
			depletedItemIds: spent.depleted
				? [
						source.id,
					]
				: [],
		};
	}

	if (action === SourceActionSchema.enum.Use)
		return {
			facts: [],
			runtime,
		};
	const withoutOwnedState =
		action === SourceActionSchema.enum.Consume
			? yield* discardRuntimeItemOwnedStateFx({
					ownerItemId: source.id,
					runtime,
				})
			: {
					runtime,
					events: [],
				};
	const removed = yield* removeRuntimeItemIdentityFx({
		item: source,
		runtime: withoutOwnedState.runtime,
	});
	const draft = removed.runtime;
	const events = [
		...withoutOwnedState.events,
		...removed.events,
	];

	return {
		facts: events,

		runtime: draft,
	} satisfies {
		readonly facts: readonly EngineFact[];
		readonly runtime: RuntimeSchema.Type;
	};
});

const resolveMergeReplacementUnitsFx = Effect.fn("resolveMergeReplacementUnitsFx")(function* ({
	resultItem,
	runtime,
	target,
}: {
	readonly resultItem: ItemSchema.Type;
	readonly runtime: RuntimeSchema.Type;
	readonly target: BoardRuntimeItemSchema.Type;
}) {
	const hasOtherState = hasMergeReplacementBlockingStateFn({
		item: {
			...target,
			remainingUnits: undefined,
			schedule: undefined,
		},
		runtime,
	});
	if (hasOtherState) {
		return yield* Effect.fail(
			new ItemStatefulError({
				itemId: target.id,
			}),
		);
	}
	if (target.remainingUnits === undefined) return {};

	const targetCapacity = target.item.units?.amount;
	const resultCapacity = resultItem.units?.amount;
	// A unitless replacement ends the old supply; only finite results inherit spent units.
	if (resultCapacity === undefined) return {};
	if (targetCapacity === undefined) {
		return yield* Effect.fail(
			new ItemStatefulError({
				itemId: target.id,
			}),
		);
	}
	const remainingUnits = resultCapacity - (targetCapacity - target.remainingUnits);
	if (remainingUnits <= 0) {
		return yield* Effect.fail(
			new ItemStatefulError({
				itemId: target.id,
			}),
		);
	}

	return remainingUnits === resultCapacity
		? {}
		: {
				remainingUnits,
			};
});

const applyMergeTargetEffectFx = Effect.fn("applyMergeTargetEffectFx")(function* ({
	actionId,
	rule,
	runtime,
	target,
}: {
	readonly actionId: string;
	readonly rule: MergeSchema.Type;
	readonly runtime: RuntimeSchema.Type;
	readonly target: BoardRuntimeItemSchema.Type;
}) {
	const depletedItemIds: string[] = [];
	const result = yield* match(rule)
		.with(
			{
				effect: "stack",
			},
			{
				effect: "restore",
			},
			(operation) =>
				Effect.gen(function* () {
					return yield* (yield* ItemStackFx).applyFx({
						...(operation.effect === "stack"
							? {
									type: "stack" as const,
									itemUid: operation.result,
								}
							: {
									type: "restore" as const,
								}),
						ownerItemId: target.id,
						runtime,
						mergeActionId: actionId,
					});
				}),
		)
		.with(
			{
				effect: TargetEffectSchema.enum.Spend,
			},
			() =>
				Effect.gen(function* () {
					const spent = yield* spendActionUnitValueFx({
						cost: 1,
						itemId: target.id,
						runtime,
					});
					if (spent.depleted) depletedItemIds.push(target.id);
					return {
						facts: spent.facts,
						runtime: spent.runtime,
					};
				}),
		)
		.with(
			{
				effect: TargetEffectSchema.enum.Keep,
			},
			() =>
				Effect.succeed({
					facts: [],
					runtime,
				}),
		)
		.with(
			{
				effect: TargetEffectSchema.enum.Remove,
			},
			() =>
				Effect.gen(function* () {
					yield* assertOwnerIdleFx({
						ownerItemId: target.id,
						runtime,
					});
					const removed = yield* removeRuntimeItemFx({
						item: target,
						runtime,
					});
					return {
						facts: [
							...removed.events,
						],
						runtime: removed.runtime,
					};
				}),
		)
		.with(
			{
				effect: TargetEffectSchema.enum.Replace,
			},
			({ result }) =>
				Effect.gen(function* () {
					yield* assertOwnerIdleFx({
						ownerItemId: target.id,
						runtime,
					});
					const resultItem = yield* resolveItemFx({
						itemUid: result,
					});
					const replacementUnits = yield* resolveMergeReplacementUnitsFx({
						resultItem,
						runtime,
						target,
					});
					const replacement = yield* createRuntimeItemFx({
						id: target.id,
						item: resultItem,
						location: target.location,
						...replacementUnits,
					});
					const discardedStack = yield* discardRuntimeStackFx({
						ownerItemId: target.id,
						runtime,
					});
					const replacementWithSequence = {
						...replacement,
						mergeSequence: target.mergeSequence,
						inventories: target.inventories,
						movementHoldId: target.movementHoldId,
					};
					return {
						facts: [
							...discardedStack.events,
						],
						runtime: {
							...discardedStack.runtime,
							items: discardedStack.runtime.items.map((item) =>
								item.id === target.id ? replacementWithSequence : item,
							),
						},
					};
				}),
		)
		.exhaustive();
	return {
		...result,
		depletedItemIds,
	};
});

interface ApplyMergeRuntimeProps {
	readonly rule: MergeSchema.Type;
	readonly ruleIndex: number;
	readonly runtime: RuntimeSchema.Type;
	readonly source: BoardRuntimeItemSchema.Type;
	readonly target: BoardRuntimeItemSchema.Type;
	readonly visitedMerges?: ReadonlySet<string>;
}

interface ApplyMergeRuntimeResult {
	readonly facts: readonly EngineFact[];
	readonly runtime: RuntimeSchema.Type;
}

/** Applies one resolved directional merge to an immutable candidate runtime. */
export const applyMergeRuntimeFx = Effect.fn("applyMergeRuntimeFx")(function* ({
	rule,
	ruleIndex,
	runtime,
	source,
	target,
	visitedMerges,
}: ApplyMergeRuntimeProps) {
	const owner = rule.action === "space" ? target : source;
	const sourceAction = yield* rule.action === "space"
		? Effect.gen(function* () {
				const destination =
					rule.space === "previous"
						? undefined
						: yield* resolveSpaceInstanceFx({
								spaceUid: rule.space.spaceUid,
								...(rule.space.type === "inventory"
									? {
											ownerItemId: owner.id,
										}
									: {}),
								runtime,
							}).pipe(
								Effect.catchTag("SpaceNotFoundError", (cause) =>
									Effect.fail(
										new MergeTransportUnavailableError({
											cause,
										}),
									),
								),
							);
				const space =
					rule.space === "previous" ? runtime.previousSpace : destination?.space;
				if (space === undefined) return yield* new PreviousSpaceUnavailableError();
				const destinationRuntime = destination?.runtime ?? runtime;
				const origin = yield* resolveSpaceDropOriginFx({
					fromSpace: source.location.space,
					runtime: destinationRuntime,
					space,
				});
				const moved = yield* relocateBoardItemFx({
					itemId: source.id,
					originItemId: owner.id,
					runtime: destinationRuntime,
					origin,
				}).pipe(
					// Only receiver relocation is candidate admission. Failure while
					// settling target effects or authored output must still block.
					Effect.catchTag("PlacementUnavailableError", (cause) =>
						Effect.fail(
							new MergeTransportUnavailableError({
								cause,
							}),
						),
					),
				);
				return {
					facts: [
						...(destination?.initialization === undefined
							? []
							: [
									{
										type: "space:rebuilt",
										effect: destination.initialization,
									} satisfies EngineFact,
								]),
						...moved.events,
					],
					runtime: moved.runtime,
				};
			})
		: applyMergeSourceActionFx({
				action: rule.action,
				runtime,
				source,
			});
	// Source destruction can also destroy its target through room ownership or a
	// terminal Space reset. That resulting destruction wins over remaining merge work.
	if (
		runtime.items.some((item) => item.id === target.id) &&
		!sourceAction.runtime.items.some((item) => item.id === target.id)
	)
		return sourceAction;
	const currentTarget = yield* readBoardRuntimeItemByIdFx({
		itemId: target.id,
		runtime: sourceAction.runtime,
	});
	const targetEffect = yield* applyMergeTargetEffectFx({
		actionId: `merge:${ruleIndex}:target:${owner.mergeSequence ?? 0}`,
		rule,
		runtime: sourceAction.runtime,
		target: currentTarget,
	});
	// Nested outcomes can merge this same survivor again. Advance before they run so
	// every nested seed reads the next cursor; a failed transaction still publishes nothing.
	let draft = {
		...targetEffect.runtime,
		items: yield* Effect.forEach(targetEffect.runtime.items, (item) =>
			item.id === owner.id
				? reviseRuntimeItemFx({
						item: {
							...item,
							mergeSequence: (item.mergeSequence ?? 0) + 1,
						},
					})
				: Effect.succeed(item),
		),
	};
	const facts: EngineFact[] = [
		...sourceAction.facts,
		...targetEffect.facts,
	];
	let mergeReplacementItemIds: string[] = [];
	if (rule.outcome !== undefined) {
		const outcome = yield* resolveOutcomeTableFx({
			ownerItemId: owner.id,
			// The interaction happens at the receiver, even when its identity was removed.
			origin: target.location,
			contextRuntime: runtime,
			outcome: rule.outcome,
			mergeActionId: `merge:${ruleIndex}:${owner.mergeSequence ?? 0}`,
		});
		const placement = yield* applyOutcomeTableFx({
			ownershipRuntime: runtime,
			outcome,
			runtime: draft,
			visitedMerges,
		});
		if (placement.type === "block") return yield* placement.error;
		if (placement.effects.length > 0)
			facts.push({
				type: "outcome:applied",
				originItemId: owner.id,
				effects: placement.effects,
			});
		if (rule.effect === TargetEffectSchema.enum.Remove)
			mergeReplacementItemIds = placement.effects.flatMap((effect) =>
				effect.type === "item" ? effect.placement.spawn.map((spawned) => spawned.id) : [],
			);
		draft = placement.runtime;
	}
	if (rule.effect === TargetEffectSchema.enum.Remove) {
		facts.push({
			type: "lifecycle:settled",
			cause: "removed",
			itemId: target.id,
			itemUid: target.item.uid,
			location: target.location,
			visible: true,
			replacementItemIds: mergeReplacementItemIds,
		});
	}
	// Relocate only a surviving source still at its captured origin. A nested Move
	// may already have carried this same identity elsewhere, including another Space.
	const currentSource = draft.items.find((item) => item.id === source.id);
	if (
		rule.action === SourceActionSchema.enum.Use &&
		currentSource?.location.scope === "board" &&
		isSameGridLocationFn({
			left: currentSource.location,
			right: source.location,
		})
	) {
		const dropped = yield* relocateBoardItemFx({
			itemId: source.id,
			origin: target.location,
			originItemId: target.id,
			runtime: draft,
		});
		draft = dropped.runtime;
		facts.push(...dropped.events);
	}
	// Unit values belong to the interaction; authored zero reactions follow its own output.
	const depletedItemIds = [
		...match(sourceAction)
			.with(
				{
					depletedItemIds: P.select(P.array(P.string)),
				},
				(ids) => ids,
			)
			.otherwise(() => []),
		...targetEffect.depletedItemIds,
	];
	for (const itemId of depletedItemIds) {
		const reaction = yield* attemptUnitsLineFx({
			itemId,
			runtime: draft,
			randomSeed: `serakki:merge-units:v1:${owner.id}:${ruleIndex}:${owner.mergeSequence ?? 0}:${itemId}`,
		});
		draft = reaction.runtime;
		facts.push(...reaction.facts);
	}
	return {
		facts,
		runtime: draft,
	} satisfies ApplyMergeRuntimeResult;
});
