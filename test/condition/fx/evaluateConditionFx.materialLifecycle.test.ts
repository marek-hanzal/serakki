import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { Effect } from "effect";
import { expect, it } from "vitest";

import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { startFx } from "~/game-start/fx/startFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { evaluateConditionFx } from "~/condition/fx/evaluateConditionFx";
import { startLineFx } from "~/production-job/fx/startLineFx";
import { advanceRuntimeElapsedFx } from "~/game-tick/fx/advanceRuntimeElapsedFx";
import {
	inputRuntimeTestConfig,
	InputTestUids,
} from "~test/production-input/support/inputRuntimeTestConfig";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { useGameFx } from "~test/support/useGameFx";

const Uids = {
	materialPresent: 1301,
	materialPresentGroup: 1302,
} as const;

it.each([
	{
		distance: "any",
	},
	{
		distance: "spaces",
	},
] as const)(
	"observes $distance material absence after Board consumption and pauses already-paid work",
	({ distance }) => {
		const query = {
			distance,
			selector: {
				type: "item",
				itemUid: InputTestUids.water,
			},
		} as const;
		const config = GameConfigSchema.parse({
			...inputRuntimeTestConfig,
			start: {
				...inputRuntimeTestConfig.start,
				initialSpaceUids: [
					...inputRuntimeTestConfig.start.initialSpaceUids,
					InputTestUids.remote,
				],
			},
			items: {
				...inputRuntimeTestConfig.items,
				[InputTestUids.workshop]: {
					...inputRuntimeTestConfig.items[InputTestUids.workshop],

					production: {
						lines: [
							{
								uid: InputTestUids.build,
								title: "Build",
								input: [
									{
										type: "materials",
										query: {
											...query,
											distance: "far",
										},
										quantity: 1,
									},
								],
								runWhile: Uids.materialPresent,
								outcome: {
									type: "sequence",
									outcome: [],
								},
								runtimeMs: 1000,
								ui: "default",
							},
						],
					},
					conditions: [
						...inputRuntimeTestConfig.items[InputTestUids.workshop].conditions,
						{
							uid: Uids.materialPresent,
							title: "enable gate",
							root: {
								type: "group" as const,
								operator: "and" as const,
								uid: Uids.materialPresentGroup,
								title: "enable gate",
								children: [
									{
										type: "range",
										min: 1,
										query,
										not: false,
									},
								],
								not: false,
							},
						},
					],
				},
			},
		});
		Effect.runSync(
			Effect.gen(function* () {
				yield* startFx();
				const owner = yield* spawnItemFx({
					itemUid: InputTestUids.workshop,
					spaceUid: InputTestUids.home,
					position: {
						x: 0,
						y: 0,
					},
				});
				const target = {
					ownerItemId: owner.id,
					productionUid: InputTestUids.build,
				};
				const world = yield* readRuntimeFx();
				const remote = readSpaceInstanceIdFn({
					spaceUid: InputTestUids.remote,
					spaces: world.spaces,
				});
				if (remote === undefined) throw new Error("Missing initialized remote Space.");
				const checkPresenceFx = (expected: boolean) =>
					Effect.gen(function* () {
						expect(
							yield* evaluateConditionFx({
								definitions: config.items[InputTestUids.workshop],
								conditionUid: Uids.materialPresent,
								origin:
									distance === "spaces"
										? {
												...owner.location,
												space: remote,
											}
										: owner.location,
							}).pipe(Effect.map(({ active }) => active)),
						).toBe(expected);
					});
				yield* checkPresenceFx(false);
				const material = yield* spawnItemFx({
					itemUid: InputTestUids.water,
					spaceUid: InputTestUids.home,
					position: {
						x: 1,
						y: 0,
					},
				});
				yield* checkPresenceFx(true);
				yield* startLineFx(target);
				yield* advanceRuntimeElapsedFx({
					elapsedMs: 100,
				});
				const running = yield* readRuntimeFx();
				expect(running.jobs).toHaveLength(1);
				expect(running.items.find((item) => item.id === material.id)).toBe(undefined);
				yield* checkPresenceFx(false);
				yield* advanceRuntimeElapsedFx({
					elapsedMs: 2000,
				});
				const completed = yield* readRuntimeFx();
				expect(completed.jobs).toEqual(running.jobs);
				expect(completed.jobs[0]?.remainingMs).toBe(1000);

				expect(completed.items.filter((item) => item.id === material.id)).toHaveLength(0);
				yield* checkPresenceFx(false);
			}).pipe(
				useGameFx({
					config,
				}),
			),
		);
	},
);
