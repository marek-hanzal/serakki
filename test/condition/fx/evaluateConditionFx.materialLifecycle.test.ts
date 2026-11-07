import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { Effect } from "effect";
import { expect, it } from "vitest";

import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { startFx } from "~/game-start/fx/startFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { evaluateConditionFx } from "~/condition/fx/evaluateConditionFx";
import { autofillLineInputFx } from "~/production-input/fx/autofillLineInputFx";
import { enqueueLineFx } from "~/production-job/fx/enqueueLineFx";
import { advanceRuntimeElapsedFx } from "~/game-tick/fx/advanceRuntimeElapsedFx";
import {
	inputRuntimeTestConfig,
	sourceLocation,
	workshopLocation,
} from "~test/production-input/support/inputRuntimeTestConfig";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { useGameFx } from "~test/support/useGameFx";

const target = {
	ownerItemId: "owner",
	executionUid: readItemLineUseUidFn({
		type: "production",
		uid: "build",
	}),
};

it.each([
	{
		mode: "consume",
		distance: "any",
	},
	{
		mode: "reserve",
		distance: "any",
	},
	{
		mode: "consume",
		distance: "spaces",
	},
	{
		mode: "reserve",
		distance: "spaces",
	},
] as const)(
	"keeps $distance presence through storage, then removes Consume or retains Reserve at $mode start",
	({ mode, distance }) => {
		const query = {
			distance,
			selector: {
				type: "item",
				itemUid: "water",
			},
		} as const;
		const config = GameConfigSchema.parse({
			...inputRuntimeTestConfig,
			start: {
				...inputRuntimeTestConfig.start,
				initialSpaceUids: [
					...inputRuntimeTestConfig.start.initialSpaceUids,
					"remote",
				],
			},
			items: {
				...inputRuntimeTestConfig.items,
				workshop: {
					...inputRuntimeTestConfig.items.workshop,

					production: {
						maxQueueSize: 1,
						lines: [
							{
								uid: "build",
								title: "Build",
								input: [
									{
										type: "materials",
										mode,
										query: {
											...query,
											distance: "far",
										},
										quantity: 1,
									},
								],
								available: "condition:material-present",
								runtimeMs: {
									base: 1000,
								},
								ui: "default",
							},
						],
					},
					conditions: [
						...inputRuntimeTestConfig.items.workshop.conditions,
						{
							uid: "condition:material-present",
							title: "enable gate",
							root: {
								type: "group" as const,
								operator: "and" as const,
								uid: "ruleset:material-present",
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
				yield* spawnItemFx({
					id: target.ownerItemId,
					itemUid: "workshop",
					location: workshopLocation,
				});
				const checkPresenceFx = (expected: boolean) =>
					Effect.gen(function* () {
						expect(
							yield* evaluateConditionFx({
								definitions: config.items.workshop,
								conditionUid: "condition:material-present",
								origin:
									distance === "spaces"
										? {
												...workshopLocation,
												space: readSpaceInstanceIdFn({
													spaceUid: "remote",
												}),
											}
										: workshopLocation,
							}).pipe(Effect.map(({ active }) => active)),
						).toBe(expected);
					});
				yield* checkPresenceFx(false);
				yield* spawnItemFx({
					id: "material",
					itemUid: "water",
					location: sourceLocation(1),
				});
				yield* checkPresenceFx(true);
				expect(
					yield* autofillLineInputFx({
						...target,
						inputIndex: 0,
					}),
				).toBe(1);
				expect(
					(yield* readRuntimeFx()).items.find((item) => item.id === "material")?.location
						.scope,
				).toBe("delivery");
				yield* checkPresenceFx(true);
				yield* advanceRuntimeElapsedFx({
					elapsedMs: 2000,
				});
				expect(
					(yield* readRuntimeFx()).items.find((item) => item.id === "material")?.location
						.scope,
				).toBe("input");
				yield* checkPresenceFx(true);
				yield* enqueueLineFx(target);
				yield* advanceRuntimeElapsedFx({
					elapsedMs: 100,
				});
				const running = yield* readRuntimeFx();
				expect(running.jobs).toHaveLength(1);
				expect(running.items.find((item) => item.id === "material")?.location.scope).toBe(
					mode === "consume" ? undefined : "reserved",
				);
				yield* checkPresenceFx(mode === "reserve");
				yield* advanceRuntimeElapsedFx({
					elapsedMs: 2000,
				});
				const completed = yield* readRuntimeFx();
				if (mode === "consume") {
					expect(completed.jobs).toEqual(running.jobs);
					expect(completed.jobs[0]?.remainingMs).toBe(1000);
				} else expect(completed.jobs).toEqual([]);
				expect(completed.jobQueue).toEqual([]);
				expect(completed.items.filter((item) => item.id === "material")).toHaveLength(
					mode === "consume" ? 0 : 1,
				);
				yield* checkPresenceFx(mode === "reserve");
			}).pipe(
				useGameFx({
					config,
				}),
			),
		);
	},
);
