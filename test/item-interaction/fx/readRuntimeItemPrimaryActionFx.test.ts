import { timeConditions } from "~test/condition/support/timeConditions";
import { createTestMaterial } from "~test/artwork-material/support/createTestMaterial";
import { Effect, Result } from "effect";
import { describe, expect, it } from "vitest";

import { useGameFx } from "~test/support/useGameFx";
import { readRuntimeItemPrimaryActionFx } from "~/item-interaction/fx/readRuntimeItemPrimaryActionFx";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { startActionLineFx } from "~/production-job/fx/startActionLineFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { startFx } from "~/game-start/fx/startFx";

const config = GameConfigSchema.parse({
	groups: [],
	counters: [],
	materials: [
		"artwork:producer",
		"artwork:resource",
	].map((uid) => createTestMaterial(uid, uid)),
	atmospheres: [
		{
			lighting: {
				shadowCapacity: 1,
				phases: [],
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
		defaultSpaceSize: {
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
			...timeConditions,
			uid: "producer",
			title: "Producer",
			ui: "action",
			trigger: "action",
			description: "Produces resources.",
			artwork: {
				scale: 0.8,
				materialUid: "artwork:producer",
			},

			production: {
				lines: [
					{
						uid: "line:produce",
						title: "Produce",
						description: "Produce one resource.",
						input: [],
						outcome: {
							type: "sequence",
							outcome: [],
						},
						runtimeMs: 1_000,
						ui: "default",
					},
				],
			},
		},
		resource: {
			ui: "detail",
			trigger: "open",
			...timeConditions,
			uid: "resource",
			title: "Resource",
			description: "One resource.",
			artwork: {
				scale: 0.8,
				materialUid: "artwork:resource",
			},
		},
	},
});

describe("readRuntimeItemPrimaryActionFx", () => {
	it("admits the sole Action recipe and leaves a non-producing Item unchanged", () => {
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
						startActionLineFx({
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
									...timeConditions,
									...item,
									trigger: active ? "action" : "open",
									ui: active ? "action" : "detail",
									production: active ? item.production : undefined,
								},
							},
						}),
					}),
				),
			);
			if (active) {
				expect(result.action).toEqual({
					kind: "start-action-line",
					canStart: true,
				});
				expect(Result.isSuccess(result.admission)).toBe(true);
				expect(result.after.jobs).toHaveLength(1);
				expect(result.after.jobs[0]?.productionUid).toBe("line:produce");
			} else {
				expect(result.action).toEqual({
					kind: "none",
				});
				expect(Result.isFailure(result.admission)).toBe(true);
				if (Result.isFailure(result.admission))
					expect(result.admission.failure).toMatchObject({
						_tag: "ActionLineUnavailableError",
					});
				expect(result.after).toEqual(result.before);
			}
		}
	});
});
