import { withTestSpaceEntrancesFn } from "~test/game-config/support/withTestSpaceEntrancesFn";
// long-file: 326 lines; one Board material query owner: reach, self-exclusion and slot allocation share one setup and status reader.
import { Skb3 } from "~/engine-worker/constant/Skb3";
import { expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { z } from "zod";
import {
	InputTestUids as U,
	inputRuntimeTestConfig,
} from "~test/production-input/support/inputRuntimeTestConfig";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import type { QuerySchema } from "~/item-query/schema/QuerySchema";
import { createStartedEngineFixtureFx } from "~test/engine-worker/support/createEngineFixtureFx";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
const remoteStockCondition = 1401;
const selector = {
	type: "item",
	itemUid: U.water,
} as const;
const configFn = (queries: readonly z.infer<typeof QuerySchema>[], quantity = 1) =>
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

const setupFx = Effect.fn(function* (config: ReturnType<typeof configFn>) {
	const home = config.spaces.find(({ uid }) => uid === U.home);
	if (home === undefined) throw new Error("Material fixture has no home.");
	home.board = [
		{
			itemUid: U.workshop,
			x: 0,
			y: 0,
		},
	];
	const engine = yield* createStartedEngineFixtureFx({
		config: prepareGameConfigFn(
			withTestSpaceEntrancesFn(config, [
				U.remote,
			]),
		),
	});
	const initial = engine.readCheckpointFn();
	const owner = initial.state.items.find(({ itemUid }) => itemUid === U.workshop);
	const remote = initial.state.spaces.find(
		({ ownerId, creatingDef }) => ownerId === 0 && creatingDef === U.remote,
	);
	if (owner === undefined || remote === undefined)
		throw new Error("Material fixture has no participants.");
	const statusFn = () => {
		const result = z
			.object({
				value: z.object({
					lines: z.array(
						z.object({
							enabled: z.boolean(),
							inputsReady: z.boolean(),
							inputs: z.array(
								z.object({
									availableQuantity: z.number(),
									ready: z.boolean(),
								}),
							),
						}),
					),
				}),
			})
			.parse(
				engine.binding.decodeFn(
					engine.engine.query(
						engine.binding.encodeFn({
							op: Skb3.Query["production.status"],
							payload: {
								ownerItemId: owner.id,
							},
						}),
					),
				),
			);
		const line = result.value.lines[0];
		if (line === undefined) throw new Error("Material status lost its recipe.");
		return line;
	};
	const startFn = () => engine.startLineFn(owner.id, U.build);
	/** Starts the Line and returns which of `ids` the payment consumed. */
	const consumedFn = (...ids: number[]) => {
		engine.resultFn(startFn());
		const remaining = new Set(engine.readCheckpointFn().state.items.map(({ id }) => id));
		return ids.filter((id) => !remaining.has(id));
	};
	return {
		engine,
		owner,
		remote: remote.id,
		spawnFn: engine.spawnFn,
		statusFn,
		startFn,
		consumedFn,
	};
});
it.effect(
	"excludes its own identity even when Any reach and the selector include its definition",
	() =>
		Effect.gen(function* () {
			const { engine, owner, spawnFn, statusFn, startFn, consumedFn } = yield* setupFx(
				configFn([
					{
						distance: "any",
						selector: {
							type: "item",
							itemUid: U.workshop,
						},
					},
				]),
			);
			expect(statusFn().inputs).toMatchObject([
				{
					ready: false,
					availableQuantity: 0,
				},
			]);
			const before = engine.readCheckpointFn();
			expect(startFn().outcome.kind).toBe("error");
			expect(engine.readCheckpointFn()).toEqual(before);
			const other = spawnFn(U.workshop, 1);
			expect(consumedFn(owner.id, other.id)).toEqual([
				other.id,
			]);
		}),
);
it.effect(
	"selects the closest Board material including diagonals without admitting remote stock",
	() =>
		Effect.gen(function* () {
			const { engine, remote, spawnFn, statusFn, consumedFn } = yield* setupFx(
				configFn([
					{
						distance: "far",
						selector,
					},
				]),
			);
			spawnFn(U.water, 1, 0, remote);
			expect(statusFn().inputs).toMatchObject([
				{
					ready: false,
					availableQuantity: 0,
				},
			]);
			const far = spawnFn(U.water, 2);
			const diagonal = spawnFn(U.water, 1, 1);
			expect(consumedFn(far.id, diagonal.id)).toEqual([
				diagonal.id,
			]);
			expect(engine.readCheckpointFn().state.items.some(({ id }) => id === far.id)).toBe(
				true,
			);
		}),
);
it.effect(
	"allows a Spaces Condition to observe remote stock without admitting it as material",
	() =>
		Effect.gen(function* () {
			const config = configFn([
				{
					distance: "any",
					selector,
				},
			]);
			config.items[U.workshop].conditions = [
				{
					uid: remoteStockCondition,
					title: "Remote stock",
					root: {
						type: "range",
						min: 1,
						not: false,
						query: {
							distance: "spaces",
							selector,
						},
					},
				},
			];
			config.items[U.workshop].production!.lines[0].available = remoteStockCondition;
			const { engine, remote, spawnFn, statusFn, startFn } = yield* setupFx(config);
			spawnFn(U.water, 1, 0, remote);
			expect(statusFn()).toMatchObject({
				enabled: true,
				inputsReady: false,
			});
			const before = engine.readCheckpointFn();
			expect(startFn().outcome.kind).toBe("error");
			expect(engine.readCheckpointFn()).toEqual(before);
		}),
);
it.effect.each([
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
	z.infer<typeof QuerySchema>,
	number,
][])("uses authored reach %j in Board availability", ([query, expected]) =>
	Effect.gen(function* () {
		const { remote, spawnFn, statusFn } = yield* setupFx(
			configFn(
				[
					query,
				],
				20,
			),
		);
		for (const x of [
			1,
			2,
			3,
		])
			spawnFn(U.water, x);
		spawnFn(U.water, 1, 0, remote);
		expect(statusFn().inputs).toMatchObject([
			{
				availableQuantity: expected,
				ready: false,
			},
		]);
	}),
);
it.effect(
	"allocates same-definition identities by each slot's reach without double spending shared stock",
	() =>
		Effect.gen(function* () {
			const { engine, remote, spawnFn, statusFn, startFn } = yield* setupFx(
				configFn([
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
			);
			for (const x of [
				1,
				2,
				3,
			])
				spawnFn(U.water, x);
			spawnFn(U.water, 1, 0, remote);
			spawnFn(U.water, 2, 1);
			expect(statusFn().inputs.map(({ availableQuantity }) => availableQuantity)).toEqual([
				1,
				1,
				1,
				0,
			]);
			const before = engine.readCheckpointFn();
			expect(startFn().outcome.kind).toBe("error");
			expect(engine.readCheckpointFn()).toEqual(before);
		}),
);
it.effect("reassigns a broad earlier slot instead of stealing the narrow slot's only source", () =>
	Effect.gen(function* () {
		const { spawnFn, statusFn, consumedFn } = yield* setupFx(
			configFn([
				{
					distance: "far",
					selector,
				},
				{
					distance: "close",
					selector,
				},
			]),
		);
		const close = spawnFn(U.water, 1);
		const far = spawnFn(U.water, 3);
		expect(statusFn().inputs.map(({ ready }) => ready)).toEqual([
			true,
			true,
		]);
		expect(consumedFn(close.id, far.id)).toEqual([
			close.id,
			far.id,
		]);
	}),
);
