import { Effect } from "effect";
import { expect, it } from "vitest";
import {
	JobTestUids as U,
	createJobTestConfig,
	prepareJobLineFx,
} from "~test/production-job/support/jobTestConfig";
import { createLine } from "~test/game-config-validation/support/gameValidationTestSource";
import { useGameFx } from "~test/support/useGameFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { modifyRuntimeFx } from "~/game-runtime/fx/modifyRuntimeFx";
import { RuntimeFx } from "~/game-runtime/context/RuntimeFx";
import { attemptOutcomePlanFx } from "~/outcome/fx/attemptOutcomePlanFx";

it("uses the timer attempt's Board origin when its owner did not exist in the ambient snapshot", () => {
	const config = createJobTestConfig();
	config.spaces = [
		...config.spaces,
		{
			atmosphereUid: U.atmosphere,
			uid: 601,
			mask: [],
			title: "Empty",
			width: 2,
			height: 2,
			board: [],
		},
	];
	const line = createLine({
		uid: 602,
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
									spaceUid: 601,
								},
							],
						},
					],
				},
			],
		},
	});
	config.items[U.forge].interval = [
		...(config.items[U.forge].interval ?? []).filter((timer) => timer.uid !== 603),
		{
			uid: 603,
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
			const attempted = yield* modifyRuntimeFx(() =>
				attemptOutcomePlanFx({
					definitions: owner.item,
					subject: owner,
					outcome: owner.item.interval!.find(({ uid }) => uid === 603)!,
					origin: owner.location,
					runtime,
				}).pipe(
					Effect.provideService(RuntimeFx, {
						read: Effect.succeed(earlier),
					}),
					Effect.map(
						(result) =>
							[
								result,
								result.runtime,
								result.facts,
							] as const,
					),
				),
			);
			expect(attempted.runtime.items).toEqual([]);
			expect(attempted.runtime.spaces).toEqual([
				{
					id: owner.location.space,
					ownerId: 0,
					creatingDef: U.home,
					activeDef: 601,
				},
			]);
		}).pipe(
			useGameFx({
				config,
			}),
		),
	);
});
