import { ItemStackFx } from "~/item-stack/context/ItemStackFx";
import { resolveSpaceInstanceFx } from "~/space/fx/resolveSpaceInstanceFx";
import { resetSpaceRuntimeFx } from "~/space/fx/resetSpaceRuntimeFx";
import { Effect } from "effect";
import { match } from "ts-pattern";
import type { ResolvedOutcomeRoll } from "~/outcome/type/ResolvedOutcomeRoll";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { applyItemOutcomeFx } from "./applyItemOutcomeFx";
import { applyMoveOutcomeFx } from "./applyMoveOutcomeFx";
import type { planBestEffortDropPlacementFx } from "~/item-placement/fx/planBestEffortDropPlacementFx";
import type { EngineFact } from "~/game-event/type/EngineFact";

export namespace applyOutcomeRollFx {
	export interface Props {
		readonly roll: ResolvedOutcomeRoll;
		readonly runtime: RuntimeSchema.Type;
		/** Live pre-settlement ownership, independent of the pinned condition snapshot. */
		readonly ownershipRuntime: RuntimeSchema.Type;
		readonly overflow?: "discard";
		readonly visitedMerges?: ReadonlySet<string>;
	}
	export interface Result {
		readonly runtime: RuntimeSchema.Type;
		readonly effects: readonly EngineFact.AppliedOutcome[];
		readonly discarded: readonly planBestEffortDropPlacementFx.Discarded[];
	}
}

/** The complete resolved roll is available here before any of its results are applied. */
export const applyOutcomeRollFx = Effect.fn("applyOutcomeRollFx")(function* ({
	roll,
	runtime,
	ownershipRuntime,
	overflow,
	visitedMerges,
}: applyOutcomeRollFx.Props) {
	let draft = runtime;
	const effects: EngineFact.AppliedOutcome[] = [];
	const discarded: planBestEffortDropPlacementFx.Discarded[] = [];
	for (const outcome of roll.outcome) {
		if (!Object.hasOwn(draft.spaceUidByInstance, roll.origin.space)) break;
		yield* match(outcome)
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
						const [placement, next, loss, facts] = yield* applyItemOutcomeFx({
							drop,
							origin: roll.origin,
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
						draft = {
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
	}
	return {
		runtime: draft,
		effects,
		discarded,
	} satisfies applyOutcomeRollFx.Result;
});
