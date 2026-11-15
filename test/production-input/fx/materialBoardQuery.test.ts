import { Effect } from "effect";
import { expect, it } from "vitest";
import {
	InputTestUids as U,
	inputRuntimeTestConfig,
	sourceLocation,
} from "~test/production-input/support/inputRuntimeTestConfig";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { useGameFx } from "~test/support/useGameFx";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { resolveLineRunFx } from "~/production-job/fx/resolveLineRunFx";
import { resolveQueryMaterialInputsFn } from "~/production-input/fn/resolveQueryMaterialInputsFn";
import type { QuerySchema } from "~/item-query/schema/QuerySchema";
const remoteStockCondition = 1401;
const selector = {
	type: "item",
	itemUid: U.water,
} as const;
const configFn = (queries: readonly QuerySchema.Type[], quantity = 1) =>
	GameConfigSchema.parse({
		...inputRuntimeTestConfig,
		items: {
			...inputRuntimeTestConfig.items,
			[U.workshop]: {
				...inputRuntimeTestConfig.items[U.workshop],
				production: {
					lines: [
						{
							...inputRuntimeTestConfig.items[U.workshop].production!.lines[0],
							uid: U.build,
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
		itemUid: U.workshop,
		spaceUid: U.home,
		position: {
			x: 0,
			y: 0,
		},
	});
const spawnStockFx = Effect.gen(function* () {
	const owner = yield* spawnOwnerFx();
	const [close, near, far] = yield* Effect.forEach(
		[
			1,
			2,
			3,
		],
		(x) =>
			spawnItemFx({
				itemUid: U.water,
				spaceUid: U.home,
				position: sourceLocation(x, owner.location.space).position,
			}),
	);
	const remote = yield* spawnItemFx({
		itemUid: U.water,
		spaceUid: U.remote,
		position: {
			x: 1,
			y: 0,
		},
	});
	return {
		owner,
		close,
		near,
		far,
		remote,
	};
});
const resolveFx = (ownerItemId: number) =>
	Effect.gen(function* () {
		const runtime = yield* readRuntimeFx();
		const owner = runtime.items.find(({ id }) => id === ownerItemId);
		if (owner === undefined) return yield* Effect.die(new Error("Expected Board owner."));
		return resolveQueryMaterialInputsFn({
			ownerItemId,
			inputs: owner.item.production!.lines[0].input,
			origin: owner.location,
			runtime,
		});
	});
it("excludes its own identity even when Any reach and the selector include its definition", () => {
	Effect.runSync(
		Effect.gen(function* () {
			const owner = yield* spawnOwnerFx();
			expect((yield* resolveFx(owner.id))[0].resolution).toMatchObject({
				ready: false,
				availableQuantity: 0,
			});
			const other = yield* spawnItemFx({
				itemUid: U.workshop,
				spaceUid: U.home,
				position: {
					x: 1,
					y: 0,
				},
			});
			const before = yield* readRuntimeFx();
			expect((yield* resolveFx(owner.id))[0].plan).toMatchObject({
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
							itemUid: U.workshop,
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
			const owner = yield* spawnOwnerFx();
			yield* spawnItemFx({
				itemUid: U.water,
				spaceUid: U.remote,
				position: {
					x: 1,
					y: 0,
				},
			});
			expect((yield* resolveFx(owner.id))[0].resolution).toMatchObject({
				ready: false,
				availableQuantity: 0,
			});
			const [, diagonal] = yield* Effect.forEach(
				[
					{
						x: 2,
						y: 0,
					},
					{
						x: 1,
						y: 1,
					},
				],
				(position) =>
					spawnItemFx({
						itemUid: U.water,
						spaceUid: U.home,
						position,
					}),
			);
			expect((yield* resolveFx(owner.id))[0].plan).toMatchObject({
				item: [
					{
						itemId: diagonal.id,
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
			[U.workshop]: {
				...base.items[U.workshop],
				conditions: [
					{
						uid: remoteStockCondition,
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
					...base.items[U.workshop].production!,
					lines: base.items[U.workshop].production!.lines.map((line) => ({
						...line,
						available: remoteStockCondition,
					})),
				},
			},
		},
	});
	Effect.runSync(
		Effect.gen(function* () {
			const owner = yield* spawnOwnerFx();
			yield* spawnItemFx({
				itemUid: U.water,
				spaceUid: U.remote,
				position: {
					x: 1,
					y: 0,
				},
			});
			const run = yield* resolveLineRunFx({
				ownerItemId: owner.id,
				productionUid: U.build,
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
			const stock = yield* spawnStockFx;
			expect((yield* resolveFx(stock.owner.id))[0].resolution).toMatchObject({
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
			const stock = yield* spawnStockFx;
			const secondNear = yield* spawnItemFx({
				itemUid: U.water,
				spaceUid: U.home,
				position: {
					x: 2,
					y: 1,
				},
			});
			const resolved = yield* resolveFx(stock.owner.id);
			expect(resolved.map(({ resolution }) => resolution.availableQuantity)).toEqual([
				1,
				1,
				1,
				0,
			]);
			const ids = resolved.flatMap(
				({ plan }) => plan?.item.map(({ itemId }) => itemId) ?? [],
			);
			expect(new Set(ids).size).toBe(ids.length);
			expect(ids).toEqual([
				stock.near.id,
				stock.close.id,
				secondNear.id,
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
			const owner = yield* spawnOwnerFx();
			const close = yield* spawnItemFx({
				itemUid: U.water,
				spaceUid: U.home,
				position: {
					x: 1,
					y: 0,
				},
			});
			const far = yield* spawnItemFx({
				itemUid: U.water,
				spaceUid: U.home,
				position: {
					x: 3,
					y: 0,
				},
			});
			const resolved = yield* resolveFx(owner.id);
			expect(resolved.map(({ resolution }) => resolution.ready)).toEqual([
				true,
				true,
			]);
			expect(resolved.map(({ plan }) => plan?.item ?? [])).toEqual([
				[
					{
						itemId: far.id,
					},
				],
				[
					{
						itemId: close.id,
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
