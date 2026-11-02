import { constantConditions } from "~test/condition/support/constantConditions";
import { readItemLineUsesFn } from "~/item-definition/fn/readItemLineUsesFn";
import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { Effect } from "effect";
import { expect, it } from "vitest";
import {
	inputRuntimeTestConfig,
	sourceLocation,
	workshopLocation,
} from "~test/production-input/support/inputRuntimeTestConfig";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { useGameFx } from "~test/support/useGameFx";
import { advanceRuntimeElapsedFx } from "~/game-tick/fx/advanceRuntimeElapsedFx";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import type { QuerySchema } from "~/item-query/schema/QuerySchema";
import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
import { planLineInputAutofillFx } from "~/production-input/fx/planLineInputAutofillFx";
import { autofillLineInputFx } from "~/production-input/fx/autofillLineInputFx";
import { readItemLineInputsFx } from "~/item-detail-read/fx/readItemLineInputsFx";
import { resolveLineRunFx } from "~/production-job/fx/resolveLineRunFx";

const target = {
	ownerItemId: "owner",
	executionUid: readItemLineUseUidFn({
		type: "production",
		uid: "build",
	}),
};
const selector = {
	type: "item",
	itemUid: "water",
} as const;
const configFn = (queries: ReadonlyArray<QuerySchema.Type>) =>
	GameConfigSchema.parse({
		...inputRuntimeTestConfig,
		items: {
			...inputRuntimeTestConfig.items,
			workshop: {
				...constantConditions,
				...inputRuntimeTestConfig.items.workshop,
				lines: [
					{
						...inputRuntimeTestConfig.items.workshop.lines[0],
						uid: "build",
						input: queries.map((query) => ({
							type: "materials",
							mode: "consume",
							quantity: {
								min: 1,
								max: 1,
							},
							query,
						})),
					},
				],
				production: {
					maxQueueSize: 1,
					lines: [
						{
							uid: "build",
							lineUid: "build",
							runtimeMs: 0,
							default: false,
							ui: "default",
							show: "condition:always",
							hide: "condition:never",
						},
					],
				},
			},
		},
	});
const locations: ReadonlyArray<
	readonly [
		string,
		BoardLocationSchema.Type,
	]
> = [
	[
		"close",
		sourceLocation(1),
	],
	[
		"near",
		sourceLocation(2),
	],
	[
		"far",
		sourceLocation(3),
	],
	[
		"remote",
		{
			...sourceLocation(1),
			space: readSpaceInstanceIdFn({
				spaceUid: "remote",
			}),
		},
	],
];
const spawnFx = Effect.gen(function* () {
	yield* spawnItemFx({
		id: "owner",
		itemUid: "workshop",
		location: workshopLocation,
	});
	for (const [id, location] of locations)
		yield* spawnItemFx({
			id,
			itemUid: "water",
			location,
		});
});

it("excludes its own identity even when Any and the material selector include the owner", () => {
	const config = configFn([
		{
			distance: "any",
			selector: {
				type: "item",
				itemUid: "workshop",
			},
		},
	]);
	Effect.runSync(
		Effect.gen(function* () {
			yield* spawnItemFx({
				id: target.ownerItemId,
				itemUid: "workshop",
				location: workshopLocation,
			});
			expect(
				yield* autofillLineInputFx({
					...target,
					inputIndex: 0,
				}),
			).toBe(0);
			yield* spawnItemFx({
				id: "other",
				itemUid: "workshop",
				location: sourceLocation(1),
			});
			expect(
				yield* autofillLineInputFx({
					...target,
					inputIndex: 0,
				}),
			).toBe(1);
			const runtime = yield* readRuntimeFx();
			expect(
				runtime.items.find((item) => item.id === target.ownerItemId)?.location.scope,
			).toBe("board");
			expect(runtime.items.find((item) => item.id === "other")?.location.scope).toBe(
				"delivery",
			);
		}).pipe(
			useGameFx({
				config,
			}),
		),
	);
});

