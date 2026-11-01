import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";
import {
	constantConditions,
	constantLineConditions,
} from "~test/condition/support/constantConditions";
import { createTestMaterial } from "~test/artwork-material/support/createTestMaterial";
import { Effect, Result } from "effect";
import { describe, expect, it } from "vitest";

import { useGameFx } from "~test/support/useGameFx";
import { readRuntimeItemPrimaryActionFx } from "~/item-interaction/fx/readRuntimeItemPrimaryActionFx";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { enqueueDefaultLineFx } from "~/production-job/fx/enqueueDefaultLineFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { startFx } from "~/game-start/fx/startFx";

const config = GameConfigSchema.parse({
	materials: [
		"artwork:producer",
		"artwork:resource",
	].map((uid) => createTestMaterial(uid, uid)),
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
		id: "game:item-primary-action",
		title: "Item primary action",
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
			board: [
				{
					itemUid: "producer",
					x: 0,
					y: 0,
				},
				{
					itemUid: "resource",
					x: 1,
					y: 0,
				},
			],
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
		producer: {
			...constantConditions,
			uid: "producer",
			title: "Producer",
			ui: "simple-production",
			trigger: "default-production",
			progress: "default",
			description: "Produces resources.",
			artwork: {
				scale: 0.8,
				materialUid: "artwork:producer",
			},
			lines: [
				{
					...constantLineConditions,
					uid: "line:produce",
					title: "Produce",
					description: "Produce one resource.",
					input: [],
				},
			],
			production: {
				maxQueueSize: 1,
				lines: [
					{
						uid: "line:produce",
						lineUid: "line:produce",
						runtimeMs: 1_000,
						default: true,
						ui: "default",
						show: "condition:always",
						hide: "condition:never",
					},
				],
			},
		},
		resource: {
			ui: "simple-production",
			trigger: "open",
			...constantConditions,
			uid: "resource",
			progress: "default",
			title: "Resource",
			description: "One resource.",
			artwork: {
				scale: 0.8,
				materialUid: "artwork:resource",
			},
			lines: [],
		},
	},
});

describe("readRuntimeItemPrimaryActionFx", () => {
	it("admits default production only when the Common item has lines", () => {
		const item = config.items.producer;
		if (item === undefined) throw new Error("Expected Common fixture.");
		for (const active of [
			false,
			true,
		]) {
			const result = Effect.runSync(
				Effect.gen(function* () {
					const started = yield* startFx();
					const owner = started.items.find(({ item }) => item.uid === "producer");
					if (owner === undefined) throw new Error("Missing Common owner.");
					const action = yield* readRuntimeItemPrimaryActionFx({
						item: owner,
						runtime: started,
					});
					const admission = yield* Effect.result(
						enqueueDefaultLineFx({
							ownerItemId: owner.id,
						}),
					);
					return {
						action,
						admission,
						before: started,
						after: yield* readRuntimeFx(),
					};
				}).pipe(
					useGameFx({
						config: GameConfigSchema.parse({
							...config,
							items: {
								...config.items,
								producer: {
									...constantConditions,
									...item,
									lines: active ? item.lines : [],
								},
							},
						}),
					}),
				),
			);
			if (active) {
				expect(result.action).toEqual({
					kind: "enqueue-default-line",
					executionUid: readItemLineUseUidFn({
						type: "production",
						uid: "line:produce",
					}),
					canEnqueue: true,
					queue: {
						available: true,
						capacity: 1,
						used: 0,
					},
				});
				expect(Result.isSuccess(result.admission)).toBe(true);
				expect(result.after.jobQueue).toHaveLength(1);
			} else {
				expect(result.action).toEqual({
					kind: "none",
				});
				expect(Result.isFailure(result.admission)).toBe(true);
				if (Result.isFailure(result.admission))
					expect(result.admission.failure).toMatchObject({
						_tag: "DefaultLineQueueUnavailableError",
					});
				expect(result.after).toEqual(result.before);
			}
		}
	});
});
