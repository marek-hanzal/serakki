import { Effect } from "effect";
import { describe, expect, it } from "vitest";

import { useGameFx } from "~test/support/useGameFx";

import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { DropItemRejectedReason } from "~/item-interaction/constant/DropItemRejectedReason";
import { DropItemResultKind } from "~/item-interaction/constant/DropItemResultKind";
import { dropItemFx } from "~/item-interaction/fx/dropItemFx";
import {
	multiSpaceTestConfig,
	MultiSpaceTestUids as U,
} from "~test/space/support/multiSpaceTestConfig";
import { exactDropCommandFn } from "~test/item-apply-receive/support/createInteractionTestConfig";

const useTestGame = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
	effect.pipe(
		useGameFx({
			config: multiSpaceTestConfig,
		}),
	);

describe("multi-space spatial isolation", () => {
	it("rejects occupied cross-space drops with or without a matching interaction rule", () => {
		const result = Effect.runSync(
			Effect.gen(function* () {
				const movable = yield* spawnItemFx({
					itemUid: U.log,
					spaceUid: U.home,
					position: {
						x: 0,
						y: 0,
					},
				});
				const remote = yield* spawnItemFx({
					itemUid: U.blocker,
					spaceUid: U.remote,
					position: {
						x: 1,
						y: 0,
					},
				});
				const source = yield* spawnItemFx({
					itemUid: U.interactionSource,
					spaceUid: U.home,
					position: {
						x: 2,
						y: 0,
					},
				});
				const target = yield* spawnItemFx({
					itemUid: U.interactionTarget,
					spaceUid: U.remote,
					position: {
						x: 2,
						y: 0,
					},
				});

				const before = yield* readRuntimeFx();
				const swapped = yield* dropItemFx(exactDropCommandFn(movable, remote));
				const interacted = yield* dropItemFx(exactDropCommandFn(source, target));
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
		expect(result.interacted).toMatchObject({
			kind: DropItemResultKind.Reject,
			reason: DropItemRejectedReason.InvalidTarget,
		});
		expect(result.after).toEqual(result.before);
	});
});
