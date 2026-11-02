import type { OutcomeBlock } from "~/outcome/type/OutcomeBlock";
import { reviseRuntimeItemFx } from "~/game-runtime/fx/reviseRuntimeItemFx";
import { applyOrderOutcomeFx } from "./applyOrderOutcomeFx";
import { applySelfDropOutcomeFx } from "./applySelfDropOutcomeFx";
import { setRuntimeGameTimeFn } from "~/game-time/fn/setRuntimeGameTimeFn";
import { replaceOutcomeSelfFx } from "./replaceOutcomeSelfFx";
import { applyCounterChangeFx } from "~/counter/fx/applyCounterChangeFx";
import { resolveSpaceInstanceFx } from "~/space/fx/resolveSpaceInstanceFx";
import { resetSpaceRuntimeFx } from "~/space/fx/resetSpaceRuntimeFx";
import { transitionAtmosphereRuntimeFx } from "~/atmosphere/fx/transitionAtmosphereRuntimeFx";
import { Effect } from "effect";
import { isMatching, match } from "ts-pattern";
import type { ResolvedOutcome } from "~/outcome/type/ResolvedOutcome";
import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { applyItemOutcomeFx } from "./applyItemOutcomeFx";
import { applyMoveOutcomeFx } from "./applyMoveOutcomeFx";
import type { EngineFact } from "~/game-event/type/EngineFact";
import { forceRemoveRuntimeItemFx } from "~/game-runtime/fx/forceRemoveRuntimeItemFx";
import { readItemPhysicalAncestryFx } from "~/item-location/fx/readItemPhysicalAncestryFx";
import { readRuntimeItemByIdFx } from "~/game-runtime/fx/readRuntimeItemByIdFx";

export namespace applyOutcomeFx {
	export interface Props {
		readonly outcome: ResolvedOutcome;
		readonly origin: BoardLocationSchema.Type;
		readonly runtime: RuntimeSchema.Type;
		/** Live pre-settlement ancestry, independent of the pinned condition snapshot. */
		readonly ownershipRuntime?: RuntimeSchema.Type;
		readonly visitedInteractions?: ReadonlySet<string>;
	}

	export type Result =
		| {
				readonly type: "success" | "noop";
				readonly runtime: RuntimeSchema.Type;
				readonly effects: readonly EngineFact.AppliedOutcome[];
				readonly moveSelectionChanges?: readonly string[];
		  }
		| {
				readonly type: "block";
				readonly error: OutcomeBlock;
		  };
}

