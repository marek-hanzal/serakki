import type { OutcomeBlock } from "~/outcome/type/OutcomeBlock";
import { applyOrderOutcomeFx } from "./applyOrderOutcomeFx";
import { applySelfDropOutcomeFx } from "./applySelfDropOutcomeFx";
import { setRuntimeGameTimeFn } from "~/game-time/fn/setRuntimeGameTimeFn";
import { replaceOutcomeSelfFx } from "./replaceOutcomeSelfFx";
import { resolveSpaceInstanceFx } from "~/space/fx/resolveSpaceInstanceFx";
import { resetSpaceRuntimeFx } from "~/space/fx/resetSpaceRuntimeFx";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { SpaceNotFoundError } from "~/space/error/SpaceNotFoundError";
import { transitionAtmosphereRuntimeFx } from "~/atmosphere/fx/transitionAtmosphereRuntimeFx";
import { Effect } from "effect";
import { NonExhaustiveError } from "ts-pattern";
import type { ResolvedOutcome } from "~/outcome/type/ResolvedOutcome";
import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
import type { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { applyItemOutcomeFx } from "./applyItemOutcomeFx";
import { applyMoveOutcomeFx } from "./applyMoveOutcomeFx";
import type { EngineFact } from "~/game-event/type/EngineFact";
import { forceRemoveRuntimeItemFx } from "~/game-runtime/fx/forceRemoveRuntimeItemFx";
import type { ReplacementCounterSource } from "~/outcome/type/ReplacementCounterSource";
import { applyCounterTransferFx } from "./applyCounterTransferFx";

export namespace applyOutcomeFx {
	export interface Props {
		readonly outcome: Exclude<ResolvedOutcome, ResolvedOutcome.Counter>;
		readonly origin: BoardLocationSchema.Type;
		readonly runtime: RuntimeSchema.Type;
		readonly admitMoveFx: Effect.Effect<boolean>;
		readonly replacement?: ReplacementCounterSource;
	}

	export type Result =
		| {
				readonly type: "success";
				readonly runtime: RuntimeSchema.Type;
				readonly effects: readonly EngineFact.AppliedOutcome[];
				readonly replacement?: ReplacementCounterSource;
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
	admitMoveFx,
	replacement,
}: applyOutcomeFx.Props) {
	return yield* Effect.gen(function* () {
		let draft = runtime;
		let replaced: ReplacementCounterSource | undefined;
		const effects: EngineFact.AppliedOutcome[] = [];

		if (!runtime.spaces.some((row) => row.id === origin.space))
			return {
				type: "success",
				runtime,
				effects,
			} satisfies applyOutcomeFx.Result;
		switch (outcome.type) {
			case "counter-transfer":
				draft = yield* applyCounterTransferFx({
					runtime: draft,
					outcome,
					replacement,
				});
				break;
			case "order": {
				yield* Effect.gen(function* () {
					const accepted = yield* applyOrderOutcomeFx({
						outcome,
						runtime: draft,
					});
					draft = accepted.runtime;
					if (accepted.facts.length > 0)
						effects.push({
							type: "order",
							facts: accepted.facts,
						});
				});
				break;
			}
			case "atmosphere": {
				yield* Effect.gen(function* () {
					if (!draft.spaces.some((row) => row.id === outcome.space)) return;
					draft = yield* transitionAtmosphereRuntimeFx({
						runtime: draft,
						command: {
							space: outcome.space,
							atmosphereUid: outcome.atmosphereUid,
							duration: outcome.duration,
						},
					});
				});
				break;
			}
			case "time": {
				const { time } = outcome;
				yield* Effect.sync(() => {
					draft = setRuntimeGameTimeFn({
						runtime: draft,
						time,
					});
				});
				break;
			}
			case "self-drop": {
				yield* Effect.gen(function* () {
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
				});
				break;
			}
			case "replace": {
				yield* Effect.gen(function* () {
					const applied = yield* replaceOutcomeSelfFx({
						...outcome,
						runtime: draft,
					});
					draft = applied.runtime;
					replaced = applied.replacement;
					if (applied.facts.length > 0)
						effects.push({
							type: "replace",
							facts: applied.facts,
						});
				});
				break;
			}
			case "remove": {
				yield* Effect.gen(function* () {
					const owner = draft.items.find((item) => item.id === outcome.ownerItemId);
					if (owner === undefined) return;
					const removalOrigin = owner.location;
					const removed = yield* forceRemoveRuntimeItemFx({
						item: owner,
						origin: removalOrigin,
						runtime: draft,
					});
					draft = removed.runtime;
					effects.push({
						type: "remove",
						facts: [
							...removed.facts,
							{
								type: "lifecycle:settled",
								itemId: owner.id,
								itemUid: owner.item.uid,
								location: removalOrigin,
								visible: true,
								replacementItemIds: [],
							},
						],
					});
				});
				break;
			}
			case "playlist": {
				yield* Effect.sync(() => {
					if (draft.currentPlaylistUid === outcome.playlistUid) return;
					draft = {
						...draft,
						currentPlaylistUid: outcome.playlistUid,
					};
				});
				break;
			}
			case "move": {
				yield* Effect.gen(function* () {
					const applied = yield* applyMoveOutcomeFx({
						outcome,
						runtime: draft,
						admitMoveFx,
					});
					draft = applied.runtime;

					if (applied.facts.length > 0)
						effects.push({
							type: "move",
							facts: applied.facts,
						});
				});
				break;
			}
			case "item": {
				yield* Effect.gen(function* () {
					const destination = outcome.destination;
					if (destination?.type === "inventory" && destination.owner === "self") {
						const ownerItemId = destination.ownerItemId;
						if (!draft.items.some(({ id }) => id === ownerItemId)) return;
					}
					const [placement, next, facts] = yield* applyItemOutcomeFx({
						drop: outcome,
						origin: origin,
						runtime: draft,
					});
					draft = next;

					effects.push({
						type: "item",
						placement,
						facts,
					});
				});
				break;
			}
			case "space": {
				yield* Effect.gen(function* () {
					let space = outcome.space;
					if (outcome.spaceUid !== undefined) {
						const resolved = yield* resolveSpaceInstanceFx({
							spaceUid: outcome.spaceUid,
							runtime: draft,
						});
						if (resolved === undefined) return;
						draft = resolved.runtime;
						space = resolved.space;
						if (resolved.initialization !== undefined)
							effects.push(resolved.initialization);
					}
					if (space === undefined || !draft.spaces.some((row) => row.id === space))
						return;
					// Navigation stays in the draft; publication reads only the final space.
					if (draft.currentSpace !== space)
						draft = {
							...draft,
							currentSpace: space,
						};
				});
				break;
			}
			case "inventory": {
				yield* Effect.gen(function* () {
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
				});
				break;
			}
			case "space-reset": {
				yield* Effect.gen(function* () {
					const space =
						outcome.targetSpaceUid === undefined
							? outcome.space
							: readSpaceInstanceIdFn({
									spaceUid: outcome.targetSpaceUid,
									spaces: draft.spaces,
								});
					if (space === undefined)
						return yield* new SpaceNotFoundError({
							spaceUid: outcome.targetSpaceUid,
						});
					const applied = yield* resetSpaceRuntimeFx({
						runtime: draft,
						space,
						spaceUid: outcome.spaceUid,
					});
					draft = applied.runtime;
					effects.push({
						type: "space-reset",
						space,
						spaceUid: outcome.spaceUid,
						removed: applied.removed,
						evacuation: applied.evacuation,
					});
				});
				break;
			}
			default:
				throw new NonExhaustiveError(outcome satisfies never);
		}
		return {
			type: "success",
			runtime: draft,
			effects,
			replacement: replaced,
		} satisfies applyOutcomeFx.Result;
	}).pipe(
		Effect.catchTags({
			ItemHeldError: (error) =>
				Effect.succeed({
					type: "block",
					error,
				} satisfies applyOutcomeFx.Result),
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
		}),
	);
});
