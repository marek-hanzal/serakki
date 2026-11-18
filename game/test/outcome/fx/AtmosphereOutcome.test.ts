import { Skb2 } from "~/engine-worker/constant/Skb2";
import { Effect, Result } from "effect";
import { expect, it } from "vitest";
import { z } from "zod";
import { JobTestUids as U } from "~test/production-job/support/jobTestConfig";
import {
	AtmosphereTestUids as A,
	configFn,
	selectionFn,
	tableFn,
} from "./AtmosphereOutcome.test/fixture";
import { createEngineFixtureFx } from "~test/engine-worker/support/createEngineFixtureFx";
import { readEngineAdmissionFx } from "~test/engine-worker/support/readEngineAdmissionFx";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { encodeSerakkiSaveFn } from "~/game-persistence/fn/encodeSerakkiSaveFn";
import { decodeSerakkiSaveFx } from "~/game-persistence/fx/decodeSerakkiSaveFx";
import { EngineWorkerViewSchema } from "~/engine-worker/schema/EngineWorkerViewSchema";
import { readBoardAtmosphereFn } from "~/game-scene/fn/readBoardAtmosphereFn";
import { sampleAtmosphereEnvironmentFn } from "~/atmosphere/fn/sampleAtmosphereEnvironmentFn";
const P = {
	visit: 901,
	home: 902,
	remove: 903,
	ordered: 904,
	same: 905,
	retarget: 906,
	blocked: 907,
	invalid: 908,
	reset: 909,
	resetAgain: 910,
	cold: 911,
	removeOwner: 912,
} as const;
const setupFx = Effect.fn(function* () {
	const source = configFn();
	source.items[U.forge].production = {
		lines: [
			{
				uid: P.visit,
				title: "Visit",
				runtimeMs: 0,
				input: [],
				ui: "default",
				outcome: tableFn([
					{
						type: "space",
						space: {
							type: "inventory",
							spaceUid: A.room,
						},
					},
				]),
			},
			{
				uid: P.home,
				title: "Home",
				runtimeMs: 0,
				input: [],
				ui: "default",
				outcome: tableFn([
					{
						type: "space",
						space: {
							type: "space",
							spaceUid: U.home,
						},
					},
				]),
			},
			{
				uid: P.removeOwner,
				title: "Remove",
				runtimeMs: 0,
				input: [],
				ui: "default",
				outcome: tableFn([
					{
						type: "remove",
					},
				]),
			},
		],
	};
	const base = source.items[U.tool].production!.lines[0];
	if (base === undefined) throw new Error("Atmosphere fixture lost its ordinary line.");
	for (const [uid, outcome] of [
		[
			P.remove,
			tableFn([
				{
					type: "remove",
				},
			]),
		],
		[
			P.ordered,
			tableFn([
				selectionFn(A.warm),
				selectionFn(A.cold, 2),
			]),
		],
		[
			P.same,
			tableFn([
				selectionFn(A.cold, 0),
			]),
		],
		[
			P.retarget,
			tableFn([
				selectionFn(A.warm, 4),
			]),
		],
		[
			P.blocked,
			tableFn([
				selectionFn(A.cold),
				{
					type: "item",
					subject: "item",
					itemUid: U.tool,
					quantity: {
						min: 99,
						max: 99,
					},
					placement: "drop",
				},
			]),
		],
		[
			P.invalid,
			tableFn([
				selectionFn(999002),
			]),
		],
		[
			P.reset,
			tableFn([
				selectionFn(A.cold),
				{
					type: "space-reset",
					spaceUid: A.room,
				},
				selectionFn(A.warm),
			]),
		],
		[
			P.resetAgain,
			tableFn([
				{
					type: "space-reset",
					spaceUid: A.room,
				},
				selectionFn(A.warm),
			]),
		],
		[
			P.cold,
			tableFn([
				selectionFn(A.cold),
			]),
		],
	] as const)
		source.items[U.tool].production!.lines.push({
			...base,
			uid,
			outcome,
		});
	const prepared = prepareGameConfigFn(source);
	const engine = yield* createEngineFixtureFx({
		config: prepared,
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
	const home = initial.state.spaces.find(
			({ ownerId, creatingDef }) => ownerId === 0 && creatingDef === U.home,
		),
		lab = initial.state.spaces.find(
			({ ownerId, creatingDef }) => ownerId === 0 && creatingDef === A.room,
		);
	if (home === undefined || lab === undefined)
		throw new Error("Atmosphere fixture lost its Boards.");
	const runFn = (ownerItemId: number, productionUid: number) => {
		expect(
			engine.commandFn({
				op: "production.start",
				payload: {
					origin: {
						kind: "tool",
					},
					ownerItemId,
					productionUid,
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
		return reply;
	};
	const toolFn = (space: number) => {
		const actor = engine
			.readCheckpointFn()
			.state.items.find(
				({ itemUid, location }) => itemUid === U.tool && location.space === space,
			);
		if (actor === undefined) throw new Error("Atmosphere fixture lost its actor.");
		return actor;
	};
	const inventoryFn = (owner: number) => {
		const room = engine
			.readCheckpointFn()
			.state.spaces.find(
				({ ownerId, creatingDef }) => ownerId === owner && creatingDef === A.room,
			);
		if (room === undefined) throw new Error("Atmosphere fixture lost its Inventory.");
		return room.id;
	};
	const environmentFn = (space: number) =>
		z
			.object({
				value: z.object({
					kind: z.literal("ready"),
					board: EngineWorkerViewSchema.shape.board.unwrap(),
				}),
			})
			.parse(
				engine.binding.decodeFn(
					engine.engine.query(
						engine.binding.encodeFn({
							op: Skb2.Query["board.read"],
							payload: {
								space,
							},
						}),
					),
				),
			).value.board.environment;
	return {
		source,
		prepared,
		engine,
		initial,
		home: home.id,
		lab: lab.id,
		runFn,
		toolFn,
		inventoryFn,
		environmentFn,
	};
});
it("changes three independent room instances through an ordinary Item Line and retains selection after departure, source removal and save/load", async () => {
	await Effect.runPromise(
		Effect.scoped(
			Effect.gen(function* () {
				const f = yield* setupFx(),
					owners = f.initial.state.items.filter(({ itemUid }) => itemUid === U.forge);
				const inventories = [];
				for (const owner of owners) {
					f.runFn(owner.id, P.visit);
					inventories.push(f.inventoryFn(owner.id));
				}
				const last = owners[1],
					firstRoom = inventories[0],
					secondRoom = inventories[1];
				if (last === undefined || firstRoom === undefined || secondRoom === undefined)
					throw new Error("Atmosphere fixture lost its independent owners.");
				f.runFn(last.id, P.home);
				f.runFn(f.toolFn(f.lab).id, A.line);
				f.runFn(f.toolFn(firstRoom).id, A.line);
				const assigned = f.engine.readCheckpointFn();
				expect(assigned.state.currentSpace).toBe(f.home);
				expect(assigned.state.cheats.everEnabled).toBe(false);
				expect(assigned.state.atmosphereBySpace?.[f.lab]).toMatchObject({
					atmosphereUid: A.warm,
					transition: {
						duration: 2,
					},
				});
				expect(assigned.state.atmosphereBySpace?.[firstRoom]?.atmosphereUid).toBe(A.warm);
				expect(assigned.state.atmosphereBySpace?.[secondRoom]).toBeUndefined();
				f.runFn(f.toolFn(secondRoom).id, P.cold);
				const actor = f.toolFn(f.lab);
				f.runFn(actor.id, P.remove);
				for (const space of [
					f.lab,
					f.home,
				])
					expect(
						f.engine.commandFn({
							op: "studio.showSpace",
							payload: {
								space,
							},
						}).outcome,
					).toMatchObject({
						kind: "ok",
					});
				const saved = f.engine.readCheckpointFn();
				expect(saved.state.items.some(({ id }) => id === actor.id)).toBe(false);
				const decoded = yield* decodeSerakkiSaveFx(
					encodeSerakkiSaveFn({
						checkpoint: saved,
						version: "1.0",
					}),
				);
				const loaded = yield* createEngineFixtureFx({
					config: f.prepared,
					initial: {
						kind: "restore",
						checkpoint: decoded.checkpoint,
					},
				});
				expect(loaded.readCheckpointFn()).toEqual(saved);
				for (const space of [
					f.lab,
					...inventories,
				]) {
					const board = z
						.object({
							value: z.object({
								board: EngineWorkerViewSchema.shape.board.unwrap(),
							}),
						})
						.parse(
							loaded.binding.decodeFn(
								loaded.engine.query(
									loaded.binding.encodeFn({
										op: Skb2.Query["board.read"],
										payload: {
											space,
										},
									}),
								),
							),
						);
					expect(board.value.board.environment.atmosphereUid).toBe(
						space === secondRoom ? A.cold : A.warm,
					);
				}
				expect(saved.state.spaces).toEqual(assigned.state.spaces);
				expect(
					f.source.spaces.every(({ atmosphereUid }) => atmosphereUid === U.atmosphere),
				).toBe(true);
			}),
		),
	);
});
it("orders choices, replaces the running front from its prior target, preserves noops and rolls back failed tails", async () => {
	await Effect.runPromise(
		Effect.scoped(
			Effect.gen(function* () {
				const f = yield* setupFx(),
					actor = f.toolFn(f.lab);
				f.runFn(actor.id, P.ordered);
				const selected = f.engine.readCheckpointFn();
				expect(selected.state.atmosphereBySpace?.[f.home]).toBeUndefined();
				expect(selected.state.atmosphereBySpace?.[f.lab]).toEqual({
					atmosphereUid: A.cold,
					transition: {
						fromAtmosphereUid: A.warm,
						duration: 2,
						elapsed: 0.0375,
					},
				});
				expect(
					f.engine.commandFn({
						op: "simulation.advance",
						payload: {
							steps: 9,
						},
					}).outcome,
				).toMatchObject({
					kind: "ok",
				});
				const midway = f.engine.readCheckpointFn();
				f.runFn(actor.id, P.same);
				const same = f.engine.readCheckpointFn();
				expect(same.state.atmosphereBySpace?.[f.lab]).toEqual({
					atmosphereUid: A.cold,
					transition: {
						fromAtmosphereUid: A.warm,
						duration: 2,
						elapsed: 0.4125,
					},
				});
				f.runFn(actor.id, P.retarget);
				const retargeted = f.engine.readCheckpointFn(),
					environment = f.environmentFn(f.lab);
				expect(retargeted.state.atmosphereBySpace?.[f.lab]).toEqual({
					atmosphereUid: A.warm,
					transition: {
						fromAtmosphereUid: A.cold,
						duration: 4,
						elapsed: 0.0375,
					},
				});
				const expected = readBoardAtmosphereFn({
					config: f.prepared,
					environment: {
						atmosphereUid: A.warm,
						transition: {
							fromAtmosphereUid: A.cold,
							progress: 0.0375 / 4,
						},
					},
				});
				for (const x of [
					0,
					0.5,
					1,
				])
					expect(
						sampleAtmosphereEnvironmentFn(
							readBoardAtmosphereFn({
								config: f.prepared,
								environment,
							}),
							retargeted.state.time,
							{
								x,
							},
						),
					).toEqual(
						sampleAtmosphereEnvironmentFn(expected, retargeted.state.time, {
							x,
						}),
					);
				expect(
					f.engine.commandFn({
						op: "simulation.advance",
						payload: {
							steps: 9,
						},
					}).outcome,
				).toMatchObject({
					kind: "ok",
				});
				const persisted = f.engine.readCheckpointFn();
				expect(persisted.state.atmosphereBySpace?.[f.lab]?.transition).toEqual({
					fromAtmosphereUid: A.cold,
					duration: 4,
					elapsed: 0.375,
				});
				const loaded = yield* createEngineFixtureFx({
					config: f.prepared,
					initial: {
						kind: "restore",
						checkpoint: persisted,
					},
				});
				expect(loaded.readCheckpointFn()).toEqual(persisted);
				const corrupt = structuredClone(persisted),
					front = corrupt.state.atmosphereBySpace?.[f.lab]?.transition;
				if (front === undefined)
					throw new Error("Atmosphere fixture lost its saved front.");
				front.fromAtmosphereUid = 999001;
				expect(
					Result.isFailure(
						yield* readEngineAdmissionFx({
							config: f.prepared,
							checkpoint: corrupt,
						}),
					),
				).toBe(true);
				const before = f.engine.readCheckpointFn();
				const blocked = f.runFn(actor.id, P.blocked);
				expect(blocked.events).toEqual([]);
				const rolled = f.engine.readCheckpointFn();
				expect(rolled.state.items).toEqual(before.state.items);
				expect(rolled.state.atmosphereBySpace?.[f.lab]).toEqual({
					atmosphereUid: A.warm,
					transition: {
						fromAtmosphereUid: A.cold,
						duration: 4,
						elapsed: 0.4125,
					},
				});
				const job = rolled.state.jobs[0];
				if (job === undefined) throw new Error("Blocked Atmosphere lost its paid Job.");
				expect(
					f.engine.commandFn({
						op: "production.cancelJob",
						payload: {
							origin: {
								kind: "tool",
							},
							ownerItemId: actor.id,
							jobId: job.id,
						},
					}).outcome,
				).toMatchObject({
					kind: "ok",
				});
				expect(
					f.engine.commandFn({
						op: "production.start",
						payload: {
							origin: {
								kind: "tool",
							},
							ownerItemId: actor.id,
							productionUid: P.invalid,
						},
					}).outcome,
				).toMatchObject({
					kind: "ok",
				});
				const invalidBefore = f.engine.readCheckpointFn();
				expect(
					f.engine.commandFn({
						op: "simulation.advance",
						payload: {
							steps: 1,
						},
					}).outcome.kind,
				).toBe("error");
				expect(f.engine.readCheckpointFn().state).toEqual(invalidBefore.state);
				expect(midway.state.atmosphereBySpace?.[f.lab]?.transition?.elapsed).toBe(0.375);
			}),
		),
	);
});
it("keeps Item reset order and removes exact Inventory atmosphere state on destruction", async () => {
	await Effect.runPromise(
		Effect.scoped(
			Effect.gen(function* () {
				const f = yield* setupFx();
				f.runFn(f.toolFn(f.lab).id, P.reset);
				expect(
					f.engine.readCheckpointFn().state.atmosphereBySpace?.[f.lab]?.atmosphereUid,
				).toBe(A.warm);
				f.runFn(f.toolFn(f.lab).id, P.resetAgain);
				expect(
					f.engine.readCheckpointFn().state.atmosphereBySpace?.[f.lab]?.atmosphereUid,
				).toBe(A.warm);
				const owner = f.initial.state.items.find(({ itemUid }) => itemUid === U.forge);
				if (owner === undefined)
					throw new Error("Atmosphere fixture lost its Inventory owner.");
				f.runFn(owner.id, P.visit);
				const room = f.inventoryFn(owner.id);
				f.runFn(owner.id, P.home);
				f.runFn(f.toolFn(room).id, P.cold);
				f.runFn(owner.id, P.removeOwner);
				const destroyed = f.engine.readCheckpointFn();
				expect(destroyed.state.atmosphereBySpace?.[room]).toBeUndefined();
				expect(destroyed.state.spaces.some(({ id }) => id === room)).toBe(false);
				expect(
					f.engine.commandFn({
						op: "studio.resetSpace",
						payload: {
							space: f.lab,
							spaceUid: U.home,
						},
					}).outcome,
				).toMatchObject({
					kind: "ok",
				});
				const reset = f.engine.readCheckpointFn();
				expect(reset.state.atmosphereBySpace?.[f.lab]).toBeUndefined();
				expect(reset.state.spaces.find(({ id }) => id === f.lab)?.activeDef).toBe(U.home);
				const successor = reset.state.items.find(
					({ itemUid, location }) => itemUid === U.forge && location.space === f.lab,
				);
				if (successor === undefined)
					throw new Error("Global reset lost its successor owner.");
				expect(successor.id).not.toBe(owner.id);
				f.runFn(successor.id, P.visit);
				const recreated = f.inventoryFn(successor.id);
				expect(recreated).not.toBe(room);
				expect(
					f.engine.readCheckpointFn().state.atmosphereBySpace?.[recreated],
				).toBeUndefined();
			}),
		),
	);
});