/** Applies one prepared operation; a block exposes no partially applied candidate. */
export const applyOutcomeFx = Effect.fnUntraced(function* ({
	outcome,
	origin,
	runtime,
	ownershipRuntime = runtime,
	visitedInteractions,
}: applyOutcomeFx.Props) {
	return yield* Effect.gen(function* () {
		let draft = runtime;
		const effects: EngineFact.AppliedOutcome[] = [];
		const moveSelectionChanges: string[] = [];
		if (!Object.hasOwn(runtime.spaceUidByInstance, origin.space))
			return {
				type: "noop",
				runtime,
				effects,
			} satisfies applyOutcomeFx.Result;
		yield* match(outcome)
			.with(
				{
					type: "order",
				},
				(outcome) =>
					Effect.gen(function* () {
						const accepted = yield* applyOrderOutcomeFx({
							outcome,
							runtime: draft,
						});
						draft = accepted.runtime;
						if (accepted.events.length > 0)
							effects.push({
								type: "order",
								facts: accepted.events,
							});
					}),
			)
			.with(
				{
					type: "atmosphere",
				},
				(outcome) =>
					Effect.gen(function* () {
						if (!Object.hasOwn(draft.spaceUidByInstance, outcome.space)) return;
						draft = yield* transitionAtmosphereRuntimeFx({
							runtime: draft,
							command: {
								space: outcome.space,
								atmosphereUid: outcome.atmosphereUid,
								duration: 1,
								sweep: {
									angle: null,
									irregularity: 0,
									softness: 1,
								},
							},
							retarget: true,
						});
					}),
			)
			.with(
				{
					type: "time",
				},
				({ time }) =>
					Effect.sync(() => {
						draft = setRuntimeGameTimeFn({
							runtime: draft,
							time,
						});
					}),
			)
			.with(
				{
					type: "self-drop",
				},
				(outcome) =>
					Effect.gen(function* () {
						const applied = yield* applySelfDropOutcomeFx({
							outcome,
							origin,
							runtime: draft,
						});
						draft = applied.runtime;
						if (applied.facts.length > 0)
							effects.push({
								type: "move",
								facts: applied.facts,
							});
					}),
			)
			.with(
				{
					type: "replace",
				},
				(outcome) =>
					Effect.gen(function* () {
						const applied = yield* replaceOutcomeSelfFx({
							...outcome,
							runtime: draft,
							ownershipRuntime,
						});
						draft = applied.runtime;
						if (applied.facts.length > 0)
							effects.push({
								type: "replace",
								facts: applied.facts,
							});
					}),
			)
			.with(
				{
					type: "counter",
				},
				(outcome) =>
					Effect.gen(function* () {
						const applied = yield* applyCounterChangeFx({
							outcome,
							runtime: draft,
						});
						draft = applied.runtime;
						if (applied.facts.length > 0)
							effects.push({
								type: "counter",
								facts: applied.facts,
							});
					}),
			)
			.with(
				{
					type: "remove",
				},
				(operation) =>
					Effect.gen(function* () {
						const owner = draft.items.find((item) => item.id === operation.ownerItemId);
						if (owner === undefined) return;
						// Live ancestors own current positions; a detached Job retains only its captured edge.
						const { origin: removalOrigin } = yield* readItemPhysicalAncestryFx({
							item: owner,
							runtime: draft,
							lookup: {
								readItemFx: (itemId) =>
									readRuntimeItemByIdFx({
										itemId,
										runtime: draft,
									}),
								readJobFx: (jobId) =>
									Effect.succeed(
										draft.jobs.find((job) => job.id === jobId) ??
											ownershipRuntime.jobs.find((job) => job.id === jobId),
									),
							},
						});
						const removed = yield* forceRemoveRuntimeItemFx({
							item: owner,
							origin: removalOrigin,
							ownershipRuntime,
							runtime: draft,
						});
						draft = removed.runtime;
						effects.push({
							type: "remove",
							facts: [
								...removed.facts,
								{
									type: "lifecycle:settled",
									cause: "removed",
									itemId: owner.id,
									itemUid: owner.item.uid,
									location: removalOrigin,
									visible: owner.location.scope === "board",
									replacementItemIds: [],
								},
							],
						});
					}),
			)
			.with(
				{
					type: "playlist",
				},
				(outcome) =>
					Effect.sync(() => {
						if (draft.currentPlaylistUid === outcome.playlistUid) return;
						const { currentPlaylistUid: _, ...rest } = draft;
						draft =
							outcome.playlistUid === undefined
								? rest
								: {
										...rest,
										currentPlaylistUid: outcome.playlistUid,
									};
					}),
			)
			.with(
				{
					type: "move-reroll",
				},
				({ ownerItemId }) =>
					Effect.gen(function* () {
						const owner = draft.items.find(({ id }) => id === ownerItemId);
						if (owner?.selectedMoveDestination === undefined) return;
						const { selectedMoveDestination: _, ...unselected } = owner;
						const revised = yield* reviseRuntimeItemFx({
							item: unselected,
						});
						draft = {
							...draft,
							items: draft.items.map((item) =>
								item.id === ownerItemId ? revised : item,
							),
						};
						moveSelectionChanges.push(ownerItemId);
					}),
			)
			.with(
				{
					type: "move",
				},
				(move) =>
					Effect.gen(function* () {
						const applied = yield* applyMoveOutcomeFx({
							outcome: move,
							runtime: draft,
							visitedInteractions,
						});
						draft = applied.runtime;
						moveSelectionChanges.push(...(applied.moveSelectionChanges ?? []));
						if (applied.facts.length > 0)
							effects.push({
								type: "move",
								facts: applied.facts,
							});
					}),
			)
			.with(
				{
					type: "item",
				},
				(drop) =>
					Effect.gen(function* () {
						const destination = drop.destination;
						if (
							isMatching(
								{
									type: "inventory",
									owner: "self",
								},
								destination,
							)
						) {
							const ownerItemId = destination.ownerItemId;
							if (!draft.items.some(({ id }) => id === ownerItemId)) return;
						}
						const [placement, next, facts, selectionChanges] =
							yield* applyItemOutcomeFx({
								drop,
								origin: origin,
								runtime: draft,
								visitedInteractions,
							});
						draft = next;
						moveSelectionChanges.push(...selectionChanges);
						effects.push({
							type: "item",
							placement,
							facts,
						});
					}),
			)
			.with(
				{
					type: "space",
				},
				(outcome) =>
					Effect.gen(function* () {
						if (outcome.spaceUid !== undefined) {
							const resolved = yield* resolveSpaceInstanceFx({
								spaceUid: outcome.spaceUid,
								runtime: draft,
							});
							if (resolved === undefined) return;
							draft = resolved.runtime;
							if (resolved.initialization !== undefined)
								effects.push(resolved.initialization);
						}
						if (!Object.hasOwn(draft.spaceUidByInstance, outcome.space)) return;
						// Navigation stays in the draft; publication reads only the final space.
						if (draft.currentSpace !== outcome.space)
							draft = {
								...draft,
								currentSpace: outcome.space,
							};
					}),
			)
			.with(
				{
					type: "inventory",
				},
				(outcome) =>
					Effect.gen(function* () {
						const resolved = yield* resolveSpaceInstanceFx({
							ownerItemId: outcome.ownerItemId,
							spaceUid: outcome.spaceUid,
							runtime: draft,
						});
						if (resolved === undefined) return;
						draft =
							resolved.runtime.currentSpace === resolved.space
								? resolved.runtime
								: {
										...resolved.runtime,
										currentSpace: resolved.space,
									};
						if (resolved.initialization !== undefined)
							effects.push(resolved.initialization);
					}),
			)
			.with(
				{
					type: "space-reset",
				},
				(outcome) =>
					Effect.gen(function* () {
						const applied = yield* resetSpaceRuntimeFx({
							runtime: draft,
							ownershipRuntime,
							space: outcome.space,
							spaceUid: outcome.spaceUid,
						});
						draft = applied.runtime;
						effects.push({
							type: "space-reset",
							space: outcome.space,
							spaceUid: outcome.spaceUid,
							removed: applied.removed,
							evacuation: applied.evacuation,
						});
					}),
			)
			.exhaustive();
		return {
			type: draft === runtime && effects.length === 0 ? "noop" : "success",
			moveSelectionChanges,
			runtime: draft,
			effects,
		} satisfies applyOutcomeFx.Result;
	}).pipe(
		Effect.catchTags({
			MoveBlockedError: (error) =>
				Effect.succeed({
					type: "block",
					error,
				} satisfies applyOutcomeFx.Result),
			OrderUnavailableError: (error) =>
				Effect.succeed({
					type: "block",
					error,
				} satisfies applyOutcomeFx.Result),
			InteractionUnavailableError: (error) =>
				Effect.succeed({
					type: "block",
					error,
				} satisfies applyOutcomeFx.Result),
			InputRunPlanInvalidError: (error) =>
				Effect.succeed({
					type: "block",
					error,
				} satisfies applyOutcomeFx.Result),
			ItemStatefulError: (error) =>
				Effect.succeed({
					type: "block",
					error,
				} satisfies applyOutcomeFx.Result),
			JobOwnerBusyError: (error) =>
				Effect.succeed({
					type: "block",
					error,
				} satisfies applyOutcomeFx.Result),
			DropDestinationUnavailableError: (error) =>
				Effect.succeed({
					type: "block",
					error,
				} satisfies applyOutcomeFx.Result),
			PlacementUnavailableError: (error) =>
				Effect.succeed({
					type: "block",
					error,
				} satisfies applyOutcomeFx.Result),
			SpaceNotFoundError: (error) =>
				Effect.succeed({
					type: "block",
					error,
				} satisfies applyOutcomeFx.Result),
			ItemOutcomeInteractionUnavailableError: (error) =>
				Effect.succeed({
					type: "block",
					error,
				} satisfies applyOutcomeFx.Result),
		}),
	);
});
