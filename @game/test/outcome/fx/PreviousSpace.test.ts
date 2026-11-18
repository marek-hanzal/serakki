import type { OutcomePlanSchema } from "~/outcome/schema/OutcomePlanSchema";
import { z } from "zod";
import { Effect } from "effect";
import { expect, it } from "vitest";
import { createEngineFixtureFx } from "~test/engine-worker/support/createEngineFixtureFx";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import {
	configFn,
	tableFn,
	spaceFn,
	itemOutcome,
	SettlementTestUids as U,
} from "./OutcomeSettlement.test/fixture";
const previous = spaceFn("previous");
const P = {
	toB: 801,
	mixed: 802,
	home: 803,
	roundTrip: 804,
	blocked: 805,
	first: 806,
} as const;
const setupFx = Effect.fn(function* (width = 3, duration = 0) {
	const config = configFn(
		tableFn([
			previous,
		]),
		width,
	);
	config.start.initialSpaceUids = [
		U.home,
		U.room2,
		U.room4,
		U.room7,
		U.room9,
	];
	const home = config.spaces.find(({ uid }) => uid === U.home);
	if (home === undefined) throw new Error("Previous fixture has no home.");
	home.board = [
		{
			itemUid: U.owner,
			x: 0,
			y: 0,
		},
	];
	const line = config.items[U.owner].production!.lines[0];
	line.runtimeMs = duration;
	const recipes: [
		number,
		OutcomePlanSchema.Type,
	][] = [
		[
			P.toB,
			tableFn([
				spaceFn({
					type: "space",
					spaceUid: U.room7,
				}),
			]),
		],
		[
			P.mixed,
			{
				type: "roll" as const,
				roll: [
					{
						chance: 1,
						outcome: [
							spaceFn({
								type: "space",
								spaceUid: U.room9,
							}),
							previous,
						],
					},
					{
						chance: 1,
						outcome: [
							previous,
						],
					},
				],
			},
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
			P.roundTrip,
			tableFn([
				previous,
				spaceFn({
					type: "space",
					spaceUid: U.home,
				}),
			]),
		],
		[
			P.blocked,
			tableFn([
				previous,
				itemOutcome,
			]),
		],
		[
			P.first,
			tableFn([
				spaceFn({
					type: "space",
					spaceUid: U.room4,
				}),
				previous,
				itemOutcome,
			]),
		],
	];
	for (const [uid, outcome] of recipes)
		config.items[U.owner].production!.lines.push({
			...line,
			uid,
			runtimeMs: 0,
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
	const owner = initial.state.items[0];
	if (owner === undefined) throw new Error("Previous fixture has no owner.");
	const roomFn = (uid: number) => {
		const row = initial.state.spaces.find(
			({ ownerId, creatingDef }) => ownerId === 0 && creatingDef === uid,
		);
		if (row === undefined) throw new Error("Previous fixture has no requested room.");
		return row.id;
	};
	const finishFn = (uid: number) => {
		expect(
			engine.commandFn({
				op: "production.start",
				payload: {
					origin: {
						kind: "tool",
					},
					ownerItemId: owner.id,
					productionUid: uid,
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
	return {
		engine,
		owner,
		initial,
		roomFn,
		finishFn,
		prepared,
	};
});
it("starts without history and skips unavailable navigation while settling other outcomes", async () => {
	await Effect.runPromise(
		Effect.scoped(
			Effect.gen(function* () {
				const { engine, owner, initial, roomFn, finishFn } = yield* setupFx();
				expect(initial.state.previousSpace).toBeUndefined();
				expect(
					eventTagsFn(finishFn(U.run).events).some(
						({ type }) => type === "current-space:changed",
					),
				).toBe(false);
				expect(engine.readCheckpointFn().state.previousSpace).toBeUndefined();
				finishFn(P.first);
				const final = engine.readCheckpointFn();
				expect(final.state).toMatchObject({
					currentSpace: roomFn(U.room4),
					previousSpace: roomFn(U.home),
				});
				expect(final.state.items.map(({ itemUid }) => itemUid)).toEqual([
					U.owner,
					U.reward,
				]);
				expect(final.state.items.find(({ id }) => id === owner.id)).toEqual(owner);
			}),
		),
	);
});
it("toggles A → B → A and keeps the return destination through save and a fresh loaded session", async () => {
	await Effect.runPromise(
		Effect.scoped(
			Effect.gen(function* () {
				const { engine, owner, roomFn, finishFn, prepared } = yield* setupFx();
				finishFn(P.toB);
				expect(engine.readCheckpointFn().state).toMatchObject({
					currentSpace: roomFn(U.room7),
					previousSpace: roomFn(U.home),
				});
				finishFn(U.run);
				const saved = engine.readCheckpointFn();
				expect(saved.state).toMatchObject({
					currentSpace: roomFn(U.home),
					previousSpace: roomFn(U.room7),
				});
				const loaded = yield* createEngineFixtureFx({
					config: prepared,
					initial: {
						kind: "restore",
						checkpoint: saved,
					},
				});
				expect(loaded.readCheckpointFn()).toEqual(saved);
				expect(
					loaded.commandFn({
						op: "production.start",
						payload: {
							origin: {
								kind: "tool",
							},
							ownerItemId: owner.id,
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
				expect(loaded.readCheckpointFn().state).toMatchObject({
					currentSpace: roomFn(U.room7),
					previousSpace: roomFn(U.home),
				});
			}),
		),
	);
});
it("uses committed history throughout mixed rolls and records only their final transition", async () => {
	await Effect.runPromise(
		Effect.scoped(
			Effect.gen(function* () {
				const { engine, roomFn, finishFn } = yield* setupFx();
				finishFn(P.toB);
				const returned = finishFn(P.mixed);
				expect(engine.readCheckpointFn().state).toMatchObject({
					currentSpace: roomFn(U.home),
					previousSpace: roomFn(U.room7),
				});
				expect(
					eventTagsFn(returned.events).filter(
						({ type }) => type === "current-space:changed",
					),
				).toEqual([
					{
						type: "current-space:changed",
						previousSpace: roomFn(U.room7),
						currentSpace: roomFn(U.home),
					},
				]);
				finishFn(P.home);
				const roundTrip = finishFn(P.roundTrip);
				expect(engine.readCheckpointFn().state).toMatchObject({
					currentSpace: roomFn(U.home),
					previousSpace: roomFn(U.room7),
				});
				expect(
					eventTagsFn(roundTrip.events).some(
						({ type }) => type === "current-space:changed",
					),
				).toBe(false);
			}),
		),
	);
});
it("resolves the return at job completion, after navigation changed since the job started", async () => {
	await Effect.runPromise(
		Effect.scoped(
			Effect.gen(function* () {
				const { engine, owner, roomFn } = yield* setupFx(3, 300);
				expect(
					engine.commandFn({
						op: "production.start",
						payload: {
							origin: {
								kind: "tool",
							},
							ownerItemId: owner.id,
							productionUid: U.run,
						},
					}).outcome.kind,
				).toBe("ok");
				expect(
					engine.commandFn({
						op: "simulation.advance",
						payload: {
							steps: 1,
						},
					}).outcome.kind,
				).toBe("ok");
				expect(engine.readCheckpointFn().state.previousSpace).toBeUndefined();
				for (const uid of [
					U.room2,
					U.room4,
				])
					expect(
						engine.commandFn({
							op: "studio.showSpace",
							payload: {
								space: roomFn(uid),
							},
						}).outcome.kind,
					).toBe("ok");
				expect(
					engine.commandFn({
						op: "simulation.advance",
						payload: {
							steps: 3,
						},
					}).outcome.kind,
				).toBe("ok");
				expect(engine.readCheckpointFn().state).toMatchObject({
					jobs: [],
					currentSpace: roomFn(U.room2),
					previousSpace: roomFn(U.room4),
				});
			}),
		),
	);
});
it("preserves existing history and publishes nothing when a later placement rolls the return back", async () => {
	await Effect.runPromise(
		Effect.scoped(
			Effect.gen(function* () {
				const { engine, roomFn, finishFn } = yield* setupFx(1);
				finishFn(P.toB);
				const before = engine.readCheckpointFn();
				const rejected = finishFn(P.blocked);
				const after = engine.readCheckpointFn();
				expect(after.state).toMatchObject({
					currentSpace: roomFn(U.room7),
					previousSpace: roomFn(U.home),
				});
				expect(after.state.items).toEqual(before.state.items);
				expect(after.state.jobs).toMatchObject([
					{
						remainingMs: 0,
					},
				]);
				expect(rejected.events).toEqual([]);
			}),
		),
	);
});

function eventTagsFn(events: readonly unknown[]) {
	return z
		.array(
			z
				.object({
					type: z.string(),
				})
				.catchall(z.unknown()),
		)
		.parse(events);
}
