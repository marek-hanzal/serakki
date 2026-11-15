import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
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
import { ConditionSchema } from "~/condition/schema/ConditionSchema";
import type { RuleSchema } from "~/rule/schema/RuleSchema";
import type { z } from "zod";

const Uids = {
	source: 101,
	tree: 102,
	home: 201,
	atmosphere: 301,
	sourceArtwork: 401,
	treeArtwork: 402,
	hero: 403,
	sourceMaterial: 501,
	treeMaterial: 502,
	query: 1001,
	queryGroup: 1002,
} as const;

const config = GameConfigSchema.parse({
	groups: [],
	counters: [],
	materials: [
		createTestMaterial(Uids.sourceMaterial, Uids.sourceArtwork),
		createTestMaterial(Uids.treeMaterial, Uids.treeArtwork),
	],
	atmospheres: [
		{
			lighting: {
				shadowCapacity: 1,
				phases: [],
			},
			uid: Uids.atmosphere,
			title: "Default",
		},
	],
	cursors: {},
	resources: {
		hero: Uids.hero,
	},
	meta: {
		id: "game:condition-query-test",
		title: "Condition query test",
		defaultSpaceSize: {
			width: 10,
			height: 10,
		},
	},
	start: {
		time: 720,
		currentSpaceUid: Uids.home,
		initialSpaceUids: [
			Uids.home,
		],
	},
	items: {
		[Uids.source]: {
			ui: "detail",
			trigger: "open",

			uid: Uids.source,
			title: "Source",
			description: "A query origin.",
			artwork: {
				scale: 0.8,
				materialUid: Uids.sourceMaterial,
			},
		},
		[Uids.tree]: {
			ui: "detail",
			trigger: "open",

			uid: Uids.tree,
			title: "Tree",
			description: "A living tree.",
			artwork: {
				scale: 0.8,
				materialUid: Uids.treeMaterial,
			},
		},
	},
	spaces: [
		{
			uid: Uids.home,
			title: "Home",
			width: 10,
			height: 10,
			atmosphereUid: Uids.atmosphere,
			board: [],
		},
	],
});

const evaluateQueryFx = ({
	origin,
	rule,
}: {
	readonly origin: BoardLocationSchema.Type;
	readonly rule: z.input<RuleSchema>;
}) =>
	evaluateConditionFx({
		origin,
		conditionUid: Uids.query,
		definitions: {
			uid: Uids.source,
			conditions: [
				{
					uid: Uids.query,
					title: "Query",
					root: ConditionSchema.shape.root.parse({
						type: "group" as const,
						operator: "and" as const,
						uid: Uids.queryGroup,
						title: "Query",
						children: [
							rule,
						],
						not: false,
					}),
				},
			],
		},
	}).pipe(Effect.map(({ active }) => active));

it("evaluates exists, exact count, and inclusive range over matching identities", () => {
	const result = Effect.runSync(
		Effect.gen(function* () {
			yield* startFx();
			const space = (yield* readRuntimeFx()).currentSpace;
			const origin = yield* spawnItemFx({
				itemUid: Uids.source,
				spaceUid: Uids.home,
				position: {
					x: 5,
					y: 5,
				},
			});
			yield* spawnItemFx({
				itemUid: Uids.tree,
				spaceUid: Uids.home,
				position: {
					x: 6,
					y: 5,
				},
			});
			yield* spawnItemFx({
				itemUid: Uids.tree,
				spaceUid: Uids.home,
				position: {
					x: 7,
					y: 5,
				},
			});
			yield* spawnItemFx({
				itemUid: Uids.tree,
				spaceUid: Uids.home,
				position: {
					x: 0,
					y: 0,
				},
			});
			const exists = yield* evaluateQueryFx({
				origin: {
					space: space,
					position: origin.location.position,
				},
				rule: {
					query: {
						distance: "far" as const,
						selector: {
							itemUid: Uids.tree,
							type: "item",
						},
					},
					type: "range",
					min: 1,
				},
			});
			const count = yield* evaluateQueryFx({
				origin: {
					space: space,
					position: origin.location.position,
				},
				rule: {
					min: 3,
					max: 3,
					query: {
						distance: "far" as const,
						selector: {
							itemUid: Uids.tree,
							type: "item",
						},
					},
					type: "range",
				},
			});
			const range = yield* evaluateQueryFx({
				origin: {
					space: space,
					position: origin.location.position,
				},
				rule: {
					max: 1,
					min: 1,
					query: {
						distance: "close",
						selector: {
							itemUid: Uids.tree,
							type: "item",
						},
					},
					type: "range",
				},
			});
			const rejected = yield* evaluateQueryFx({
				origin: {
					space: space,
					position: origin.location.position,
				},
				rule: {
					min: 4,
					max: 4,
					query: {
						distance: "far" as const,
						selector: {
							itemUid: Uids.tree,
							type: "item",
						},
					},
					type: "range",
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
					itemUid: Uids.tree,
				},
			},
			...bounds,
		});
		const result = Effect.runSync(
			Effect.gen(function* () {
				yield* startFx();
				const space = (yield* readRuntimeFx()).currentSpace;
				for (let index = 0; index < quantity; index++) {
					yield* spawnItemFx({
						itemUid: Uids.tree,
						spaceUid: Uids.home,
						position: {
							x: index,
							y: 0,
						},
					});
				}
				return yield* evaluateQueryFx({
					origin: {
						space: space,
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
