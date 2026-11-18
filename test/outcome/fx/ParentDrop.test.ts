import { Effect } from "effect";
import { expect, it } from "vitest";
import {
	configFn,
	tableFn,
	spaceFn,
	itemOutcome,
	SettlementTestUids as U,
} from "./OutcomeSettlement.test/fixture";
import { createEngineFixtureFx } from "~test/engine-worker/support/createEngineFixtureFx";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
const exit = {
	type: "item",
	subject: "self",
	placement: "drop",
	destination: {
		type: "parent",
	},
} as const;
const P = {
	visit: 201,
	home: 202,
	spawn: 203,
	invalid: 204,
} as const;
const setupFx = Effect.fn(function* (twoBags = false) {
	const config = configFn(
		tableFn([
			exit,
		]),
		3,
		[
			{
				uid: U.charge,
				initial: 7,
				min: 0,
			},
		],
	);
	config.start.initialSpaceUids = [
		U.home,
		U.remote,
	];
	const home = config.spaces.find(({ uid }) => uid === U.home);
	if (home === undefined) throw new Error("Parent fixture lost its home.");
	home.board = [
		{
			itemUid: U.owner,
			x: 0,
			y: 0,
		},
		...(twoBags
			? [
					{
						itemUid: U.owner,
						x: 1,
						y: 0,
					},
				]
			: []),
	];
	const base = config.items[U.owner].production!.lines[0];
	if (base === undefined) throw new Error("Parent fixture lost its original line.");
	for (const [uid, outcome] of [
		[
			P.visit,
			tableFn([
				spaceFn({
					type: "inventory",
					spaceUid: U.room2,
				}),
			]),
		],
		[
			P.home,
			tableFn([
				spaceFn({
					type: "space",
					spaceUid: U.home,
				}),
			]),
		],
		[
			P.spawn,
			tableFn([
				{
					...itemOutcome,
					destination: {
						type: "parent",
					},
				},
			]),
		],
		[
			P.invalid,
			tableFn([
				itemOutcome,
				{
					...itemOutcome,
					destination: {
						type: "parent",
					},
				},
			]),
		],
	] as const)
		config.items[U.owner].production!.lines.push({
			...base,
			uid,
			outcome,
		});
	const prepared = prepareGameConfigFn(config);
	const engine = yield* createEngineFixtureFx({
		config: prepared,
	});
	expect(
		engine.commandFn({
			op: "game.start",
			payload: {},
		}).outcome.kind,
	).toBe("ok");
	const initial = engine.readCheckpointFn();
	const bag = initial.state.items[0];
	if (bag === undefined) throw new Error("Parent fixture lost its bag.");
	const completeFn = (ownerItemId: number, productionUid: number) => {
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
			}).outcome.kind,
		).toBe("ok");
		const reply = engine.commandFn({
			op: "simulation.advance",
			payload: {
				steps: 1,
			},
		});
		expect(reply.outcome.kind).toBe("ok");
		return reply;
	};
	const roomFn = (ownerItemId: number) => {
		const room = engine
			.readCheckpointFn()
			.state.spaces.find(
				({ ownerId, creatingDef }) => ownerId === ownerItemId && creatingDef === U.room2,
			);
		if (room === undefined) throw new Error("Parent fixture lost its Inventory.");
		return room.id;
	};
	const spawnFn = (space: number, x = 0) => {
		const cursor = engine.readCheckpointFn().identityCursor;
		expect(
			engine.commandFn({
				op: "cheat.spawnItem",
				payload: {
					itemUid: U.owner,
					origin: {
						space,
						position: {
							x,
							y: 0,
						},
					},
				},
			}).outcome.kind,
		).toBe("ok");
		const item = engine.readCheckpointFn().state.items.find(({ id }) => id > cursor);
		if (item === undefined) throw new Error("Parent fixture spawn lost its Item.");
		return item;
	};
	const moveFn = (itemId: number, space: number, x = 0) =>
		expect(
			engine.commandFn({
				op: "studio.relocateItem",
				payload: {
					itemId,
					location: {
						space,
						position: {
							x,
							y: 0,
						},
					},
				},
			}).outcome.kind,
		).toBe("ok");
	return {
		engine,
		initial,
		bag,
		prepared,
		completeFn,
		roomFn,
		spawnFn,
		moveFn,
	};
});
it("returns exact Self from its saved Inventory beside its moved owner, one nested level at a time, without navigation", async () => {
	await Effect.runPromise(
		Effect.scoped(
			Effect.gen(function* () {
				const f = yield* setupFx(true),
					bagB = f.initial.state.items[1];
				if (bagB === undefined) throw new Error("Parent fixture lost its second bag.");
				f.completeFn(f.bag.id, P.visit);
				const roomA = f.roomFn(f.bag.id);
				f.completeFn(bagB.id, P.visit);
				const roomB = f.roomFn(bagB.id);
				f.completeFn(bagB.id, P.home);
				const dwarf = f.spawnFn(roomA);
				f.moveFn(f.bag.id, roomB, 1);
				for (const space of [
					roomA,
					f.initial.state.currentSpace,
				])
					expect(
						f.engine.commandFn({
							op: "studio.showSpace",
							payload: {
								space,
							},
						}).outcome.kind,
					).toBe("ok");
				const saved = f.engine.readCheckpointFn();
				expect(saved.state.previousSpace).toBe(roomA);
				const loaded = yield* createEngineFixtureFx({
					config: f.prepared,
					initial: {
						kind: "restore",
						checkpoint: saved,
					},
				});
				expect(loaded.readCheckpointFn()).toEqual(saved);
				for (const [index, space] of [
					roomB,
					f.initial.state.currentSpace,
				].entries()) {
					expect(
						loaded.commandFn({
							op: "production.start",
							payload: {
								origin: {
									kind: "tool",
								},
								ownerItemId: dwarf.id,
								productionUid: U.run,
							},
						}).outcome.kind,
					).toBe("ok");
					expect(
						loaded.commandFn({
							op: "simulation.advance",
							payload: {
								steps: 1,
							},
						}).outcome.kind,
					).toBe("ok");
					const after = loaded.readCheckpointFn();
					expect(after.state.items.find(({ id }) => id === dwarf.id)).toMatchObject({
						counters: dwarf.counters,
						location: {
							space,
							position: {
								x: 0,
								y: 0,
							},
						},
					});
					expect(after.state.currentSpace).toBe(saved.state.currentSpace);
					expect(after.state.previousSpace).toBe(saved.state.previousSpace);
					if (index === 0)
						expect(
							after.state.items.find(({ id }) => id === f.bag.id)?.location.space,
						).toBe(roomB);
					expect(after.state.items.map(({ id }) => id).toSorted((a, b) => a - b)).toEqual(
						[
							f.bag.id,
							bagB.id,
							dwarf.id,
						].toSorted((a, b) => a - b),
					);
				}
			}),
		),
	);
});
it("blocks a full parent atomically, keeps ready work, then retries using the owner's current global Board", async () => {
	await Effect.runPromise(
		Effect.scoped(
			Effect.gen(function* () {
				const f = yield* setupFx();
				f.completeFn(f.bag.id, P.visit);
				const room = f.roomFn(f.bag.id);
				f.completeFn(f.bag.id, P.home);
				const dwarf = f.spawnFn(room);
				const remote = f.engine
					.readCheckpointFn()
					.state.spaces.find(
						({ ownerId, creatingDef }) => ownerId === 0 && creatingDef === U.remote,
					);
				if (remote === undefined) throw new Error("Parent fixture lost its remote Board.");
				f.moveFn(f.bag.id, remote.id, 1);
				const blocker = f.spawnFn(remote.id);
				f.spawnFn(remote.id, 2);
				f.completeFn(dwarf.id, U.run);
				const blocked = f.engine.readCheckpointFn();
				expect(blocked.state.items.find(({ id }) => id === dwarf.id)).toEqual(dwarf);
				expect(blocked.state.jobs).toMatchObject([
					{
						ownerItemId: dwarf.id,
						remainingMs: 0,
					},
				]);
				f.moveFn(blocker.id, f.initial.state.currentSpace, 1);
				expect(
					f.engine.commandFn({
						op: "simulation.advance",
						payload: {
							steps: 1,
						},
					}).outcome.kind,
				).toBe("ok");
				const final = f.engine.readCheckpointFn();
				expect(final.state.jobs).toEqual([]);
				expect(final.state.items.find(({ id }) => id === dwarf.id)).toMatchObject({
					counters: dwarf.counters,
					location: {
						space: remote.id,
						position: {
							x: 0,
							y: 0,
						},
					},
				});
				expect(final.state.items).toHaveLength(4);
				expect(final.state.currentSpace).toBe(f.initial.state.currentSpace);
			}),
		),
	);
});
it("uses the physical Inventory origin for spawned output and rejects a global origin without committing earlier siblings", async () => {
	await Effect.runPromise(
		Effect.scoped(
			Effect.gen(function* () {
				const f = yield* setupFx();
				f.completeFn(f.bag.id, P.visit);
				const room = f.roomFn(f.bag.id);
				f.completeFn(f.bag.id, P.home);
				const dwarf = f.spawnFn(room);
				f.completeFn(dwarf.id, P.spawn);
				const accepted = f.engine.readCheckpointFn();
				expect(
					accepted.state.items.find(({ itemUid }) => itemUid === U.reward)?.location,
				).toEqual({
					space: f.initial.state.currentSpace,
					position: {
						x: 1,
						y: 0,
					},
				});
				const reply = f.completeFn(f.bag.id, P.invalid);
				const rejected = f.engine.readCheckpointFn();
				expect(rejected.state.items).toEqual(accepted.state.items);
				expect(rejected.state.spaces).toEqual(accepted.state.spaces);
				expect(rejected.state.jobs).toMatchObject([
					{
						ownerItemId: f.bag.id,
						remainingMs: 0,
					},
				]);
				expect(reply.events).toEqual([]);
			}),
		),
	);
});
