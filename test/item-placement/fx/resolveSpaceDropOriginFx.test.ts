import { Effect, Random } from "effect";
import { expect, it } from "vitest";
import {
	InteractionTestUids as U,
	createInteractionTestConfig,
} from "~test/item-apply-receive/support/createInteractionTestConfig";
import { makeFixedRandomFx } from "~test/support/makeFixedRandomFx";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { useGameFx } from "~test/support/useGameFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { resolveSpaceDropOriginFx } from "~/item-placement/fx/resolveSpaceDropOriginFx";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";

it("uses actual destination center without inspecting receiving Lines or drawing portal randomness", () => {
	const config = createInteractionTestConfig({
		rule: {
			uid: 701,
			on: "receive",
			selector: {
				type: "any",
			},
			dragged: {
				type: "roll-set",
				sets: [
					{
						type: "roll",
						weight: 1,
						roll: [
							{
								chance: 1,
								outcome: [
									{
										type: "item",
										subject: "self",
										placement: "drop",
										destination: "previous",
									},
								],
							},
						],
					},
				],
			},
		},
	});
	config.spaces = config.spaces.map((space) =>
		space.uid === U.room7
			? {
					...space,
					width: 7,
					height: 5,
				}
			: space,
	);
	Effect.runSync(
		Effect.gen(function* () {
			for (const x of [
				0,
				6,
			])
				yield* spawnItemFx({
					itemUid: U.source,
					spaceUid: U.room7,
					position: {
						x,
						y: 0,
					},
				});
			const runtime = yield* readRuntimeFx();
			const space = readSpaceInstanceIdFn({
				spaces: runtime.spaces,
				spaceUid: U.room7,
			});
			if (space === undefined) throw new Error("Expected initialized destination Space.");
			const expected = {
				space,
				position: {
					x: 3,
					y: 2,
				},
			};
			expect(
				yield* resolveSpaceDropOriginFx({
					space,
					runtime,
				}),
			).toEqual(expected);
			const withoutReceivers = {
				...runtime,
				items: [],
			};
			expect(
				yield* resolveSpaceDropOriginFx({
					space,
					runtime: withoutReceivers,
				}),
			).toEqual(expected);
			expect(yield* Random.next).toBe(0.75);
		}).pipe(
			Effect.provideServiceEffect(
				Random.Random,
				makeFixedRandomFx([
					0.75,
					0.25,
				]),
			),
			useGameFx({
				config,
			}),
		),
	);
});
