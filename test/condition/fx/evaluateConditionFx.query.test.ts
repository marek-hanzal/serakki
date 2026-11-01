import { constantConditions } from "~test/condition/support/constantConditions";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { createTestMaterial } from "~test/artwork-material/support/createTestMaterial";
import { Effect } from "effect";
import { expect, it } from "vitest";

import { useGameFx } from "~test/support/useGameFx";
import { startFx } from "~/game-start/fx/startFx";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
import { RangeSchema } from "~/production-condition/schema/RangeSchema";
import { evaluateConditionFx } from "~/condition/fx/evaluateConditionFx";
import { RuleSetSchema } from "~/ruleset/schema/RuleSetSchema";
import type { RuleSchema } from "~/rule/schema/RuleSchema";
import type { z } from "zod";

const config = GameConfigSchema.parse({
	materials: [
		"artwork:source",
		"artwork:tree",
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
		id: "game:condition-query-test",
		title: "Condition query test",
		board: {
			width: 10,
			height: 10,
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
		source: {
			ui: "simple-production",
			trigger: "open",
			...constantConditions,
			uid: "source",
			progress: "default",
			title: "Source",
			description: "A query origin.",
			artwork: {
				scale: 0.8,
				materialUid: "artwork:source",
			},
			lines: [],
		},
		tree: {
			ui: "simple-production",
			trigger: "open",
			...constantConditions,
			uid: "tree",
			progress: "default",
			title: "Tree",
			description: "A living tree.",
			artwork: {
				scale: 0.8,
				materialUid: "artwork:tree",
			},
			lines: [],
		},
	},
	spaces: [
		{
			uid: "home",
			title: "home",
			width: 10,
			height: 10,
			atmosphereUid: "atmosphere:default",
			board: [],
		},
	],
});

const placeItemFx = ({
	id,
	itemUid,
	location,
}: {
	id: string;
	itemUid: "source" | "tree";
	location: BoardLocationSchema.Type;
}) => {
	return spawnItemFx({
		id,
		itemUid,
		location,
	});
};

const evaluateQueryFx = ({
	origin,
	rule,
}: {
	readonly origin: BoardLocationSchema.Type;
	readonly rule: z.input<RuleSchema>;
}) =>
	evaluateConditionFx({
		origin,
		conditionUid: "query",
		definitions: {
			uid: "source",
			ruleSets: [
				RuleSetSchema.parse({
					uid: "query",
					title: "Query",
					rules: [
						rule,
					],
				}),
			],
			conditions: [
				{
					uid: "query",
					title: "Query",
					ruleSets: [
						{
							ruleSetUid: "query",
							not: false,
						},
					],
				},
			],
		},
	}).pipe(Effect.map(({ active }) => active));

it("evaluates exists, exact count, and inclusive range over matching identities", () => {
	const result = Effect.runSync(
		Effect.gen(function* () {
			yield* startFx();
			const origin = yield* placeItemFx({
				id: "origin",
				itemUid: "source",

				location: {
					scope: "board",
					space: readSpaceInstanceIdFn({
						spaceUid: "home",
					}),
					position: {
						x: 5,
						y: 5,
					},
				},
			});
			yield* placeItemFx({
				id: "board-close",
				itemUid: "tree",

				location: {
					scope: "board",
					space: readSpaceInstanceIdFn({
						spaceUid: "home",
					}),
					position: {
						x: 6,
						y: 5,
					},
				},
			});
			yield* placeItemFx({
				id: "board-near",
				itemUid: "tree",

				location: {
					scope: "board",
					space: readSpaceInstanceIdFn({
						spaceUid: "home",
					}),
					position: {
						x: 7,
						y: 5,
					},
				},
			});
			yield* placeItemFx({
				id: "board-far",
				itemUid: "tree",

				location: {
					scope: "board" as const,
					space: readSpaceInstanceIdFn({
						spaceUid: "home",
					}),
					position: {
						x: 0,
						y: 0,
					},
				},
			});
			const exists = yield* evaluateQueryFx({
				origin: {
					scope: "board",
					space: readSpaceInstanceIdFn({
						spaceUid: "home",
					}),
					position: origin.location.position,
				},
				rule: {
					query: {
						distance: "far" as const,
						selector: {
							itemUid: "tree",
							type: "item",
						},
					},
					type: "exists",
				},
			});
			const count = yield* evaluateQueryFx({
				origin: {
					scope: "board",
					space: readSpaceInstanceIdFn({
						spaceUid: "home",
					}),
					position: origin.location.position,
				},
				rule: {
					count: 3,
					query: {
						distance: "far" as const,
						selector: {
							itemUid: "tree",
							type: "item",
						},
					},
					type: "count",
				},
			});
			const range = yield* evaluateQueryFx({
				origin: {
					scope: "board",
					space: readSpaceInstanceIdFn({
						spaceUid: "home",
					}),
					position: origin.location.position,
				},
				rule: {
					max: 1,
					min: 1,
					query: {
						distance: "close",
						selector: {
							itemUid: "tree",
							type: "item",
						},
					},
					type: "range",
				},
			});
			const rejected = yield* evaluateQueryFx({
				origin: {
					scope: "board",
					space: readSpaceInstanceIdFn({
						spaceUid: "home",
					}),
					position: origin.location.position,
				},
				rule: {
					count: 4,
					query: {
						distance: "far" as const,
						selector: {
							itemUid: "tree",
							type: "item",
						},
					},
					type: "count",
				},
			});

			return {
				count,
				exists,
				range,
				rejected,
			};
		}).pipe(
			useGameFx({
				config,
			}),
		),
	);

	expect(result).toEqual({
		count: true,
		exists: true,
		range: true,
		rejected: false,
	});
});

it.each([
	{
		quantity: 0,
		bounds: {
			max: 0,
		},
		accepted: true,
	},
	{
		quantity: 1,
		bounds: {
			max: 0,
		},
		accepted: false,
	},
	{
		quantity: 0,
		bounds: {
			min: 0,
		},
		accepted: true,
	},
	{
		quantity: 1,
		bounds: {
			min: 2,
		},
		accepted: false,
	},
	{
		quantity: 2,
		bounds: {
			min: 2,
		},
		accepted: true,
	},
	{
		quantity: 7,
		bounds: {
			min: 2,
		},
		accepted: true,
	},
	{
		quantity: 2,
		bounds: {
			max: 2,
		},
		accepted: true,
	},
	{
		quantity: 3,
		bounds: {
			max: 2,
		},
		accepted: false,
	},
])(
	"evaluates one-sided count bounds inclusively at $quantity matching items with $bounds",
	({ quantity, bounds, accepted }) => {
		const rule = RangeSchema.parse({
			type: "range",
			query: {
				distance: "far",
				selector: {
					type: "item",
					itemUid: "tree",
				},
			},
			...bounds,
		});
		const result = Effect.runSync(
			Effect.gen(function* () {
				yield* startFx();
				for (let index = 0; index < quantity; index++) {
					yield* placeItemFx({
						id: `tree-${index}`,
						itemUid: "tree",
						location: {
							scope: "board",
							space: readSpaceInstanceIdFn({
								spaceUid: "home",
							}),
							position: {
								x: index,
								y: 0,
							},
						},
					});
				}
				return yield* evaluateQueryFx({
					origin: {
						scope: "board",
						space: readSpaceInstanceIdFn({
							spaceUid: "home",
						}),
						position: {
							x: 5,
							y: 5,
						},
					},
					rule,
				});
			}).pipe(
				useGameFx({
					config,
				}),
			),
		);
		expect(result).toBe(accepted);
	},
);