it("keeps far autofill on the producer board even when only remote stock exists", () => {
	const config = configFn([
		{
			distance: "far" as const,
			selector,
		},
	]);
	Effect.runSync(
		Effect.gen(function* () {
			yield* spawnItemFx({
				id: "owner",
				itemUid: "workshop",
				location: workshopLocation,
			});
			yield* spawnItemFx({
				id: "remote",
				itemUid: "water",
				location: {
					...sourceLocation(1),
					space: readSpaceInstanceIdFn({
						spaceUid: "remote",
					}),
				},
			});
			expect(
				yield* autofillLineInputFx({
					...target,
					inputIndex: 0,
				}),
			).toBe(0);
			yield* advanceRuntimeElapsedFx({
				elapsedMs: 1000,
			});
			const runtime = yield* readRuntimeFx();
			expect(runtime.items.find((item) => item.id === "remote")?.location).toMatchObject({
				scope: "board",
				space: readSpaceInstanceIdFn({
					spaceUid: "remote",
				}),
			});
			expect(runtime.jobs).toEqual([]);
		}).pipe(
			useGameFx({
				config,
			}),
		),
	);
});

it("allows a Spaces rule to observe remote stock without admitting it as material", () => {
	const base = configFn([
		{
			distance: "any",
			selector,
		},
	]);
	const config = GameConfigSchema.parse({
		...base,
		items: {
			...base.items,
			workshop: {
				...constantConditions,
				...base.items.workshop,
				lines: [
					{
						...base.items.workshop.lines[0],

						enable: "condition:fixture:materialAutofillQuery:0:enable",
					},
				],
				ruleSets: [
					...constantConditions.ruleSets,
					{
						uid: "ruleset:fixture:materialAutofillQuery:0:enable",
						title: "enable gate",
						rules: [
							{
								type: "exists",
								query: {
									distance: "spaces",
									selector,
								},
								not: false,
							},
						],
					},
				],
				conditions: [
					...constantConditions.conditions,
					{
						uid: "condition:fixture:materialAutofillQuery:0:enable",
						title: "enable gate",
						ruleSets: [
							{
								ruleSetUid: "ruleset:fixture:materialAutofillQuery:0:enable",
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
			yield* spawnItemFx({
				id: target.ownerItemId,
				itemUid: "workshop",
				location: workshopLocation,
			});
			yield* spawnItemFx({
				id: "remote",
				itemUid: "water",
				location: {
					...sourceLocation(1),
					space: readSpaceInstanceIdFn({
						spaceUid: "remote",
					}),
				},
			});
			const run = yield* resolveLineRunFx({
				...target,
				runtime: yield* readRuntimeFx(),
			});
			expect(run.availability.allow.active).toBe(true);
			expect(run.ready).toBe(false);
			expect(
				yield* autofillLineInputFx({
					...target,
					inputIndex: 0,
				}),
			).toBe(0);
		}).pipe(
			useGameFx({
				config,
			}),
		),
	);
});

it.each([
	[
		{
			distance: "near-close",
			selector,
		},
		[
			"close",
			"near",
		],
	],
	[
		{
			distance: "far" as const,
			selector,
		},
		[
			"close",
			"near",
			"far",
		],
	],
] satisfies Array<
	[
		QuerySchema.Type,
		string[],
	]
>)("uses authored reach %j consistently in planning and availability", (query, expected) => {
	const config = configFn([
		query,
	]);
	// Large capacity exposes every selected source, not just the first match.
	const line = config.items.workshop.lines[0]!;
	const input = line.input[0]!;
	if (input.type !== "materials") throw new Error("Expected material");
	input.quantity = {
		min: 1,
		max: 20,
	};
	Effect.runSync(
		Effect.gen(function* () {
			yield* spawnFx;
			const runtime = yield* readRuntimeFx();
			const plan = yield* planLineInputAutofillFx({
				...target,
				runtime,
			});
			expect(plan.entry.map((entry) => entry.sourceItemId)).toEqual(expected);
			const detail = yield* readItemLineInputsFx({
				ownerItemId: "owner",
				runtime,
				line: readItemLineUsesFn({
					item: config.items.workshop!,
				})[0]!,
			});
			expect(detail[0]).toMatchObject({
				availableQuantity: expected.length,
				canAutofill: true,
			});
		}).pipe(
			useGameFx({
				config,
			}),
		),
	);
});
it("allocates same-definition instances by each slot's reach without double spending shared stock", () => {
	const queries: QuerySchema.Type[] = [
		{
			distance: "near",
			selector,
		},
		{
			distance: "far" as const,
			selector,
		},
		{
			distance: "near",
			selector,
		},
		{
			distance: "near",
			selector,
		},
	];
	Effect.runSync(
		Effect.gen(function* () {
			yield* spawnFx;
			yield* spawnItemFx({
				id: "near:second",
				itemUid: "water",
				location: {
					scope: "board",
					space: readSpaceInstanceIdFn({
						spaceUid: "home",
					}),
					position: {
						x: 2,
						y: 1,
					},
				},
			});
			const runtime = yield* readRuntimeFx();
			const plan = yield* planLineInputAutofillFx({
				...target,
				runtime,
			});
			expect(plan.entry).toEqual([
				{
					inputIndex: 0,
					sourceItemId: "near",
				},
				{
					inputIndex: 2,
					sourceItemId: "near:second",
				},
				{
					inputIndex: 1,
					sourceItemId: "close",
				},
			]);
			expect(plan.remainingMissingQuantity).toBe(1);
		}).pipe(
			useGameFx({
				config: configFn(queries),
			}),
		),
	);
});
it("excludes an in-flight identity from sibling input availability", () => {
	const query = {
		distance: "close" as const,
		selector,
	} as const;
	Effect.runSync(
		Effect.gen(function* () {
			yield* spawnFx;
			expect(
				yield* autofillLineInputFx({
					...target,
					inputIndex: 0,
				}),
			).toBe(1);
			const runtime = yield* readRuntimeFx();
			expect(runtime.items.find((item) => item.id === "close")?.location.scope).toBe(
				"delivery",
			);
			const owner = runtime.items.find((item) => item.id === target.ownerItemId)!;
			const details = yield* readItemLineInputsFx({
				ownerItemId: owner.id,
				runtime,
				line: readItemLineUsesFn({
					item: owner.item,
				})[0]!,
			});
			expect(details[1]).toMatchObject({
				availableQuantity: 0,
				canAutofill: false,
			});
			const plan = yield* planLineInputAutofillFx({
				...target,
				runtime,
			});
			expect(plan.entry).toEqual([]);
			expect(plan.materialByInputIndex.get(1)?.sourceQuantity).toBe(0);
		}).pipe(
			useGameFx({
				config: configFn([
					query,
					query,
				]),
			}),
		),
	);
});
it("fills a narrow minimum before a broad earlier slot can steal its only source", () => {
	const config = configFn([
		{
			distance: "far" as const,
			selector,
		},
		{
			distance: "close",
			selector,
		},
	]);
	Effect.runSync(
		Effect.gen(function* () {
			yield* spawnItemFx({
				id: "owner",
				itemUid: "workshop",
				location: workshopLocation,
			});
			yield* spawnItemFx({
				id: "close",
				itemUid: "water",
				location: sourceLocation(1),
			});
			yield* spawnItemFx({
				id: "far",
				itemUid: "water",
				location: sourceLocation(3),
			});
			const runtime = yield* readRuntimeFx();
			const plan = yield* planLineInputAutofillFx({
				...target,
				runtime,
			});
			expect(plan.entry).toEqual([
				{
					inputIndex: 1,
					sourceItemId: "close",
				},
				{
					inputIndex: 0,
					sourceItemId: "far",
				},
			]);
			expect(plan.remainingMissingQuantity).toBe(0);
		}).pipe(
			useGameFx({
				config,
			}),
		),
	);
});
