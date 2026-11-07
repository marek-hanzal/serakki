import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { Effect } from "effect";
import { expect, it } from "vitest";
import { createJobTestConfig, prepareJobLineFx } from "~test/production-job/support/jobTestConfig";
import { createLine } from "~test/game-config-validation/support/gameValidationTestSource";
import { useGameFx } from "~test/support/useGameFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { RuntimeFx } from "~/game-runtime/context/RuntimeFx";
import { attemptDirectOutcomePlanFx } from "~/outcome/fx/attemptDirectOutcomePlanFx";

it("uses the timer attempt's Board origin when its owner did not exist in the ambient snapshot", () => {
	const config = createJobTestConfig();
	config.spaces = [
		...config.spaces,
		{
			conditions: [],

			atmosphereUid: "atmosphere:default",
			uid: "empty",
			mask: [],
			title: "Empty",
			width: 2,
			height: 2,
			board: [],
		},
	];
	const line = createLine({
		uid: "expiry",
		outcome: {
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
									type: "space-reset",
									spaceUid: "empty",
								},
							],
						},
					],
				},
			],
		},
	});
	config.items.forge.interval = [
		...(config.items.forge.interval ?? []).filter((timer) => timer.uid !== "phase"),
		{
			uid: "phase",
			intervalMs: 100,
			...(line.outcome ?? {
				type: "sequence",
				outcome: [],
			}),
		},
	];
	Effect.runSync(
		Effect.gen(function* () {
			const earlier = yield* readRuntimeFx();
			const owner = yield* prepareJobLineFx();
			const runtime = yield* readRuntimeFx();
			expect(earlier.items).toEqual([]);
			expect(runtime.items.some(({ id }) => id === owner.id)).toBe(true);
			const attempted = yield* attemptDirectOutcomePlanFx({
				definitions: owner.item,
				subject: owner,
				outcome: owner.item.interval!.find(({ uid }) => uid === "phase")!,
				origin: owner.location,
				runtime,
				randomSeed: "entry-ancestry",
			}).pipe(
				Effect.provideService(RuntimeFx, {
					read: Effect.succeed(earlier),
				}),
			);
			expect(attempted.runtime.items).toEqual([]);
			expect(attempted.runtime.spaceUidByInstance).toEqual({
				[readSpaceInstanceIdFn({
					spaceUid: "home",
				})]: "empty",
			});
		}).pipe(
			useGameFx({
				config,
			}),
		),
	);
});
