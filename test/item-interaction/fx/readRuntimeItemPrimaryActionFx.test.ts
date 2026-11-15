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

const U = {
	producer: 11,
	resource: 12,
	start: 21,
	atmosphere: 31,
	hero: 41,
	producerArtwork: 51,
	resourceArtwork: 52,
	producerMaterial: 61,
	resourceMaterial: 62,
	line: 101,
} as const;

const config = GameConfigSchema.parse({
	groups: [],
	counters: [],
	materials: [
		createTestMaterial(U.producerMaterial, U.producerArtwork, "artwork:producer"),
		createTestMaterial(U.resourceMaterial, U.resourceArtwork, "artwork:resource"),
	],
	atmospheres: [
		{
			lighting: {
				shadowCapacity: 1,
				phases: [],
			},
			uid: U.atmosphere,
			title: "Default",
		},
	],
	cursors: {},
	resources: {
		hero: U.hero,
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
			atmosphereUid: U.atmosphere,
			uid: U.start,
			title: "Start",
			width: 3,
			height: 1,
			board: [
				{
					itemUid: U.producer,
					x: 0,
					y: 0,
				},
				{
					itemUid: U.resource,
					x: 1,
					y: 0,
				},
			],
		},
	],
	start: {
		time: 720,
		currentSpaceUid: U.start,
		initialSpaceUids: [
			U.start,
		],
	},
	items: {
		[U.producer]: {
			...timeConditions({
				daytime: 1001,
				daytimeRuleSet: 1002,
				nighttime: 1003,
				nighttimeRuleSet: 1004,
			}),
			uid: U.producer,
			title: "Producer",
			ui: "action",
			trigger: "action",
			description: "Produces resources.",
			artwork: {
				scale: 0.8,
				materialUid: U.producerMaterial,
			},

			production: {
				lines: [
					{
						uid: U.line,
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
		[U.resource]: {
			ui: "detail",
			trigger: "open",
			...timeConditions({
				daytime: 1011,
				daytimeRuleSet: 1012,
				nighttime: 1013,
				nighttimeRuleSet: 1014,
			}),
			uid: U.resource,
			title: "Resource",
			description: "One resource.",
			artwork: {
				scale: 0.8,
				materialUid: U.resourceMaterial,
			},
		},
	},
});

describe("readRuntimeItemPrimaryActionFx", () => {
	it("admits the sole Action recipe and leaves a non-producing Item unchanged", () => {
		const item = config.items[U.producer];
		if (item === undefined) throw new Error("Expected Common fixture.");
		for (const active of [
			false,
			true,
		]) {
			const result = Effect.runSync(
				Effect.gen(function* () {
					const started = yield* startFx();
					const owner = started.items.find(({ item }) => item.uid === U.producer);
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
								[U.producer]: {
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
				expect(result.after.jobs[0]?.productionUid).toBe(U.line);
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
