import { Skb3 } from "~/engine-worker/constant/Skb3";
import { Effect } from "effect";
import { expect, it } from "vitest";
import { z } from "zod";
import {
	InputTestUids as U,
	inputRuntimeTestConfig,
} from "~test/production-input/support/inputRuntimeTestConfig";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import type { QuerySchema } from "~/item-query/schema/QuerySchema";
import { createEngineFixtureFx } from "~test/engine-worker/support/createEngineFixtureFx";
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
	config.start.initialSpaceUids = [
		U.home,
		U.remote,
	];
	const home = config.spaces.find(({ uid }) => uid === U.home);
	if (home === undefined) throw new Error("Material fixture has no home.");
	home.board = [
		{
			itemUid: U.workshop,
			x: 0,
			y: 0,
		},
	];
	const engine = yield* createEngineFixtureFx({
		config: prepareGameConfigFn(config),
	});
	expect(
		engine.commandFn({
			op: "game.start",
			payload: {},
		}).outcome.kind,
	).toBe("ok");
	const initial = engine.readCheckpointFn();
	const owner = initial.state.items.find(({ itemUid }) => itemUid === U.workshop);
	const remote = initial.state.spaces.find(
		({ ownerId, creatingDef }) => ownerId === 0 && creatingDef === U.remote,
	);
	if (owner === undefined || remote === undefined)
		throw new Error("Material fixture has no participants.");
	const spawnFn = (itemUid: number, x: number, y = 0, space = owner.location.space) => {
		const before = engine.readCheckpointFn().identityCursor;
		expect(
			engine.commandFn({
				op: "cheat.spawnItem",
				payload: {
					itemUid,
					origin: {
						space,
						position: {
							x,
							y,
						},
					},
				},
			}).outcome.kind,
		).toBe("ok");
		const item = engine.readCheckpointFn().state.items.find(({ id }) => id > before);
		if (item === undefined) throw new Error("Material fixture spawn lost its Item.");
		return item;
	};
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
							op: Skb3.Query["studio.productionStatus"],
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
	const startFn = () =>
		engine.commandFn({
			op: "production.start",
			payload: {
				origin: {
					kind: "tool",
				},
				ownerItemId: owner.id,
				productionUid: U.build,
			},
		});
	return {
		engine,
		owner,
		remote: remote.id,
		spawnFn,
		statusFn,
		startFn,
	};
});
const consumedFn = (events: readonly unknown[]) =>
	z
		.array(
			z
				.object({
					type: z.string(),
				})
				.catchall(z.unknown()),
		)
		.parse(events)
		.filter(({ type }) => type === "item:consumed")
		.map(({ sourceItemId }) => sourceItemId);
it("excludes its own identity even when Any reach and the selector include its definition", async () => {
	await Effect.runPromise(
		Effect.scoped(
			Effect.gen(function* () {
				const { engine, spawnFn, statusFn, startFn } = yield* setupFx(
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
				expect(consumedFn(startFn().events)).toEqual([
					other.id,
				]);
			}),
		),
	);
});
it("selects the closest Board material including diagonals without admitting remote stock", async () => {
	await Effect.runPromise(
		Effect.scoped(
			Effect.gen(function* () {
				const { engine, remote, spawnFn, statusFn, startFn } = yield* setupFx(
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
				expect(consumedFn(startFn().events)).toEqual([
					diagonal.id,
				]);
				expect(engine.readCheckpointFn().state.items.some(({ id }) => id === far.id)).toBe(
					true,
				);
			}),
		),
	);
});
it("allows a Spaces Condition to observe remote stock without admitting it as material", async () => {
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
	await Effect.runPromise(
		Effect.scoped(
			Effect.gen(function* () {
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
	z.infer<typeof QuerySchema>,
	number,
][])("uses authored reach %j in Board availability", async (query, expected) => {
	await Effect.runPromise(
		Effect.scoped(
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
		),
	);
});
it("allocates same-definition identities by each slot's reach without double spending shared stock", async () => {
	await Effect.runPromise(
		Effect.scoped(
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
				expect(statusFn().inputs.map(({ availableQuantity }) => availableQuantity)).toEqual(
					[
						1,
						1,
						1,
						0,
					],
				);
				const before = engine.readCheckpointFn();
				expect(startFn().outcome.kind).toBe("error");
				expect(engine.readCheckpointFn()).toEqual(before);
			}),
		),
	);
});
it("reassigns a broad earlier slot instead of stealing the narrow slot's only source", async () => {
	await Effect.runPromise(
		Effect.scoped(
			Effect.gen(function* () {
				const { spawnFn, statusFn, startFn } = yield* setupFx(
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
				const reply = startFn();
				expect(reply.outcome.kind).toBe("ok");
				expect(consumedFn(reply.events)).toEqual([
					far.id,
					close.id,
				]);
			}),
		),
	);
});
