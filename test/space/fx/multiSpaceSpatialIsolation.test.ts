import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { Effect, Result } from "effect";
import { describe, expect, it } from "vitest";

import { useGameFx } from "~test/support/useGameFx";

import { applyReceiveItemsFx } from "~/item-apply-receive/fx/applyReceiveItemsFx";

import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { DropItemRejectedReason } from "~/item-interaction/constant/DropItemRejectedReason";
import { DropItemResultKind } from "~/item-interaction/constant/DropItemResultKind";
import { dropItemFx } from "~/item-interaction/fx/dropItemFx";
import { boardLocation, multiSpaceTestConfig } from "~test/space/support/multiSpaceTestConfig";

const useTestGame = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
	effect.pipe(
		useGameFx({
			config: multiSpaceTestConfig,
		}),
	);

describe("multi-space spatial isolation", () => {
	it("rejects occupied cross-space drops and direct interactions atomically", () => {
		const result = Effect.runSync(
			Effect.gen(function* () {
				const movable = yield* spawnItemFx({
					id: "runtime:movable",
					itemUid: "log",
					location: boardLocation(
						readSpaceInstanceIdFn({
							spaceUid: "home",
						}),
						0,
					),
				});
				const remote = yield* spawnItemFx({
					id: "runtime:remote",
					itemUid: "blocker",
					location: boardLocation(
						readSpaceInstanceIdFn({
							spaceUid: "remote",
						}),
						1,
					),
				});
				const source = yield* spawnItemFx({
					id: "runtime:interaction-source",
					itemUid: "interactionSource",
					location: boardLocation(
						readSpaceInstanceIdFn({
							spaceUid: "home",
						}),
						2,
					),
				});
				const target = yield* spawnItemFx({
					id: "runtime:interaction-target",
					itemUid: "interactionTarget",
					location: boardLocation(
						readSpaceInstanceIdFn({
							spaceUid: "remote",
						}),
						2,
					),
				});

				const before = yield* readRuntimeFx();
				const swapped = yield* dropItemFx({
					kind: "exact",
					source: {
						itemId: movable.id,
						revision: movable.revision,
						location: movable.location,
					},
					target: {
						kind: "slot",
						location: remote.location,
						occupant: {
							itemId: remote.id,
							revision: remote.revision,
						},
					},
				});
				const interacted = yield* Effect.result(
					applyReceiveItemsFx({
						sourceItemId: source.id,
						sourceRevision: source.revision,
						targetItemId: target.id,
						targetRevision: target.revision,
					}),
				);
				const after = yield* readRuntimeFx();

				return {
					after,
					before,
					interacted,
					swapped,
				};
			}).pipe(useTestGame),
		);

		expect(result.swapped).toMatchObject({
			kind: DropItemResultKind.Reject,
			reason: DropItemRejectedReason.InvalidTarget,
		});
		expect(Result.isFailure(result.interacted)).toBe(true);
		if (Result.isFailure(result.interacted)) {
			expect(result.interacted.failure).toMatchObject({
				_tag: "CrossSpaceBoardOperationError",
			});
		}
		expect(result.after).toEqual(result.before);
	});
});
