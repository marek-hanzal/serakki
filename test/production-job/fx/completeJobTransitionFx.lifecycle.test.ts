import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";
import {
	constantConditions,
	constantLineConditions,
	constantOutcomeConditions,
} from "~test/condition/support/constantConditions";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { createTestMaterial } from "~test/artwork-material/support/createTestMaterial";
import { Effect } from "effect";
import { describe, expect, it } from "vitest";

import { useGameFx } from "~test/support/useGameFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import type { StateSchema } from "~/game-persistence/schema/StateSchema";
import { advanceRuntimeElapsedFx } from "~/game-tick/fx/advanceRuntimeElapsedFx";

const outcome = {
	type: "roll-set",
	sets: [
		{
			type: "roll",
			...constantOutcomeConditions,
			roll: [
				{
					chance: 1 as const,
					outcome: [
						{
							subject: "item" as const,
							type: "item" as const,
							itemUid: "item:gift",
							quantity: {
								min: 1,
								max: 1,
							},
							placement: "drop" as const,
							...constantOutcomeConditions,
						},
					],
				},
			],
		},
	],
};
const removingOutcome = {
	type: "roll-set",
	sets: [
		{
			...outcome.sets[0],
			roll: [
				{
					chance: 1 as const,
					outcome: [
						{
							type: "remove" as const,
							...constantOutcomeConditions,
						},
						...outcome.sets[0].roll[0].outcome,
					],
				},
			],
		},
	],
};

const base = (id: string) => ({
	uid: id,

	title: id,
	description: id,
	ui: "production" as const,
	trigger: "open",
	progress: "default",
	artwork: {
		scale: 0.8,
		materialUid: `artwork:${id}`,
	},
});

const lifecycleConfig = GameConfigSchema.parse({
	materials: [
		"producer:trader",
		"item:material",
		"item:gift",
	].map((uid) => createTestMaterial(`artwork:${uid}`, `artwork:${uid}`)),
	atmospheres: [
		{
			lighting: {
				type: "off",
				maxBrightness: 0.9,
				shadowCapacity: 1,
			},
			uid: "atmosphere:default",
			title: "Default",
		},
	],
	cursors: {},
	resources: {
		hero: "hero",
	},
	meta: {
		id: "game:completion-lifecycle",
		title: "Completion lifecycle",
		board: {
			width: 3,
			height: 1,
		},
	},
	start: {
		time: 720,
		currentSpaceUid: "home",
		initialSpaceUids: [
			"home",
		],
	},
	items: {
		"producer:trader": {
			...constantConditions,
			...base("producer:trader"),
			lines: [
				{
					...constantLineConditions,
					uid: "line:trader:trade",
					title: "Trade",
					description: "Trade once.",
					input: [
						{
							type: "materials",

							query: {
								distance: "far" as const,
								selector: {
									type: "item",
									itemUid: "item:material",
								},
							},
							quantity: 1,
						},
					],
					outcome: removingOutcome,
				},
				{
					...constantLineConditions,
					uid: "line:trader:stored",
					title: "Stored material",
					description: "Hold material for another trade.",
					input: [
						{
							type: "materials",
							query: {
								distance: "far" as const,
								selector: {
									type: "item",
									itemUid: "item:material",
								},
							},
							quantity: 1,
						},
					],
				},
			],
			production: {
				maxQueueSize: 1,
				lines: [
					{
						uid: "line:trader:trade",
						lineUid: "line:trader:trade",
						runtimeMs: 200,
						default: false,
						ui: "default",
						show: "condition:always",
						hide: "condition:never",
					},
					{
						uid: "line:trader:stored",
						lineUid: "line:trader:stored",
						runtimeMs: 200,
						default: false,
						ui: "default",
						show: "condition:always",
						hide: "condition:never",
					},
				],
			},
		},
		"item:material": {
			...constantConditions,
			...base("item:material"),
			lines: [],
		},
		"item:gift": {
			...constantConditions,
			...base("item:gift"),
			lines: [],
		},
	},
	spaces: [
		{
			uid: "home",
			title: "home",
			width: 3,
			height: 1,
			atmosphereUid: "atmosphere:default",
			board: [],
		},
	],
});

describe("job completion removal", () => {
	it("returns an exact buffered input before later authored drops", () => {
		const state = {
			cheats: {
				enabled: false,
				everEnabled: false,
				speedUpGameplay: false,
			},
			time: 720,
			currentSpace: readSpaceInstanceIdFn({
				spaceUid: "home",
			}),
			spaceUidByInstance: {
				[readSpaceInstanceIdFn({
					spaceUid: "home",
				})]: "home",
			},
			items: [
				{
					id: "runtime:trader",
					itemUid: "producer:trader",
					location: {
						scope: "board",
						space: readSpaceInstanceIdFn({
							spaceUid: "home",
						}),
						position: {
							x: 0,
							y: 0,
						},
					},
				},
				{
					id: "runtime:consumed-material",
					itemUid: "item:material",
					location: {
						scope: "job",
						jobId: "job:trader",
						inputIndex: 0,
					},
				},
				{
					id: "runtime:buffered-material",
					interactionSequence: 7,
					itemUid: "item:material",
					location: {
						scope: "input",
						ownerItemId: "runtime:trader",
						executionUid: readItemLineUseUidFn({
							type: "production",
							uid: "line:trader:stored",
						}),
						inputIndex: 0,
					},
				},
			],
			jobQueue: [],
			jobs: [
				{
					id: "job:trader",
					ownerItemId: "runtime:trader",
					lineUid: "line:trader:trade",
					executionUid: readItemLineUseUidFn({
						type: "production",
						uid: "line:trader:trade",
					}),
					durationMs: 200,
					remainingMs: 200,
				},
			],
		} satisfies StateSchema.Type;
		const runtime = Effect.runSync(
			Effect.gen(function* () {
				yield* advanceRuntimeElapsedFx({
					elapsedMs: 200,
				});
				return yield* readRuntimeFx();
			}).pipe(
				useGameFx({
					config: lifecycleConfig,
					state,
				}),
			),
		);

		expect(runtime.items.some((item) => item.id === "runtime:trader")).toBe(false);
		expect(runtime.items.find((item) => item.item.uid === "item:gift")).toMatchObject({
			location: {
				scope: "board",
				space: readSpaceInstanceIdFn({
					spaceUid: "home",
				}),
				position: {
					x: 1,
					y: 0,
				},
			},
		});
		expect(runtime.items.find((item) => item.id === "runtime:buffered-material")).toMatchObject(
			{
				interactionSequence: 7,
				location: {
					scope: "board",
					space: readSpaceInstanceIdFn({
						spaceUid: "home",
					}),
					position: {
						x: 0,
						y: 0,
					},
				},
			},
		);
	});
});
