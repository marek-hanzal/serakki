import { isSpaceRetainedFn } from "~/space/fn/isSpaceRetainedFn";
import { resolveInventoryFx } from "~/space/fx/resolveInventoryFx";
import { applyBoardTemplateRuntimeFx } from "~/board-template/fx/applyBoardTemplateRuntimeFx";
import { RuntimeFx } from "~/game-runtime/context/RuntimeFx";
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
	const previousRuntime = yield* (yield* RuntimeFx).read;
	let draft = runtime;
	const effects: EngineFact.AppliedOutcome[] = [];
	const discarded: planBestEffortDropPlacementFx.Discarded[] = [];
	for (const outcome of roll.outcome) {
		if (
			!isSpaceRetainedFn({
				space: roll.origin.space,
				previousRuntime,
				runtime: draft,
			}) ||
			(ownershipRuntime !== previousRuntime &&
				!isSpaceRetainedFn({
					space: roll.origin.space,
					previousRuntime: ownershipRuntime,
					runtime: draft,
				}))
		)
			break;
		yield* match(outcome)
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
						if (
							!isSpaceRetainedFn({
								space: outcome.space,
								previousRuntime,
								runtime: draft,
							})
						)
							return;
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
						const resolved = yield* resolveInventoryFx({
							ownerItemId: outcome.ownerItemId,
							templateUid: outcome.templateUid,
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
					type: "template",
				},
				(outcome) =>
					Effect.gen(function* () {
						const snapshot = yield* RuntimeFx;
						const applied = yield* applyBoardTemplateRuntimeFx({
							runtime: draft,
							ownershipRuntime: yield* snapshot.read,
							space: outcome.space,
							templateUid: outcome.templateUid,
						});
						draft = applied.runtime;
						effects.push({
							type: "template",
							space: outcome.space,
							templateUid: outcome.templateUid,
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
