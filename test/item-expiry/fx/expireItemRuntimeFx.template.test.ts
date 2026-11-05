import { constantOutcomeConditions } from "~test/condition/support/constantConditions";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { Effect } from "effect";
import { expect, it } from "vitest";
import { createJobTestConfig, prepareJobLineFx } from "~test/production-job/support/jobTestConfig";
import { createLine } from "~test/game-config-validation/support/gameValidationTestSource";
import { useGameFx } from "~test/support/useGameFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { RuntimeFx } from "~/game-runtime/context/RuntimeFx";
import { attemptItemTimerLineFx } from "~/item-schedule/fx/attemptItemTimerLineFx";
import { readItemPhysicalContextFx } from "~/item-location/fx/readItemPhysicalContextFx";

it("uses the timer attempt's entry ancestry when its owner and buffers did not exist in the ambient snapshot", () => {
	const config = createJobTestConfig();
	config.spaces = [
		...config.spaces,
		{
			conditions: [],
			lines: [],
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
					...constantOutcomeConditions,
					roll: [
						{
							chance: 1,
							outcome: [
								{
									type: "space-reset",
									spaceUid: "empty",
									...constantOutcomeConditions,
								},
							],
						},
					],
				},
			],
		},
	});
	config.items.forge.lines.push(line);
	config.items.forge.lifetime = {
		durationMs: 100,
		lines: [
			{
				lineUid: line.uid,
				weight: 1,
			},
		],
	};
	Effect.runSync(
		Effect.gen(function* () {
			const earlier = yield* readRuntimeFx();
			const owner = yield* prepareJobLineFx();
			const runtime = yield* readRuntimeFx();
			expect(runtime.items.some((item) => item.location.scope === "input")).toBe(true);
			const { origin } = yield* readItemPhysicalContextFx({
				item: owner,
				runtime,
			});
			const attempted = yield* attemptItemTimerLineFx({
				item: owner,
				type: "lifetime",
				origin,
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
