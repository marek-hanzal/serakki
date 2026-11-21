import { expect, it } from "@effect/vitest";
import { Effect } from "effect";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import {
	createEngineFixtureFx,
	createStartedEngineFixtureFx,
} from "~test/engine-worker/support/createEngineFixtureFx";
import { tableFn } from "~test/outcome/fx/OutcomeSettlement.test/fixture";
import { TransportTestUids as T, createConfigFn } from "./MoveOutcome.transport.test/fixture";
const L = {
	returnPortal: 602,
} as const;

const setupFx = Effect.fn(function* (
	config: ReturnType<typeof createConfigFn>,
	sourceX: number,
	remoteStock = 0,
	viewedUid: number = T.initial,
) {
	config.start.initialSpaceUids = [
		T.initial,
		...(remoteStock
			? [
					T.remote,
				]
			: []),
		...(viewedUid !== T.initial
			? [
					viewedUid,
				]
			: []),
	];
	const initialRoom = config.spaces.find(({ uid }) => uid === T.initial),
		remote = config.spaces.find(({ uid }) => uid === T.remote);
	if (initialRoom === undefined || remote === undefined)
		throw new Error("Transport fixture lost its Boards.");
	initialRoom.board = [
		{
			itemUid: T.owner,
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
			itemUid: T.reward,
			x,
			y: 0,
		}),
	);
	const prepared = prepareGameConfigFn(config);
	const boot = yield* createStartedEngineFixtureFx({
		config: prepared,
	});
	const born = boot.readCheckpointFn();
	const source = born.state.items.find(({ itemUid }) => itemUid === T.owner);
	const receiver = born.state.items.find(({ itemUid }) => itemUid === T.portal);
	const viewed = born.state.spaces.find(
		({ ownerId, creatingDef }) => ownerId === 0 && creatingDef === viewedUid,
	);
	if (source === undefined || receiver === undefined || viewed === undefined)
		throw new Error("Transport fixture lost its owners.");
	const engine =
		viewedUid === T.initial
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
/** Starts the owner's Line and completes it in the next step. */
const runFn = (fixture: Effect.Success<ReturnType<typeof setupFx>>) => {
	fixture.engine.resultFn(fixture.engine.startLineFn(fixture.source.id, T.run));
	const reply = fixture.engine.advanceFn();
	fixture.engine.resultFn(reply);
	return reply;
};

it.effect(
	"autonomous transport uses the actual destination center independently of the viewed Space",
	() =>
		Effect.gen(function* () {
			const config = createConfigFn(
				{
					type: "space",
					spaceUid: T.remote,
				},
				9,
			);
			config.items[T.reward].interactions = [
				{
					uid: L.returnPortal,
					on: "receive" as const,
					selector: {
						type: "any",
					},
					dragged: tableFn([
						{
							type: "item",
							subject: "self",
							placement: "drop",
							destination: {
								type: "space",
								spaceUid: T.initial,
							},
						},
					]),
				},
			];
			const fixture = yield* setupFx(config, 0, 1, T.room9);
			runFn(fixture);
			const { state } = fixture.engine.readCheckpointFn();
			const remote = state.spaces.find(
				({ ownerId, creatingDef }) => ownerId === 0 && creatingDef === T.remote,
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
);
it.effect("rejects the chosen full receiver without trying the neighboring empty cell", () =>
	Effect.gen(function* () {
		const fixture = yield* setupFx(createConfigFn(), 1, 3);
		const reply = runFn(fixture);
		const { state } = fixture.engine.readCheckpointFn();
		expect(state.items).toEqual(fixture.before.state.items);
		expect(state.items.find(({ id }) => id === fixture.source.id)?.location.position.x).toBe(1);
		expect(state.jobs).toMatchObject([
			{
				ownerItemId: fixture.source.id,
				remainingMs: 0,
			},
		]);
		expect(reply.events).toEqual([]);
	}),
);
it.effect(
	"abandons provisional Inventory initialization when its template leaves no transport cell",
	() =>
		Effect.gen(function* () {
			const config = createConfigFn({
				type: "inventory",
				spaceUid: T.room,
			});
			const room = config.spaces.find(({ uid }) => uid === T.room);
			if (room === undefined)
				throw new Error("Transport fixture lost its Inventory template.");
			room.board = [
				{
					itemUid: T.reward,
					x: 0,
					y: 0,
				},
				{
					itemUid: T.reward,
					x: 1,
					y: 0,
				},
			];
			const fixture = yield* setupFx(config, 1);
			const reply = runFn(fixture);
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
);
