import { Effect, Random } from "effect";
import { expect, it } from "vitest";
import { createInteractionTestConfig } from "~test/item-apply-receive/support/createInteractionTestConfig";
import { makeFixedRandomFx } from "~test/support/makeFixedRandomFx";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { useGameFx } from "~test/support/useGameFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { resolveSpaceDropOriginFx } from "~/item-placement/fx/resolveSpaceDropOriginFx";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";

it("uses actual destination center without inspecting receiving Lines or drawing portal randomness", () => {
	const config = createInteractionTestConfig({
		rule: {
			uid: "receive",
			on: "receive",
			selector: {
				type: "any",
			},
			dragged: [
				{
					lineUid: "transport",
					weight: 1,
				},
			],
		},
		lines: [
			{
				uid: "transport",
				title: "Transport",
				enable: "condition:always",
				disable: "condition:never",
				input: [],
				outcome: {
					type: "roll-set",
					sets: [
						{
							type: "roll",
							weight: 1,
							enable: "condition:always",
							disable: "condition:never",
							roll: [
								{
									chance: 1,
									outcome: [
										{
											type: "item",
											subject: "self",
											placement: "drop",
											destination: "previous",
											enable: "condition:always",
											disable: "condition:never",
										},
									],
								},
							],
						},
					],
				},
			},
		],
	});
	config.spaces = config.spaces.map((space) =>
		space.uid === "room-7"
			? {
					...space,
					width: 7,
					height: 5,
				}
			: space,
	);
	Effect.runSync(
		Effect.gen(function* () {
			const space = readSpaceInstanceIdFn({
				spaceUid: "room-7",
			});
			for (const [id, x] of [
				[
					"first",
					0,
				],
				[
					"second",
					6,
				],
			] as const)
				yield* spawnItemFx({
					id,
					itemUid: "source",
					location: {
						scope: "board",
						space,
						position: {
							x,
							y: 0,
						},
					},
				});
			const runtime = yield* readRuntimeFx();
			const expected = {
				scope: "board",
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
			const changedLines = {
				...runtime,
				items: runtime.items.map((item) => ({
					...item,
					item: {
						...item.item,
						lines: [],
					},
				})),
			};
			expect(
				yield* resolveSpaceDropOriginFx({
					space,
					runtime: changedLines,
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
