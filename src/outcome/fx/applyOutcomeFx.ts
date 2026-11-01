import { applyOrderOutcomeFx } from "./applyOrderOutcomeFx";
import type { OrderUnavailableError } from "~/outcome/error/OrderUnavailableError";
import type { MergeUnavailableError } from "~/item-merge/error/MergeUnavailableError";
import type { InputRunPlanInvalidError } from "~/production-input/error/InputRunPlanInvalidError";
import { applySelfDropOutcomeFx } from "./applySelfDropOutcomeFx";
import { setRuntimeGameTimeFn } from "~/game-time/fn/setRuntimeGameTimeFn";
import { replaceOutcomeSelfFx } from "./replaceOutcomeSelfFx";
import type { ItemStatefulError } from "~/game-runtime/error/ItemStatefulError";
import type { JobOwnerBusyError } from "~/production-job/error/JobOwnerBusyError";
import type { DropDestinationUnavailableError } from "~/outcome/error/DropDestinationUnavailableError";
import { ItemStackFx } from "~/item-stack/context/ItemStackFx";
import { applyCounterChangeFx } from "~/counter/fx/applyCounterChangeFx";
import { resolveSpaceInstanceFx } from "~/space/fx/resolveSpaceInstanceFx";
import { resetSpaceRuntimeFx } from "~/space/fx/resetSpaceRuntimeFx";
import { transitionAtmosphereRuntimeFx } from "~/atmosphere/fx/transitionAtmosphereRuntimeFx";
import { Effect } from "effect";
import { isMatching, match } from "ts-pattern";
import type { ResolvedOutcome } from "~/outcome/type/ResolvedOutcome";
import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
import type { PlacementUnavailableError } from "~/item-placement/error/PlacementUnavailableError";
import type { SpaceNotFoundError } from "~/space/error/SpaceNotFoundError";
import type { ItemOutcomeMergeUnavailableError } from "~/outcome/error/ItemOutcomeMergeUnavailableError";
import type { ItemStackDepthExceededError } from "~/item-stack/error/ItemStackDepthExceededError";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { applyItemOutcomeFx } from "./applyItemOutcomeFx";
import { applyMoveOutcomeFx } from "./applyMoveOutcomeFx";
import type { planBestEffortDropPlacementFx } from "~/item-placement/fx/planBestEffortDropPlacementFx";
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
		readonly overflow?: "discard";
		readonly visitedMerges?: ReadonlySet<string>;
	}
	export type Block =
		| OrderUnavailableError
		| PlacementUnavailableError
		| MergeUnavailableError
		| InputRunPlanInvalidError
		| ItemStatefulError
		| JobOwnerBusyError
		| DropDestinationUnavailableError
		| SpaceNotFoundError
		| ItemOutcomeMergeUnavailableError
		| ItemStackDepthExceededError;
	export type Result =
		| {
				readonly type: "success" | "noop";
				readonly runtime: RuntimeSchema.Type;
				readonly effects: readonly EngineFact.AppliedOutcome[];
				readonly discarded: readonly planBestEffortDropPlacementFx.Discarded[];
		  }
		| {
				readonly type: "block";
				readonly error: Block;
		  };
}

/** Applies one prepared operation; a block exposes no partially applied candidate. */
export const applyOutcomeFx = Effect.fn("applyOutcomeFx")(function* ({
	outcome,
	origin,
	runtime,
	ownershipRuntime = runtime,
	overflow,
	visitedMerges,
}: applyOutcomeFx.Props) {
	return yield* Effect.gen(function* () {
		let draft = runtime;
		const effects: EngineFact.AppliedOutcome[] = [];
		const discarded: planBestEffortDropPlacementFx.Discarded[] = [];
		if (!Object.hasOwn(runtime.spaceUidByInstance, origin.space))
			return {
				type: "noop",
				runtime,
				effects,
				discarded,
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
					type: "stack",
				},
				{
					type: "restore",
				},
				(operation) =>
					Effect.gen(function* () {
						const applied = yield* (yield* ItemStackFx).applyFx({
							...operation,
							runtime: draft,
							overflow,
						});
						draft = applied.runtime;
						if (applied.facts.length > 0)
							effects.push({
								type: operation.type,
								facts: applied.facts,
								activatedItemId: applied.activatedItemId,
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
					type: "move",
				},
				(move) =>
					Effect.gen(function* () {
						const applied = yield* applyMoveOutcomeFx({
							outcome: move,
							runtime: draft,
							visitedMerges,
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
						const [placement, next, loss, facts] = yield* applyItemOutcomeFx({
							drop,
							origin: origin,
							runtime: draft,
							overflow,
							visitedMerges,
						});
						draft = next;
						effects.push({
							type: "item",
							placement,
							facts,
						});
						discarded.push(...loss);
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
						});
					}),
			)
			.exhaustive();
		return {
			type:
				draft === runtime && effects.length === 0 && discarded.length === 0
					? "noop"
					: "success",
			runtime: draft,
			effects,
			discarded,
		} satisfies applyOutcomeFx.Result;
	}).pipe(
		Effect.catchTags({
			OrderUnavailableError: (error) =>
				Effect.succeed({
					type: "block",
					error,
				} satisfies applyOutcomeFx.Result),
			MergeUnavailableError: (error) =>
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
			ItemOutcomeMergeUnavailableError: (error) =>
				Effect.succeed({
					type: "block",
					error,
				} satisfies applyOutcomeFx.Result),
			ItemStackDepthExceededError: (error) =>
				Effect.succeed({
					type: "block",
					error,
				} satisfies applyOutcomeFx.Result),
		}),
	);
});
