import { Effect } from "effect";
import { expect, it } from "vitest";
import { z } from "zod";
import { OutcomeRollsSchema } from "~/outcome/schema/OutcomeRollsSchema";
import { readOutcomeRollsFn } from "~/outcome/fn/readOutcomeRollsFn";
import type { OutcomeSchema } from "~/outcome/schema/OutcomeSchema";
import type { CounterOutcomeSchema } from "~/outcome/schema/CounterOutcomeSchema";
import { CounterStateSchema } from "~/counter/schema/CounterStateSchema";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import {
	itemOutcome,
	tableFn,
	spaceFn,
	configFn,
	SettlementTestUids as U,
} from "./OutcomeSettlement.test/fixture";
import { createEngineFixtureFx } from "~test/engine-worker/support/createEngineFixtureFx";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
const counterChangeFn = (delta: number): z.infer<typeof CounterOutcomeSchema> => ({
	type: "counter",
	counterUid: U.charge,
	delta,
});
const ownerCounters = [
	{
		uid: U.charge,
		initial: 8,
		min: 0,
		max: 10,
	},
];
const setupFx = Effect.fn(function* (config: ReturnType<typeof configFn>) {
	const home = config.spaces.find(({ uid }) => uid === U.home);
	if (home === undefined) throw new Error("Settlement fixture lost its home.");
	home.board.unshift({
		itemUid: U.owner,
		x: 0,
		y: 0,
	});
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
	const initial = engine.readCheckpointFn(),
		owner = initial.state.items.find(({ itemUid }) => itemUid === U.owner);
	if (owner === undefined) throw new Error("Settlement fixture lost its actor.");
	const startFn = (productionUid: number = U.run) =>
		expect(
			engine.commandFn({
				op: "production.start",
				payload: {
					origin: {
						kind: "tool",
					},
					ownerItemId: owner.id,
					productionUid,
				},
			}).outcome,
		).toMatchObject({
			kind: "ok",
		});
	const stepFn = (steps = 1) => {
		const reply = engine.commandFn({
			op: "simulation.advance",
			payload: {
				steps,
			},
		});
		expect(reply.outcome).toMatchObject({
			kind: "ok",
		});
		return z
			.array(
				z
					.object({
						type: z.string(),
					})
					.catchall(z.unknown()),
			)
			.parse(reply.events);
	};
	return {
		engine,
		initial,
		owner,
		startFn,
		stepFn,
	};
});
it("retains the complete mixed roll and owner origin while only publishing the last Space", async () => {
	const outcome = tableFn([
		{
			type: "playlist",
			playlistUid: U.ambient,
		},
		spaceFn({
			type: "space",
			spaceUid: U.remote,
		}),
		itemOutcome,
		spaceFn({
			type: "space",
			spaceUid: U.room2,
		}),
		{
			type: "playlist",
			playlistUid: U.night,
		},
		counterChangeFn(5),
		counterChangeFn(-10.25),
		counterChangeFn(0.1),
		counterChangeFn(0.2),
	]);
	const config = configFn(outcome, 3, ownerCounters),
		line = config.items[U.owner].production!.lines[0];
	if (line === undefined) throw new Error("Settlement fixture lost its ordinary recipe.");
	const extraRecipes: [
		number,
		OutcomeSchema.Type[],
	][] = [
		[
			901,
			[
				{
					type: "playlist",
					playlistUid: U.night,
				},
			],
		],
		[
			902,
			[
				{
					type: "playlist",
					playlistUid: U.quiet,
				},
			],
		],
		[
			903,
			[
				spaceFn({
					type: "space",
					spaceUid: U.remote,
				}),
			],
		],
	];
	for (const [uid, effects] of extraRecipes)
		config.items[U.owner].production!.lines.push({
			...line,
			uid,
			outcome: tableFn(effects),
		});
	await Effect.runPromise(
		Effect.scoped(
			Effect.gen(function* () {
				const f = yield* setupFx(config);
				f.startFn();
				const paid = f.engine.readCheckpointFn(),
					events = f.stepFn(),
					after = f.engine.readCheckpointFn();
				expect(after.identityCursor).toBe(paid.identityCursor + 8);
				expect(after.state.items.find(({ id }) => id === f.owner.id)?.revision).toBe(
					paid.identityCursor + 8,
				);
				const room = after.state.spaces.find(
					({ ownerId, creatingDef }) => ownerId === 0 && creatingDef === U.room2,
				);
				if (room === undefined)
					throw new Error("Settlement did not initialize its final destination.");
				expect(after.state).toMatchObject({
					currentSpace: room.id,
					previousSpace: f.owner.location.space,
					currentPlaylistUid: U.night,
				});
				expect(after.state.items.find(({ id }) => id === f.owner.id)?.counters).toEqual({
					[U.charge]: {
						min: 0,
						max: 10,
						value: 0.3,
					},
				});
				expect(
					events
						.filter(({ type }) => type === "counter:changed")
						.map((event) =>
							z
								.object({
									previous: CounterStateSchema,
									state: CounterStateSchema,
								})
								.parse(event),
						),
				).toEqual(
					[
						[
							8,
							10,
						],
						[
							10,
							0,
						],
						[
							0,
							0.1,
						],
						[
							0.1,
							0.3,
						],
					].map(([previous, value]) => ({
						previous: {
							min: 0,
							max: 10,
							value: previous,
						},
						state: {
							min: 0,
							max: 10,
							value,
						},
					})),
				);
				expect(
					after.state.items.find(({ itemUid }) => itemUid === U.reward)?.location.space,
				).toBe(f.owner.location.space);
				expect(events.filter(({ type }) => type === "current-space:changed")).toEqual([
					{
						type: "current-space:changed",
						previousSpace: f.owner.location.space,
						currentSpace: room.id,
					},
				]);
				f.startFn(901);
				expect(
					f
						.stepFn()
						.some(
							({ type }) =>
								type === "counter:changed" || type === "current-space:changed",
						),
				).toBe(false);
				expect(f.engine.readCheckpointFn().state.items).toEqual(after.state.items);
				f.startFn(902);
				f.stepFn();
				expect(f.engine.readCheckpointFn().state.currentPlaylistUid).toBe(U.quiet);
				f.startFn(903);
				f.stepFn();
				expect(f.engine.readCheckpointFn().state.currentSpace).toBe(
					after.state.spaces.find(({ creatingDef }) => creatingDef === U.remote)?.id,
				);
				expect(f.initial.state.items[0]?.counters?.[U.charge]?.value).toBe(8);
			}),
		),
	);
});
it("rolls navigation back with failed item placement, including repeated retries", async () => {
	const first = tableFn([
		counterChangeFn(5),
		counterChangeFn(-10.25),
		{
			type: "playlist",
			playlistUid: U.ambient,
		},
		spaceFn({
			type: "space",
			spaceUid: U.remote,
		}),
	]);
	const outcome = OutcomeRollsSchema.parse({
		type: "roll",
		roll: readOutcomeRollsFn(first),
	});
	outcome.roll.push({
		chance: 1,
		outcome: [
			{
				type: "remove",
			},
			{
				...itemOutcome,
				quantity: {
					min: 2,
					max: 2,
				},
			},
			spaceFn({
				type: "space",
				spaceUid: U.room2,
			}),
		],
	});
	await Effect.runPromise(
		Effect.scoped(
			Effect.gen(function* () {
				const f = yield* setupFx(configFn(outcome, 1, ownerCounters));
				f.startFn();
				const paid = f.engine.readCheckpointFn();
				for (let attempt = 0; attempt < 2; attempt++) {
					expect(f.stepFn()).toEqual([]);
					const after = f.engine.readCheckpointFn();
					expect(after.state.items).toEqual(f.initial.state.items);
					expect(after.state.spaces).toEqual(f.initial.state.spaces);
					expect(after.state.currentSpace).toBe(f.initial.state.currentSpace);
					expect(after.state.currentPlaylistUid).toBeUndefined();
					expect(after.state.jobs).toEqual(paid.state.jobs);
				}
			}),
		),
	);
});
it("uses the ordinary immediate Default start and completes Space from a non-current Board", async () => {
	const config = configFn(
		tableFn([
			{
				type: "playlist",
				playlistUid: U.ambient,
			},
			spaceFn({
				type: "space",
				spaceUid: U.room2,
			}),
		]),
	);
	config.items[U.owner].production!.lines[0].runtimeMs = 100;
	config.start.initialSpaceUids = [
		U.home,
		U.remote,
	];
	await Effect.runPromise(
		Effect.scoped(
			Effect.gen(function* () {
				const f = yield* setupFx(config);
				expect(
					f.engine.commandFn({
						op: "item.activate",
						payload: {
							origin: {
								kind: "tool",
							},
							item: {
								itemId: f.owner.id,
								itemUid: U.owner,
								location: f.owner.location,
							},
						},
					}).outcome,
				).toMatchObject({
					kind: "ok",
				});
				const queued = f.engine.readCheckpointFn();
				expect(queued.state.currentSpace).toBe(f.initial.state.currentSpace);
				expect(queued.state.currentPlaylistUid).toBeUndefined();
				expect(queued.state.jobs).toHaveLength(1);
				const remote = queued.state.spaces.find(
					({ ownerId, creatingDef }) => ownerId === 0 && creatingDef === U.remote,
				);
				if (remote === undefined)
					throw new Error("Settlement fixture lost its presented Board.");
				expect(
					f.engine.commandFn({
						op: "studio.showSpace",
						payload: {
							space: remote.id,
						},
					}).outcome,
				).toMatchObject({
					kind: "ok",
				});
				const events = f.stepFn(),
					after = f.engine.readCheckpointFn();
				const target = after.state.spaces.find(
					({ ownerId, creatingDef }) => ownerId === 0 && creatingDef === U.room2,
				);
				if (target === undefined)
					throw new Error("Settlement did not initialize its destination.");
				expect(after.state).toMatchObject({
					currentSpace: target.id,
					currentPlaylistUid: U.ambient,
					jobs: [],
				});
				expect(events.filter(({ type }) => type === "current-space:changed")).toEqual([
					{
						type: "current-space:changed",
						previousSpace: remote.id,
						currentSpace: target.id,
					},
				]);
			}),
		),
	);
});
it("explicit Remove completes earned Production on a full Board without return capacity", async () => {
	const config = configFn(
		tableFn([
			{
				type: "playlist",
				playlistUid: U.ambient,
			},
			{
				type: "remove",
			},
			spaceFn({
				type: "space",
				spaceUid: U.room2,
			}),
		]),
		2,
	);
	const home = config.spaces.find(({ uid }) => uid === U.home);
	if (home === undefined) throw new Error("Remove fixture lost its home.");
	home.board = [
		{
			itemUid: U.reward,
			x: 1,
			y: 0,
		},
	];
	await Effect.runPromise(
		Effect.scoped(
			Effect.gen(function* () {
				const f = yield* setupFx(config),
					blocker = f.initial.state.items.find(({ itemUid }) => itemUid === U.reward);
				if (blocker === undefined)
					throw new Error("Remove fixture lost its independent blocker.");
				f.startFn();
				const events = f.stepFn(),
					after = f.engine.readCheckpointFn();
				expect(after.state.items).toEqual([
					blocker,
				]);
				expect(after.state.jobs).toEqual([]);
				expect(after.state.currentPlaylistUid).toBe(U.ambient);
				expect(after.state.currentSpace).toBe(
					after.state.spaces.find(({ creatingDef }) => creatingDef === U.room2)?.id,
				);
				expect(
					events.some(({ type }) => type === "item:placed" || type === "job:aborted"),
				).toBe(false);
				expect(events.filter(({ type }) => type === "item:removed")).toMatchObject([
					{
						snapshot: {
							id: f.owner.id,
						},
					},
				]);
			}),
		),
	);
});
it("explicit Remove uses the exact owner while later navigation keeps its captured origin", async () => {
	const config = configFn(
		tableFn([
			{
				type: "remove",
			},
			spaceFn({
				type: "space",
				spaceUid: U.room2,
			}),
		]),
	);
	const home = config.spaces.find(({ uid }) => uid === U.home);
	if (home === undefined) throw new Error("Exact Remove fixture lost its home.");
	home.board = [
		{
			itemUid: U.owner,
			x: 1,
			y: 0,
		},
	];
	await Effect.runPromise(
		Effect.scoped(
			Effect.gen(function* () {
				const f = yield* setupFx(config),
					unrelated = f.initial.state.items[1];
				f.startFn();
				const events = f.stepFn(),
					after = f.engine.readCheckpointFn();
				expect(after.state.items).toEqual([
					unrelated,
				]);
				expect(after.state.currentSpace).toBe(
					after.state.spaces.find(({ creatingDef }) => creatingDef === U.room2)?.id,
				);
				expect(events).toContainEqual({
					type: "item:disappeared",
					space: f.owner.location.space,
					itemId: f.owner.id,
					itemUid: U.owner,
					location: f.owner.location,
				});
			}),
		),
	);
});
it("reports explicit removal while a later reset erases same-transaction Item output", async () => {
	const base = configFn(
		tableFn([
			{
				type: "remove",
			},
			itemOutcome,
			{
				type: "space-reset",
				spaceUid: U.empty,
			},
		]),
	);
	const config = GameConfigSchema.parse({
		...base,
		spaces: [
			...base.spaces.filter(({ uid }) => uid !== U.empty),
			{
				atmosphereUid: U.atmosphere,
				uid: U.empty,
				mask: [],
				title: "Empty",
				width: 3,
				height: 1,
				board: [],
			},
		],
	});
	await Effect.runPromise(
		Effect.scoped(
			Effect.gen(function* () {
				const f = yield* setupFx(config);
				f.startFn();
				const events = f.stepFn();
				expect(f.engine.readCheckpointFn().state.items).toEqual([]);
				expect(events.map(({ type }) => type)).toContain("space:reset");
				expect(events.map(({ type }) => type)).toContain("item:disappeared");
				expect(events.some(({ type }) => type === "item:spawned")).toBe(false);
				for (const event of events.filter(({ type }) => type === "item:removed"))
					expect(
						z
							.object({
								snapshot: z.object({
									itemUid: z.number(),
								}),
							})
							.parse(event).snapshot.itemUid,
					).not.toBe(U.reward);
			}),
		),
	);
});
it("does not publish a round-trip Space event or apply rejected Space outcomes", async () => {
	const config = configFn(
		tableFn([
			spaceFn({
				type: "space",
				spaceUid: U.room2,
			}),
			spaceFn({
				type: "space",
				spaceUid: U.home,
			}),
			{
				...spaceFn({
					type: "space",
					spaceUid: U.missingRoom3,
				}),
				available: U.ownerReward,
			},
		]),
	);
	const line = config.items[U.owner].production!.lines[0];
	if (line === undefined) throw new Error("Roundtrip fixture lost its recipe.");
	config.items[U.owner].production!.lines.push({
		...line,
		uid: 901,
		outcome: tableFn([
			{
				...spaceFn({
					type: "space",
					spaceUid: U.missingRoom3,
				}),
				available: U.ownerNighttime,
			},
		]),
	});
	await Effect.runPromise(
		Effect.scoped(
			Effect.gen(function* () {
				const f = yield* setupFx(config);
				f.startFn(901);
				expect(f.stepFn().some(({ type }) => type === "current-space:changed")).toBe(false);
				f.startFn();
				const events = f.stepFn(),
					after = f.engine.readCheckpointFn();
				expect(after.state.currentSpace).toBe(f.initial.state.currentSpace);
				expect(after.state.previousSpace).toBeUndefined();
				expect(events.some(({ type }) => type === "current-space:changed")).toBe(false);
				expect(
					after.state.spaces.some(({ creatingDef }) => creatingDef === U.missingRoom3),
				).toBe(false);
			}),
		),
	);
});
