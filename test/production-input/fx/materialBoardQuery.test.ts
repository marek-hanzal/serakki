import { Effect } from "effect";
import { expect, it } from "vitest";
import {
	inputRuntimeTestConfig,
	sourceLocation,
	workshopLocation,
} from "~test/production-input/support/inputRuntimeTestConfig";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { useGameFx } from "~test/support/useGameFx";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { resolveLineRunFx } from "~/production-job/fx/resolveLineRunFx";
import { resolveLineInputsFx } from "~/production-input/fx/resolveLineInputsFx";
import type { QuerySchema } from "~/item-query/schema/QuerySchema";

const target = {
	ownerItemId: "owner",
	productionUid: "build",
};
const selector = {
	type: "item",
	itemUid: "water",
} as const;
const configFn = (queries: readonly QuerySchema.Type[], quantity = 1) =>
	GameConfigSchema.parse({
		...inputRuntimeTestConfig,
		items: {
			...inputRuntimeTestConfig.items,
			workshop: {
				...inputRuntimeTestConfig.items.workshop,
				production: {
					lines: [
						{
							...inputRuntimeTestConfig.items.workshop.production!.lines[0],
							uid: "build",
							input: queries.map((query) => ({
								type: "materials",
								quantity,
								query,
							})),
						},
					],
				},
			},
		},
	});
const spawnOwnerFx = () =>
	spawnItemFx({
		id: "owner",
		itemUid: "workshop",
		location: workshopLocation,
	});
const spawnStockFx = Effect.gen(function* () {
	yield* spawnOwnerFx();
	for (const [index, id] of [
		"close",
		"near",
		"far",
	].entries())
		yield* spawnItemFx({
			id,
			itemUid: "water",
			location: sourceLocation(index + 1),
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
});
const resolveFx = Effect.gen(function* () {
	const runtime = yield* readRuntimeFx();
	const owner = runtime.items.find(({ id }) => id === target.ownerItemId);
	if (owner === undefined) return yield* Effect.die(new Error("Expected Board owner."));
	return yield* resolveLineInputsFx({
		...target,
		inputs: owner.item.production!.lines[0].input,
		origin: owner.location,
		runtime,
	});
});

it("excludes its own identity even when Any reach and the selector include its definition", () => {
	Effect.runSync(
		Effect.gen(function* () {
			yield* spawnOwnerFx();
			expect((yield* resolveFx)[0].resolution).toMatchObject({
				ready: false,
				availableQuantity: 0,
			});
			const other = yield* spawnItemFx({
				id: "other",
				itemUid: "workshop",
				location: sourceLocation(1),
			});
			const before = yield* readRuntimeFx();
			expect((yield* resolveFx)[0].plan).toMatchObject({
				item: [
					{
						itemId: other.id,
					},
				],
			});
			expect(yield* readRuntimeFx()).toBe(before);
		}).pipe(
			useGameFx({
				config: configFn([
					{
						distance: "any",
						selector: {
							type: "item",
							itemUid: "workshop",
						},
					},
				]),
			}),
		),
	);
});

it("selects the closest Board material including diagonals without admitting remote stock", () => {
	Effect.runSync(
		Effect.gen(function* () {
			yield* spawnOwnerFx();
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
			expect((yield* resolveFx)[0].resolution).toMatchObject({
				ready: false,
				availableQuantity: 0,
			});
			for (const [id, position] of [
				[
					"axis:far",
					{
						x: 2,
						y: 0,
					},
				],
				[
					"diagonal:close",
					{
						x: 1,
						y: 1,
					},
				],
			] as const)
				yield* spawnItemFx({
					id,
					itemUid: "water",
					location: {
						...workshopLocation,
						position,
					},
				});
			expect((yield* resolveFx)[0].plan).toMatchObject({
				type: "materials",
				item: [
					{
						itemId: "diagonal:close",
					},
				],
			});
		}).pipe(
			useGameFx({
				config: configFn([
					{
						distance: "far",
						selector,
					},
				]),
			}),
		),
	);
});

it("allows a Spaces Condition to observe remote stock without admitting it as material", () => {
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
				...base.items.workshop,
				conditions: [
					{
						uid: "remote-stock",
						title: "Remote stock",
						root: {
							type: "range",
							min: 1,
							query: {
								distance: "spaces",
								selector,
							},
						},
					},
				],
				production: {
					...base.items.workshop.production!,
					lines: base.items.workshop.production!.lines.map((line) => ({
						...line,
						available: "remote-stock",
					})),
				},
			},
		},
	});
	Effect.runSync(
		Effect.gen(function* () {
			yield* spawnOwnerFx();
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
			expect(run.availability.active).toBe(true);
			expect(run.ready).toBe(false);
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
		2,
	],
	[
		{
			distance: "far",
			selector,
		},
		3,
	],
] satisfies [
	QuerySchema.Type,
	number,
][])("uses authored reach %j in Board availability", (query, expected) => {
	Effect.runSync(
		Effect.gen(function* () {
			yield* spawnStockFx;
			expect((yield* resolveFx)[0].resolution).toMatchObject({
				availableQuantity: expected,
				ready: false,
			});
		}).pipe(
			useGameFx({
				config: configFn(
					[
						query,
					],
					20,
				),
			}),
		),
	);
});

it("allocates same-definition identities by each slot's reach without double spending shared stock", () => {
	Effect.runSync(
		Effect.gen(function* () {
			yield* spawnStockFx;
			yield* spawnItemFx({
				id: "near:second",
				itemUid: "water",
				location: {
					...sourceLocation(2),
					position: {
						x: 2,
						y: 1,
					},
				},
			});
			const resolved = yield* resolveFx;
			expect(
				resolved.map(({ resolution }) =>
					resolution.type === "materials" ? resolution.availableQuantity : undefined,
				),
			).toEqual([
				1,
				1,
				1,
				0,
			]);
			const ids = resolved.flatMap(({ plan }) =>
				plan?.type === "materials" ? plan.item.map(({ itemId }) => itemId) : [],
			);
			expect(new Set(ids).size).toBe(ids.length);
			expect(ids).toEqual([
				"near",
				"close",
				"near:second",
			]);
		}).pipe(
			useGameFx({
				config: configFn([
					{
						distance: "near",
						selector,
					},
					{
						distance: "far",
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
				]),
			}),
		),
	);
});

it("reassigns a broad earlier slot instead of stealing the narrow slot's only source", () => {
	Effect.runSync(
		Effect.gen(function* () {
			yield* spawnOwnerFx();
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
			const resolved = yield* resolveFx;
			expect(resolved.map(({ resolution }) => resolution.ready)).toEqual([
				true,
				true,
			]);
			expect(
				resolved.map(({ plan }) => (plan?.type === "materials" ? plan.item : [])),
			).toEqual([
				[
					{
						itemId: "far",
					},
				],
				[
					{
						itemId: "close",
					},
				],
			]);
		}).pipe(
			useGameFx({
				config: configFn([
					{
						distance: "far",
						selector,
					},
					{
						distance: "close",
						selector,
					},
				]),
			}),
		),
	);
});
