import { Effect } from "effect";
import { isMatching, P } from "ts-pattern";
import { expect, it } from "vitest";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import type { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { StateItemSchema } from "~/game-persistence/schema/StateItemSchema";
import { createEngineFixtureFx } from "~test/engine-worker/support/createEngineFixtureFx";
import {
	createCaptureConfigFn,
	createIntervalPhaseConfigFn,
	IntervalPhaseUids as U,
	intervalFn,
	payOrder,
} from "./intervalPhase.test/fixture";

const startFx = Effect.fn(function* (config: GameConfigSchema.Type) {
	const engine = yield* createEngineFixtureFx({
		config: prepareGameConfigFn(config),
		preferences: {
			cheats: true,
			simpleMode: true,
		},
	});
	expect(
		engine.commandFn({
			op: "game.start",
			payload: {},
		}).outcome.kind,
	).toBe("ok");
	return {
		...engine,
		advanceFn: (steps: number) =>
			engine.commandFn({
				op: "simulation.advance",
				payload: {
					steps,
				},
			}),
	};
});
const removedFn = (events: readonly unknown[]) =>
	events.flatMap((event) =>
		isMatching(
			{
				type: "item:removed",
				snapshot: P._,
			},
			event,
		)
			? [
					StateItemSchema.parse(event.snapshot),
				]
			: [],
	);

it.each([
	[
		"Owner",
		true,
		1000,
	],
	[
		"Peer",
		false,
		900,
	],
] as const)(
	"captures a Peer paid during the Interval phase with its own turn frontier when the %s turn comes first",
	async (_first, ownerFirst, remainingMs) => {
		await Effect.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					const engine = yield* startFx(createCaptureConfigFn(ownerFirst));
					const reply = engine.advanceFn(1);
					expect(reply.outcome.kind).toBe("ok");
					expect(removedFn(reply.events)).toMatchObject([
						{
							itemUid: U.peer,
							schedule: {
								[U.peerInterval]: {
									remainingMs,
								},
							},
						},
					]);
					expect(engine.readCheckpointFn().state.items).toMatchObject([
						{
							itemUid: U.owner,
						},
					]);
				}),
			),
		);
	},
);

it("does not give a newborn the pending Interval turn of an owner retired earlier in the same phase", async () => {
	const config = createCaptureConfigFn(true);
	config.items[U.owner]!.interval = intervalFn(U.ownerInterval, 100, [
		payOrder,
		{
			type: "item",
			subject: "item",
			itemUid: U.newborn,
			quantity: {
				min: 1,
				max: 1,
			},
			placement: "drop",
		},
	]);
	config.items[U.peer]!.interval = intervalFn(U.peerInterval, 100);
	config.items[U.newborn]!.interval = intervalFn(U.newbornInterval, 100, [
		{
			type: "counter",
			counterUid: U.count,
			delta: 1,
		},
	]);
	await Effect.runPromise(
		Effect.scoped(
			Effect.gen(function* () {
				const engine = yield* startFx(config);
				const cutoff = engine.readCheckpointFn().identityCursor;
				expect(engine.advanceFn(1).outcome.kind).toBe("ok");
				const { items } = engine.readCheckpointFn().state;
				expect(items.some(({ itemUid }) => itemUid === U.peer)).toBe(false);
				const born = items.find(({ itemUid }) => itemUid === U.newborn);
				if (born === undefined) throw new Error("The Owner pulse spawned no newborn.");
				expect(born.id).toBeGreaterThan(cutoff);
				expect(born.counters?.[U.count]?.value).toBe(0);
				expect(born.schedule).toEqual({
					[U.newbornInterval]: {
						remainingMs: 100,
					},
				});
				expect(engine.advanceFn(1).outcome.kind).toBe("ok");
				expect(
					engine.readCheckpointFn().state.items.find(({ id }) => id === born.id)
						?.counters?.[U.count]?.value,
				).toBe(1);
			}),
		),
	);
});

// Fixed xoshiro128** vectors from the public [1,2,3,4] seed, not a TS RNG executor.
const seed = [
	1,
	2,
	3,
	4,
];
const twoWords = [
	12295,
	1029,
	1029,
	25165824,
];
it("keeps the pulse, issued identities and quantity draws of placement-blocked Interval attempts", async () => {
	const config = createIntervalPhaseConfigFn(
		[
			{
				itemUid: U.owner,
				x: 0,
				y: 0,
			},
			{
				itemUid: U.peer,
				x: 1,
				y: 0,
			},
			{
				itemUid: U.newborn,
				x: 0,
				y: 1,
			},
			{
				itemUid: U.newborn,
				x: 1,
				y: 1,
			},
		],
		{
			width: 2,
			height: 2,
		},
	);
	config.items[U.owner]!.interval = intervalFn(U.ownerInterval, 100, [
		{
			type: "counter",
			counterUid: U.count,
			delta: 1,
		},
		{
			type: "item",
			subject: "item",
			itemUid: U.newborn,
			quantity: {
				min: 1,
				max: 2,
			},
			placement: "drop",
		},
	]);
	// Due peers keep each failed attempt inside a dense identity-ordered agenda.
	config.items[U.peer]!.interval = intervalFn(U.peerInterval, 100);
	config.items[U.newborn]!.interval = intervalFn(U.newbornInterval, 100);
	await Effect.runPromise(
		Effect.scoped(
			Effect.gen(function* () {
				const engine = yield* startFx(config);
				const before = engine.readCheckpointFn();
				const owner = before.state.items.find(({ itemUid }) => itemUid === U.owner);
				if (owner === undefined) throw new Error("The blocked fixture lost its Owner.");
				expect(before.random).toEqual(seed);
				const reply = engine.advanceFn(2);
				expect(reply.outcome.kind).toBe("ok");
				expect(reply.events).toEqual([]);
				const after = engine.readCheckpointFn();
				// Each consumed pulse restarts the full period; rolled-back writes leave no Counter or revision.
				expect(after.state.items.find(({ id }) => id === owner.id)).toEqual(owner);
				expect(after.identityCursor).toBe(before.identityCursor + 2);
				expect(after.random).toEqual(twoWords);
			}),
		),
	);
});
