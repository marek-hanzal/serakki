import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";
import {
	constantConditions,
	constantLineConditions,
} from "~test/condition/support/constantConditions";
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
	"keeps $distance presence-gated work enabled through delivery, Input and $mode ownership until actual removal",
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
					...constantConditions,
					...inputRuntimeTestConfig.items.workshop,
					lines: [
						{
							...constantLineConditions,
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
									quantity: {
										min: 1,
										max: 1,
									},
								},
							],
							enable: "condition:material-present",
						},
					],
					production: {
						maxQueueSize: 1,
						lines: [
							{
								uid: "build",
								lineUid: "build",
								runtimeMs: 1000,
								default: false,
								ui: "default",
								show: "condition:always",
								hide: "condition:never",
							},
						],
					},
					ruleSets: [
						...inputRuntimeTestConfig.items.workshop.ruleSets,
						{
							uid: "ruleset:material-present",
							title: "enable gate",
							rules: [
								{
									type: "exists",
									query,
									not: false,
								},
							],
						},
					],
					conditions: [
						...inputRuntimeTestConfig.items.workshop.conditions,
						{
							uid: "condition:material-present",
							title: "enable gate",
							ruleSets: [
								{
									ruleSetUid: "ruleset:material-present",
									not: false,
								},
							],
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
					mode === "consume" ? "job" : "reserved",
				);
				yield* checkPresenceFx(true);
				yield* advanceRuntimeElapsedFx({
					elapsedMs: 2000,
				});
				const completed = yield* readRuntimeFx();
				expect(completed.jobs).toEqual([]);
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
