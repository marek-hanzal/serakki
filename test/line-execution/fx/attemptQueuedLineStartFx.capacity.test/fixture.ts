import { readLineExecutionUidFn } from "~/line-execution/fn/readLineExecutionUidFn";
import {
	constantConditions,
	constantLineConditions,
} from "~test/condition/support/constantConditions";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { createTestMaterial } from "~test/artwork-material/support/createTestMaterial";
import { Effect } from "effect";
import { expect } from "vitest";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { createRuntimeItemFx } from "~/game-runtime/fx/createRuntimeItemFx";
import { modifyRuntimeFx } from "~/game-runtime/fx/modifyRuntimeFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { checkRuntimeFx } from "~/game-runtime/fx/checkRuntimeFx";
import { enqueueLineFx } from "~/line-execution/fx/enqueueLineFx";
import { validateGameConfigFx } from "~/game-config-validation/fx/validateGameConfigFx";
import { spawnItemFx } from "~test/support/spawnItemFx";

const base = (uid: string) => ({
	uid,
	title: uid,
	description: uid,
	ui: "default",
	progress: "default",
	artwork: {
		scale: 1,
		materialUid: `artwork:${uid}`,
	},
});
export const config = GameConfigSchema.parse({
	...constantConditions,
	materials: [
		"consumer",
		"payer",
		"independent",
		"token",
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
		id: "capacity-probe",
		title: "Capacity probe",
		board: {
			width: 3,
			height: 1,
		},
	},
	spaces: [
		{
			atmosphereUid: "atmosphere:default",
			uid: "start",
			title: "Start",
			width: 3,
			height: 1,
			board: [],
		},
	],
	start: {
		time: 720,
		currentSpaceUid: "start",
		initialSpaceUids: [
			"start",
		],
	},
	items: {
		consumer: {
			...base("consumer"),
			lines: [
				{
					...constantLineConditions,
					uid: "work",
					title: "Work",
					input: [
						{
							type: "units",
							query: {
								selector: {
									type: "item",
									itemUid: "payer",
								},
								distance: "close",
							},
							units: {
								from: "target",
								cost: 1,
							},
						},
					],
				},
			],
			production: {
				maxQueueSize: 1,
				lines: [
					{
						uid: "work",
						lineUid: "work",
						runtimeMs: 5000,
						default: false,
						ui: "default",
						show: "condition:always",
						hide: "condition:never",
					},
				],
			},
		},
		payer: {
			...base("payer"),
			lines: [
				{
					...constantLineConditions,
					uid: "storage",
					title: "Storage",
					input: [
						{
							type: "materials",
							mode: "consume",
							query: {
								selector: {
									type: "item",
									itemUid: "token",
								},
								distance: "far",
							},
							quantity: {
								min: 1,
								max: 2,
							},
						},
					],
				},
			],
			production: {
				maxQueueSize: 1,
				lines: [
					{
						uid: "storage",
						lineUid: "storage",
						runtimeMs: 5000,
						default: false,
						ui: "default",
						show: "condition:always",
						hide: "condition:never",
					},
				],
			},
			units: {
				amount: 1,
				lines: [],
			},
		},
		independent: {
			...base("independent"),
			lines: [
				{
					...constantLineConditions,
					uid: "free",
					title: "Free",
					input: [],
				},
			],
			production: {
				maxQueueSize: 1,
				lines: [
					{
						uid: "free",
						lineUid: "free",
						runtimeMs: 5000,
						default: false,
						ui: "default",
						show: "condition:always",
						hide: "condition:never",
					},
				],
			},
		},
		token: base("token"),
	},
});
export const prepareCapacityStartFx = Effect.gen(function* () {
	const diagnostics = yield* validateGameConfigFx({
		config,
		provenance: {
			items: {},
		},
	});
	expect(diagnostics.filter((d) => d.severity === "error")).toEqual([]);
	for (const [x, id] of [
		"consumer",
		"payer",
		"independent",
	].entries()) {
		yield* spawnItemFx({
			id,
			itemUid: id,
			location: {
				scope: "board",
				space: readSpaceInstanceIdFn({
					spaceUid: "start",
				}),
				position: {
					x,
					y: 0,
				},
			},
		});
	}
	for (const id of [
		"buffer:1",
		"buffer:2",
	]) {
		const item = yield* createRuntimeItemFx({
			id,
			item: config.items.token,
			location: {
				scope: "input",
				ownerItemId: "payer",
				executionUid: readLineExecutionUidFn({
					type: "production",
					uid: "storage",
				}),
				inputIndex: 0,
			},
		});
		yield* modifyRuntimeFx((runtime) =>
			Effect.succeed([
				undefined,
				{
					...runtime,
					items: [
						...runtime.items,
						item,
					],
				},
			] as const),
		);
	}
	yield* enqueueLineFx({
		ownerItemId: "consumer",
		executionUid: readLineExecutionUidFn({
			type: "production",
			uid: "work",
		}),
	});
	yield* enqueueLineFx({
		ownerItemId: "independent",
		executionUid: readLineExecutionUidFn({
			type: "production",
			uid: "free",
		}),
	});
	const before = yield* readRuntimeFx();
	expect(
		(yield* checkRuntimeFx({
			runtime: before,
		})).issues,
	).toEqual([]);
	return before;
});
