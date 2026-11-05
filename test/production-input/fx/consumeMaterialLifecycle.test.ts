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
import { bufferInputMaterialForTestFx } from "~test/support/bufferInputMaterialForTestFx";
import { startLineFx } from "~test/production-job/support/startLineTestFx";
import { setLineSelectionFx } from "~/production-job/fx/setLineSelectionFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { advanceRuntimeElapsedFx } from "~/game-tick/fx/advanceRuntimeElapsedFx";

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

const materialInput = (itemId: string) => ({
	type: "materials" as const,
	query: {
		distance: "far" as const,
		selector: {
			type: "item" as const,
			itemUid: itemId,
		},
	},
	quantity: 1,
	mode: "consume" as const,
});

const line = (id: string, itemId: string, outputItemId?: string) => ({
	...constantLineConditions,
	uid: id,
	title: id,
	description: id,
	input: [
		materialInput(itemId),
	] as const,
	outcome:
		outputItemId === undefined
			? undefined
			: {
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
											itemUid: outputItemId,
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
				},
});

const config = GameConfigSchema.parse({
	materials: [
		"producer:converter",
		"producer:inner",
		"producer:middle",
		"item:payload",
		"item:product",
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
		id: "game:consume-material-lifecycle",
		title: "Consume material lifecycle",
		board: {
			width: 6,
			height: 2,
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
		"producer:converter": {
			...constantConditions,
			...base("producer:converter"),
			lines: [
				line("line:converter:run", "producer:inner", "item:product"),
			],
			production: {
				maxQueueSize: 1,
				lines: [
					{
						uid: "line:converter:run",
						lineUid: "line:converter:run",
						runtimeMs: 200,
						default: false,
						ui: "default",
						show: "condition:always",
						hide: "condition:never",
					},
				],
			},
		},
		"producer:inner": {
			...constantConditions,
			...base("producer:inner"),
			lines: [
				line("line:inner:load", "producer:middle"),
			],
			production: {
				maxQueueSize: 1,
				lines: [
					{
						uid: "line:inner:load",
						lineUid: "line:inner:load",
						runtimeMs: 200,
						default: false,
						ui: "default",
						show: "condition:always",
						hide: "condition:never",
					},
				],
			},
		},
		"producer:middle": {
			...constantConditions,
			...base("producer:middle"),
			lines: [
				line("line:middle:load", "item:payload"),
			],
			production: {
				maxQueueSize: 1,
				lines: [
					{
						uid: "line:middle:load",
						lineUid: "line:middle:load",
						runtimeMs: 200,
						default: false,
						ui: "default",
						show: "condition:always",
						hide: "condition:never",
					},
				],
			},
		},
		"item:payload": {
			...constantConditions,
			...base("item:payload"),
			lines: [],
		},
		"item:product": {
			...constantConditions,
			...base("item:product"),
			lines: [],
		},
	},
	spaces: [
		{
			uid: "home",
			title: "home",
			width: 6,
			height: 2,
			atmosphereUid: "atmosphere:default",
			board: [],
		},
	],
});

const board = (x: number) => ({
	scope: "board" as const,
	space: readSpaceInstanceIdFn({
		spaceUid: "home",
	}),
	position: {
		x,
		y: 0,
	},
});

const prepareNestedConsumeFx = Effect.fn("prepareNestedConsumeFx")(function* () {
	const converter = yield* spawnItemFx({
		id: "runtime:converter",
		itemUid: "producer:converter",
		location: board(0),
	});
	const inner = yield* spawnItemFx({
		id: "runtime:inner",
		itemUid: "producer:inner",
		location: board(1),
	});
	const middle = yield* spawnItemFx({
		id: "runtime:middle",
		itemUid: "producer:middle",
		location: board(2),
	});
	const payload = yield* spawnItemFx({
		id: "runtime:payload",
		itemUid: "item:payload",
		location: board(3),
	});

	yield* setLineSelectionFx({
		selection: "default",
		ownerItemId: inner.id,
		productionUid: "line:inner:load",
	});
	yield* bufferInputMaterialForTestFx({
		ownerItemId: middle.id,
		executionUid: readItemLineUseUidFn({
			type: "production",
			uid: "line:middle:load",
		}),
		inputIndex: 0,
		sourceItemId: payload.id,
		sourceItemRevision: payload.revision,
	});
	yield* bufferInputMaterialForTestFx({
		ownerItemId: inner.id,
		executionUid: readItemLineUseUidFn({
			type: "production",
			uid: "line:inner:load",
		}),
		inputIndex: 0,
		sourceItemId: middle.id,
		sourceItemRevision: middle.revision,
	});
	yield* bufferInputMaterialForTestFx({
		ownerItemId: converter.id,
		executionUid: readItemLineUseUidFn({
			type: "production",
			uid: "line:converter:run",
		}),
		inputIndex: 0,
		sourceItemId: inner.id,
		sourceItemRevision: inner.revision,
	});

	return converter;
});

describe("consume material lifecycle", () => {
	it("keeps the root until completion but destroys its entire owned subtree at start", () => {
		const result = Effect.runSync(
			Effect.gen(function* () {
				const converter = yield* prepareNestedConsumeFx();
				const stored = yield* readRuntimeFx();
				const started = yield* startLineFx({
					ownerItemId: converter.id,
					executionUid: readItemLineUseUidFn({
						type: "production",
						uid: "line:converter:run",
					}),
				});
				if (started.type !== "started") {
					return yield* Effect.die(new Error("Expected the converter job to start."));
				}
				const running = yield* readRuntimeFx();
				yield* advanceRuntimeElapsedFx({
					elapsedMs: 200,
				});
				const completed = yield* readRuntimeFx();

				return {
					completed,
					jobId: started.job.id,
					running,
					stored,
				};
			}).pipe(
				useGameFx({
					config,
				}),
			),
		);

		expect(result.stored.items.map((item) => item.id)).toEqual(
			expect.arrayContaining([
				"runtime:inner",
				"runtime:middle",
				"runtime:payload",
			]),
		);
		expect(result.running.items.find((item) => item.id === "runtime:inner")?.location).toEqual({
			scope: "job",
			jobId: result.jobId,
			inputIndex: 0,
		});
		expect(result.running.items.some((item) => item.id === "runtime:middle")).toBe(false);
		expect(result.running.items.some((item) => item.id === "runtime:payload")).toBe(false);
		expect(result.running.defaultProductionByOwnerItemId?.["runtime:inner"]).toBeUndefined();
		expect(result.completed.items.some((item) => item.id === "runtime:inner")).toBe(false);
		expect(
			result.completed.items.filter((item) => item.item.uid === "item:product"),
		).toHaveLength(1);
	});
});
