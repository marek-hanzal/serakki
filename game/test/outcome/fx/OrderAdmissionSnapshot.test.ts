import { Effect } from "effect";
import { expect, it } from "vitest";
import { JobTestUids as U } from "~test/production-job/support/jobTestConfig";
import { configFn, order, productionUid, OrderTestUids as O } from "./OrderOutcome.test/fixture";
import { createEngineFixtureFx } from "~test/engine-worker/support/createEngineFixtureFx";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
it("pins target Conditions while material admission reads siblings, and keeps nested Self's actual namespace and physical origin", async () => {
	await Effect.runPromise(
		Effect.scoped(
			Effect.gen(function* () {
				for (const quantity of [
					2,
					1,
				]) {
					const config = configFn(true);
					config.items[U.water].interval = undefined;
					config.items[U.forge].conditions.push({
						uid: 211,
						title: "Can receive",
						root: {
							type: "counter",
							counterUid: O.coins,
							min: 5,
							minInclusive: true,
							maxInclusive: true,
							not: false,
						},
					});
					for (const line of config.items[U.forge].production!.lines)
						line.available = 211;
					config.items[U.forge].production!.lines.push({
						uid: 9001,
						title: "Sibling material",
						runtimeMs: 0,
						input: [],
						ui: "default",
						outcome: {
							type: "sequence",
							outcome: [
								{
									type: "counter",
									counterUid: O.coins,
									delta: -2,
								},
								{
									type: "item",
									subject: "item",
									itemUid: U.water,
									quantity: {
										min: quantity,
										max: quantity,
									},
									placement: "drop",
								},
								{
									type: "order",
									target: {
										type: "self",
									},
									productionUid,
								},
							],
						},
					});
					const home = config.spaces.find(({ uid }) => uid === U.home);
					if (home === undefined)
						throw new Error("Order snapshot fixture lost its home.");
					home.board = [
						{
							itemUid: U.water,
							x: 0,
							y: 0,
						},
						{
							itemUid: U.tool,
							x: 0,
							y: 1,
						},
						{
							itemUid: U.forge,
							x: 1,
							y: 0,
						},
						{
							itemUid: U.forge,
							x: 2,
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
						}).outcome,
					).toMatchObject({
						kind: "ok",
					});
					const initial = engine.readCheckpointFn();
					const owner = initial.state.items.find(
						({ itemUid, location }) => itemUid === U.forge && location.position.x === 1,
					);
					if (owner === undefined)
						throw new Error("Order snapshot fixture lost its actor.");
					expect(
						engine.commandFn({
							op: "production.start",
							payload: {
								origin: {
									kind: "tool",
								},
								ownerItemId: owner.id,
								productionUid: 9001,
							},
						}).outcome,
					).toMatchObject({
						kind: "ok",
					});
					expect(
						engine.commandFn({
							op: "simulation.advance",
							payload: {
								steps: 1,
							},
						}).outcome,
					).toMatchObject({
						kind: "ok",
					});
					const after = engine.readCheckpointFn();
					if (quantity === 2) {
						expect(after.state.jobs).toMatchObject([
							{
								ownerItemId: owner.id,
								productionUid,
								remainingMs: 500,
							},
						]);
						expect(
							after.state.items.find(({ id }) => id === owner.id)?.counters?.[O.coins]
								?.value,
						).toBe(3);
						expect(after.state.items.some(({ itemUid }) => itemUid === U.water)).toBe(
							false,
						);
					} else {
						expect(after.state.items).toEqual(initial.state.items);
						expect(after.state.jobs).toMatchObject([
							{
								ownerItemId: owner.id,
								productionUid: 9001,
								remainingMs: 0,
							},
						]);
					}
				}
				// Earlier outer facts keep Counter0/home; the nested contact observes Self5 on the new remote Board.
				const nested = configFn();
				nested.items[U.water].interval = undefined;
				nested.items[U.forge].conditions.push({
					uid: 211,
					title: "Remote Self",
					root: {
						type: "group",
						uid: 212,
						title: "Remote Self",
						operator: "and",
						not: false,
						children: [
							{
								type: "counter",
								counterUid: O.coins,
								min: 5,
								minInclusive: true,
								maxInclusive: true,
								not: false,
							},
							{
								type: "in-space",
								spaceUid: U.remote,
								not: false,
							},
						],
					},
				});
				for (const line of nested.items[U.forge].production!.lines) line.available = 211;
				nested.items[U.forge].production!.lines.push({
					uid: 9001,
					title: "Nested Self",
					runtimeMs: 0,
					input: [],
					ui: "default",
					outcome: {
						type: "sequence",
						outcome: [
							{
								type: "counter",
								counterUid: O.coins,
								delta: 5,
							},
							{
								type: "move",
								target: {
									type: "item",
									itemUid: U.tool,
								},
							},
							{
								type: "move",
								target: {
									type: "item",
									itemUid: U.water,
								},
							},
						],
					},
				});
				nested.items[U.forge].interactions = [
					{
						uid: 901,
						on: "apply",
						selector: {
							type: "item",
							itemUid: U.water,
						},
						dragged: {
							type: "sequence",
							outcome: [
								{
									type: "order",
									target: {
										type: "self",
									},
									productionUid,
								},
							],
						},
					},
				];
				nested.items[U.tool].interactions = [
					{
						uid: 902,
						on: "receive",
						selector: {
							type: "any",
						},
						dragged: {
							type: "sequence",
							outcome: [
								{
									type: "item",
									subject: "self",
									placement: "drop",
									destination: {
										type: "space",
										spaceUid: U.remote,
									},
								},
							],
						},
					},
				];
				const home = nested.spaces.find(({ uid }) => uid === U.home),
					remote = nested.spaces.find(({ uid }) => uid === U.remote);
				if (home === undefined || remote === undefined)
					throw new Error("Nested Order fixture lost its Boards.");
				home.board = [
					{
						itemUid: U.forge,
						x: 1,
						y: 0,
					},
					{
						itemUid: U.tool,
						x: 2,
						y: 0,
					},
				];
				remote.board = [
					{
						itemUid: U.water,
						x: 3,
						y: 0,
					},
				];
				const prepared = prepareGameConfigFn(nested);
				const boot = yield* createEngineFixtureFx({
					config: prepared,
				});
				expect(
					boot.commandFn({
						op: "game.start",
						payload: {},
					}).outcome,
				).toMatchObject({
					kind: "ok",
				});
				const born = boot.readCheckpointFn(),
					actor = born.state.items.find(({ itemUid }) => itemUid === U.forge);
				if (actor === undefined) throw new Error("Nested Order fixture lost its actor.");
				const checkpoint = {
					...born,
					state: {
						...born.state,
						items: born.state.items.map((item) =>
							item.id === actor.id
								? {
										...item,
										counters: {
											[O.coins]: {
												min: 0,
												value: 0,
											},
										},
									}
								: item,
						),
					},
				};
				const engine = yield* createEngineFixtureFx({
					config: prepared,
					initial: {
						kind: "restore",
						checkpoint,
					},
				});
				expect(
					engine.commandFn({
						op: "production.start",
						payload: {
							origin: {
								kind: "tool",
							},
							ownerItemId: actor.id,
							productionUid: 9001,
						},
					}).outcome,
				).toMatchObject({
					kind: "ok",
				});
				expect(
					engine.commandFn({
						op: "simulation.advance",
						payload: {
							steps: 1,
						},
					}).outcome,
				).toMatchObject({
					kind: "ok",
				});
				const after = engine.readCheckpointFn();
				expect(after.state.jobs).toMatchObject([
					{
						ownerItemId: actor.id,
						productionUid,
						remainingMs: 500,
					},
				]);
				const target = after.state.spaces.find(
					({ ownerId, creatingDef }) => ownerId === 0 && creatingDef === U.remote,
				);
				if (target === undefined)
					throw new Error("Nested Order did not initialize its destination.");
				expect(after.state.items.find(({ id }) => id === actor.id)).toMatchObject({
					location: {
						space: target.id,
					},
					counters: {
						[O.coins]: {
							value: 5,
						},
					},
				});
				expect(
					checkpoint.state.items.find(({ id }) => id === actor.id)?.counters?.[O.coins]
						?.value,
				).toBe(0);
			}),
		),
	);
});
it.each([
	{
		gate: "available",
		atmosphereUid: U.atmosphere,
		starts: true,
	},
	{
		gate: "runWhile",
		atmosphereUid: 213,
		starts: false,
	},
] as const)(
	"pins Order $gate before a sibling Atmosphere change",
	async ({ gate, atmosphereUid, starts }) => {
		const config = configFn();
		config.items[U.water].interval = undefined;
		config.atmospheres.push({
			uid: 213,
			title: "Warm",
			lighting: {
				shadowCapacity: 1,
				phases: [],
			},
		});
		config.items[U.forge].conditions.push({
			uid: 214,
			title: "Start Atmosphere",
			root: {
				type: "atmosphere-phase",
				space: {
					type: "origin",
				},
				atmosphereUid,
				not: false,
			},
		});
		const line = config.items[U.forge].production!.lines.find(
			({ uid }) => uid === productionUid,
		);
		if (line === undefined) throw new Error("Order Atmosphere fixture lost its recipe.");
		line[gate] = 214;
		config.items[U.water].production = {
			lines: [
				{
					uid: 801,
					title: "Order",
					runtimeMs: 0,
					input: [],
					ui: "default",
					outcome: {
						type: "sequence",
						outcome: [
							{
								type: "atmosphere",
								atmosphereUid: 213,
								duration: 0,
							},
							order,
						],
					},
				},
			],
		};
		const home = config.spaces.find(({ uid }) => uid === U.home);
		if (home === undefined) throw new Error("Order Atmosphere fixture lost its home.");
		home.board = [
			{
				itemUid: U.water,
				x: 0,
				y: 0,
			},
			{
				itemUid: U.tool,
				x: 0,
				y: 1,
			},
			{
				itemUid: U.forge,
				x: 1,
				y: 0,
			},
			{
				itemUid: U.forge,
				x: 2,
				y: 0,
			},
		];
		await Effect.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					const engine = yield* createEngineFixtureFx({
						config: prepareGameConfigFn(config),
					});
					expect(
						engine.commandFn({
							op: "game.start",
							payload: {},
						}).outcome,
					).toMatchObject({
						kind: "ok",
					});
					const before = engine.readCheckpointFn(),
						source = before.state.items.find(({ itemUid }) => itemUid === U.water),
						near = before.state.items.find(
							({ itemUid, location }) =>
								itemUid === U.forge && location.position.x === 1,
						);
					if (source === undefined || near === undefined)
						throw new Error("Order Atmosphere fixture lost its actors.");
					expect(
						engine.commandFn({
							op: "production.start",
							payload: {
								origin: {
									kind: "tool",
								},
								ownerItemId: source.id,
								productionUid: 801,
							},
						}).outcome,
					).toMatchObject({
						kind: "ok",
					});
					const reply = engine.commandFn({
						op: "simulation.advance",
						payload: {
							steps: 1,
						},
					});
					expect(reply.outcome).toMatchObject({
						kind: "ok",
					});
					const after = engine.readCheckpointFn();
					if (starts) {
						expect(after.state.jobs).toMatchObject([
							{
								ownerItemId: near.id,
								productionUid,
								remainingMs: 500,
							},
						]);
						expect(
							after.state.atmosphereBySpace?.[before.state.currentSpace]
								?.atmosphereUid,
						).toBe(213);
					} else {
						expect(after.state.jobs).toMatchObject([
							{
								ownerItemId: source.id,
								productionUid: 801,
								remainingMs: 0,
							},
						]);
						expect(after.state.atmosphereBySpace).toEqual(
							before.state.atmosphereBySpace,
						);
						expect(reply.events).toEqual([]);
					}
				}),
			),
		);
	},
);
