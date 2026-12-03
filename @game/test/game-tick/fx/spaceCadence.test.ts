import { withTestSpaceEntrancesFn } from "~test/game-config/support/withTestSpaceEntrancesFn";
import { expect, it } from "@effect/vitest";
import { Effect } from "effect";
import {
	createEngineFixtureFx,
	createStartedEngineFixtureFx,
} from "~test/engine-worker/support/createEngineFixtureFx";
import { createTestConfigFn } from "~test/game-config/support/createTestConfigFn";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";

const U = {
	worker: 101,
	home: 201,
	room2: 202,
	run: 301,
	interval: 302,
	phase: 303,
	energy: 304,
} as const;
/** One long-running, scheduled, Counter-owning worker in each of two initialized rooms. */
const authored = createTestConfigFn({
	start: {
		timeOfDayMs: 43_200_000,
		currentSpaceUid: U.home,
	},
	counters: [
		{
			uid: U.energy,
			title: "Energy",
		},
	],
	items: [
		{
			uid: U.worker,
			ui: "production",
			production: {
				lines: [
					{
						uid: U.run,
						title: "Run",
						input: [],
						outcome: {
							type: "sequence",
							outcome: [],
						},
						runtimeMs: 100_000,
					},
				],
			},
			interval: [
				{
					uid: U.interval,
					intervalMs: 100,
					type: "sequence",
					outcome: [],
				},
				{
					uid: U.phase,
					intervalMs: 100_000,
					type: "sequence",
					outcome: [],
				},
			],
			counters: [
				{
					uid: U.energy,
					min: 0,
					max: 10,
					initial: 10,
				},
			],
		},
	],
	spaces: [
		U.home,
		U.room2,
	].map((uid) => ({
		uid,
		width: 3,
		height: 2,
		board: [
			{
				itemUid: U.worker,
				x: 0,
				y: 0,
			},
		],
	})),
});
const prepared = prepareGameConfigFn(
	withTestSpaceEntrancesFn(authored, [
		U.room2,
	]),
);

const setupFx = Effect.fn(function* () {
	const engine = yield* createStartedEngineFixtureFx({
		config: prepared,
	});
	const owners = engine.readCheckpointFn().state.items;
	for (const owner of owners) engine.resultFn(engine.startLineFn(owner.id, U.run));
	return {
		engine,
		owners,
		checkpoint: engine.readCheckpointFn(),
	};
});

it.effect("credits every initialized room exactly once per fixed step", () =>
	Effect.gen(function* () {
		const { engine, owners } = yield* setupFx();
		engine.resultFn(engine.advanceFn(5));
		const { state } = engine.readCheckpointFn();
		for (const owner of owners) {
			expect(
				state.jobs.find(({ ownerItemId }) => ownerItemId === owner.id)?.remainingMs,
			).toBe(99500);
			expect(state.items.find(({ id }) => id === owner.id)?.schedule).toEqual({
				[U.interval]: {
					remainingMs: 100,
				},
				[U.phase]: {
					remainingMs: 99500,
				},
			});
			expect(state.items.find(({ id }) => id === owner.id)?.counters?.[U.energy]).toEqual({
				min: 0,
				max: 10,
				value: 10,
			});
		}
		expect(state.timeOfDayMs).toBe(43_211_250);
	}),
);

it.effect("preserves all-room progress through JSON save/load and navigation", () =>
	Effect.gen(function* () {
		const { engine, owners, checkpoint } = yield* setupFx();
		engine.resultFn(engine.advanceFn(7));
		const saved = engine.readCheckpointFn();
		const loaded = yield* createEngineFixtureFx({
			config: prepared,
			initial: {
				kind: "restore",
				checkpoint: saved,
			},
		});
		expect(loaded.readCheckpointFn()).toEqual(saved);
		loaded.resultFn(loaded.advanceFn(18));
		const resumed = loaded.readCheckpointFn();
		const grouped = yield* createEngineFixtureFx({
			config: prepared,
			initial: {
				kind: "restore",
				checkpoint,
			},
		});
		grouped.resultFn(grouped.advanceFn(25));
		const whole = grouped.readCheckpointFn();
		expect(resumed.state).toEqual(whole.state);
		expect(resumed.random).toEqual(whole.random);
		expect(resumed.identityCursor).toBe(whole.identityCursor);
		expect(resumed.sequence).toBe(whole.sequence + 1);
		const remote = resumed.state.spaces.find(
			({ ownerId, creatingDef }) => ownerId === 0 && creatingDef === U.room2,
		);
		if (remote === undefined) throw new Error("Cadence fixture lost its remote room.");
		loaded.resultFn(
			loaded.commandFn({
				op: "space.select",
				payload: {
					space: remote.id,
				},
			}),
		);
		loaded.resultFn(loaded.advanceFn());
		const entered = loaded.readCheckpointFn();
		for (const owner of owners) {
			expect(
				entered.state.jobs.find(({ ownerItemId }) => ownerItemId === owner.id)?.remainingMs,
			).toBe(97400);
			expect(
				entered.state.items.find(({ id }) => id === owner.id)?.schedule?.[U.phase]
					.remainingMs,
			).toBe(97400);
		}
	}),
);
