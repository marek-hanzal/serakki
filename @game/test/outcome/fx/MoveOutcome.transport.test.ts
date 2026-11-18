import { Effect } from "effect";
import { expect, it } from "vitest";
import { SettlementTestUids as S } from "~test/outcome/fx/OutcomeSettlement.test/fixture";
import { TransportTestUids as T, createConfigFn } from "./MoveOutcome.transport.test/fixture";
import { createEngineFixtureFx } from "~test/engine-worker/support/createEngineFixtureFx";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
const L = {
	returnPortal: 602,
} as const;

const setupFx = Effect.fn(function* (
	config: ReturnType<typeof createConfigFn>,
	sourceX: number,
	remoteStock = 0,
	viewedUid: number = S.initial,
) {
	config.start.initialSpaceUids = [
		S.initial,
		...(remoteStock
			? [
					S.remote,
				]
			: []),
		...(viewedUid !== S.initial
			? [
					viewedUid,
				]
			: []),
	];
	const initialRoom = config.spaces.find(({ uid }) => uid === S.initial),
		remote = config.spaces.find(({ uid }) => uid === S.remote);
	if (initialRoom === undefined || remote === undefined)
		throw new Error("Transport fixture lost its Boards.");
	initialRoom.board = [
		{
			itemUid: S.owner,
			x: sourceX,
			y: 0,
		},
		{
			itemUid: T.portal,
			x: sourceX === 0 ? 1 : 0,
			y: 0,
		},
	];
	remote.board = Array.from(
		{
			length: remoteStock,
		},
		(_, x) => ({
			itemUid: S.reward,
			x,
			y: 0,
		}),
	);
	const prepared = prepareGameConfigFn(config);
	const boot = yield* createEngineFixtureFx({
		config: prepared,
	});
	expect(
		boot.commandFn({
			op: "game.start",
			payload: {},
		}).outcome.kind,
	).toBe("ok");
	const born = boot.readCheckpointFn();
	const source = born.state.items.find(({ itemUid }) => itemUid === S.owner);
	const receiver = born.state.items.find(({ itemUid }) => itemUid === T.portal);
	const viewed = born.state.spaces.find(
		({ ownerId, creatingDef }) => ownerId === 0 && creatingDef === viewedUid,
	);
	if (source === undefined || receiver === undefined || viewed === undefined)
		throw new Error("Transport fixture lost its owners.");
	const engine =
		viewedUid === S.initial
			? boot
			: yield* createEngineFixtureFx({
					config: prepared,
					initial: {
						kind: "restore",
						checkpoint: {
							...born,
							state: {
								...born.state,
								currentSpace: viewed.id,
							},
						},
					},
				});
	return {
		engine,
		source,
		receiver,
		before: engine.readCheckpointFn(),
		prepared,
	};
});
const advanceFn = (fixture: Effect.Success<ReturnType<typeof setupFx>>, steps = 1) => {
	expect(
		fixture.engine.commandFn({
			op: "production.start",
			payload: {
				origin: {
					kind: "tool",
				},
				ownerItemId: fixture.source.id,
				productionUid: S.run,
			},
		}).outcome.kind,
	).toBe("ok");
	const reply = fixture.engine.commandFn({
		op: "simulation.advance",
		payload: {
			steps,
		},
	});
	expect(reply.outcome.kind).toBe("ok");
	return reply;
};

it("autonomous transport uses the actual destination center independently of the viewed Space", async () => {
	const config = createConfigFn(
		{
			type: "space",
			spaceUid: S.remote,
		},
		9,
	);
	config.items[S.reward].interactions = [
		{
			uid: L.returnPortal,
			on: "receive" as const,
			selector: {
				type: "any",
			},
			dragged: {
				type: "roll-set",
				sets: [
					{
						type: "roll",
						weight: 1,
						roll: [
							{
								chance: 1,
								outcome: [
									{
										type: "item",
										subject: "self",
										placement: "drop",
										destination: {
											type: "space",
											spaceUid: S.initial,
										},
									},
								],
							},
						],
					},
				],
			},
		},
	];
	await Effect.runPromise(
		Effect.scoped(
			Effect.gen(function* () {
				const fixture = yield* setupFx(config, 0, 1, S.room9);
				advanceFn(fixture);
				const { state } = fixture.engine.readCheckpointFn();
				const remote = state.spaces.find(
					({ ownerId, creatingDef }) => ownerId === 0 && creatingDef === S.remote,
				);
				if (remote === undefined)
					throw new Error("Transport did not initialize its destination.");
				expect(state.items.find(({ id }) => id === fixture.source.id)?.location).toEqual({
					space: remote.id,
					position: {
						x: 4,
						y: 0,
					},
				});
				expect(state.currentSpace).toBe(fixture.before.state.currentSpace);
				expect(state.previousSpace).toBeUndefined();
			}),
		),
	);
});
it("keeps a ready Job waiting when its only receiver destination is full", async () => {
	await Effect.runPromise(
		Effect.scoped(
			Effect.gen(function* () {
				const fixture = yield* setupFx(
					createConfigFn(
						{
							type: "space",
							spaceUid: S.remote,
						},
						2,
					),
					0,
					2,
				);
				const reply = advanceFn(fixture, 2);
				const { state } = fixture.engine.readCheckpointFn();
				expect(state.jobs).toMatchObject([
					{
						ownerItemId: fixture.source.id,
						remainingMs: 0,
					},
				]);
				expect(state.items).toEqual(fixture.before.state.items);
				expect(reply.events).toEqual([]);
			}),
		),
	);
});
it("rejects the chosen full receiver without trying the neighboring empty cell", async () => {
	await Effect.runPromise(
		Effect.scoped(
			Effect.gen(function* () {
				const fixture = yield* setupFx(createConfigFn(), 1, 3);
				const reply = advanceFn(fixture);
				const { state } = fixture.engine.readCheckpointFn();
				expect(state.items).toEqual(fixture.before.state.items);
				expect(
					state.items.find(({ id }) => id === fixture.source.id)?.location.position.x,
				).toBe(1);
				expect(state.jobs).toMatchObject([
					{
						ownerItemId: fixture.source.id,
						remainingMs: 0,
					},
				]);
				expect(reply.events).toEqual([]);
			}),
		),
	);
});
it("abandons provisional Inventory initialization when its template leaves no transport cell", async () => {
	const config = createConfigFn({
		type: "inventory",
		spaceUid: T.room,
	});
	const room = config.spaces.find(({ uid }) => uid === T.room);
	if (room === undefined) throw new Error("Transport fixture lost its Inventory template.");
	room.board = [
		{
			itemUid: S.reward,
			x: 0,
			y: 0,
		},
		{
			itemUid: S.reward,
			x: 1,
			y: 0,
		},
	];
	await Effect.runPromise(
		Effect.scoped(
			Effect.gen(function* () {
				const fixture = yield* setupFx(config, 1);
				const reply = advanceFn(fixture);
				const after = fixture.engine.readCheckpointFn();
				expect(after.state.items).toEqual(fixture.before.state.items);
				expect(after.state.spaces).toEqual(fixture.before.state.spaces);
				expect(after.state.jobs).toMatchObject([
					{
						ownerItemId: fixture.source.id,
						remainingMs: 0,
					},
				]);
				expect(after.identityCursor).toBeGreaterThan(fixture.before.identityCursor);
				expect(reply.events).toEqual([]);
			}),
		),
	);
});
