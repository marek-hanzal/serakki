import { interactionCheckpointFn } from "~test/item-apply-receive/support/createInteractionTestConfig";
import { SettlementTestUids as S } from "~test/outcome/fx/OutcomeSettlement.test/fixture";
import { TransportTestUids as T } from "./MoveOutcome.transport.test/fixture";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { Effect } from "effect";
import { expect, it } from "vitest";
import { useGameFx } from "~test/support/useGameFx";
import { advanceRuntimeElapsedFx } from "~/game-tick/fx/advanceRuntimeElapsedFx";
import { startLineFx } from "~/production-job/fx/startLineFx";
import {
	createConfigFn,
	spawnFx,
	validateFx,
	readFx,
	saveFx,
	applyFx,
} from "./MoveOutcome.transport.test/fixture";

const L = {
	returnPortal: 602,
} as const;

it("autonomous transport uses the actual destination center independently of the viewed Space", () => {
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
	const result = Effect.runSync(
		Effect.gen(function* () {
			const source = yield* spawnFx(S.owner, 0);
			const receiver = yield* spawnFx(T.portal, 1);
			yield* spawnFx(S.reward, 0, S.remote);
			yield* applyFx(source.id);
			return {
				...(yield* readFx),
				source,
				receiver,
			};
		}).pipe(
			useGameFx({
				config,
				checkpoint: interactionCheckpointFn({
					cheats: {
						everEnabled: false,
						speedUpGameplay: false,
					},
					time: 720,
					currentSpace: 2,
					spaces: [
						{
							id: 1,
							ownerId: 0,
							creatingDef: S.initial,
							activeDef: S.initial,
						},
						{
							id: 2,
							ownerId: 0,
							creatingDef: S.room9,
							activeDef: S.room9,
						},
					],
					items: [],
					jobs: [],
				}),
			}),
		),
	);
	expect(result.runtime.items.find(({ id }) => id === result.source.id)?.location).toEqual({
		space: readSpaceInstanceIdFn({
			spaces: result.runtime.spaces,
			spaceUid: S.remote,
		}),
		position: {
			x: 4,
			y: 0,
		},
	});
	expect(result.runtime.currentSpace).toBe(
		readSpaceInstanceIdFn({
			spaces: result.runtime.spaces,
			spaceUid: S.room9,
		}),
	);
	expect(result.runtime.previousSpace).toBeUndefined();
});

it("keeps a ready Job waiting when its only receiver destination is full", () => {
	const result = Effect.runSync(
		Effect.gen(function* () {
			yield* validateFx;
			const source = yield* spawnFx(S.owner, 0);
			const receiver = yield* spawnFx(T.portal, 1);
			for (const x of [
				0,
				1,
			])
				yield* spawnFx(S.reward, x, S.remote);
			yield* startLineFx({
				ownerItemId: source.id,
				productionUid: S.run,
			});
			const before = yield* readFx;
			yield* advanceRuntimeElapsedFx({
				elapsedMs: 200,
			});
			return {
				source,
				receiver,
				before,
				after: yield* readFx,
				saved: yield* saveFx,
			};
		}).pipe(
			useGameFx({
				config: createConfigFn(
					{
						type: "space",
						spaceUid: S.remote,
					},
					2,
				),
			}),
		),
	);
	expect(result.before.runtime.jobs).toHaveLength(1);
	expect(result.after.runtime.jobs).toMatchObject([
		{
			ownerItemId: result.source.id,
			remainingMs: 0,
		},
	]);

	expect(result.after.runtime.items).toEqual(result.before.runtime.items);
	expect(
		result.saved.state.items.find((item) => item.id === result.source.id)?.location,
	).toMatchObject({
		space: result.source.location.space,
		position: {
			x: 0,
			y: 0,
		},
	});
	expect(result.after.events.filter((event) => event.type === "job:completed")).toHaveLength(0);
	expect(
		result.after.events.some(
			(event) => event.type === "item:moved" || event.type === "item:interacted",
		),
	).toBe(false);
});
it("rejects the chosen full receiver without trying the neighboring empty cell", () => {
	const result = Effect.runSync(
		Effect.gen(function* () {
			yield* validateFx;
			const source = yield* spawnFx(S.owner, 1);
			const receiver = yield* spawnFx(T.portal, 0);
			for (const x of [
				0,
				1,
				2,
			])
				yield* spawnFx(S.reward, x, S.remote);
			const before = yield* readFx;
			const attempt = yield* Effect.result(applyFx(source.id));
			expect(attempt).toMatchObject({
				_tag: "Failure",
				failure: {
					_tag: "DropDestinationUnavailableError",
				},
			});
			return {
				source,
				receiver,
				before,
				after: yield* readFx,
				saved: yield* saveFx,
			};
		}).pipe(
			useGameFx({
				config: createConfigFn(),
			}),
		),
	);
	expect(
		result.saved.state.items.find((item) => item.id === result.source.id)?.location,
	).toMatchObject({
		space: result.source.location.space,
		position: {
			x: 1,
			y: 0,
		},
	});
	expect(result.after.runtime.items.find((item) => item.id === result.receiver.id)).toBe(
		result.before.runtime.items.find((item) => item.id === result.receiver.id),
	);
	expect(result.after.events).toEqual([]);
});
it("abandons provisional Inventory initialization when its template leaves no transport cell", () => {
	const config = createConfigFn({
		type: "inventory",
		spaceUid: T.room,
	});
	config.spaces.find(({ uid }) => uid === T.room)!.board = [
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
	const result = Effect.runSync(
		Effect.gen(function* () {
			yield* validateFx;
			const source = yield* spawnFx(S.owner, 1);
			const receiver = yield* spawnFx(T.portal, 0);
			const before = yield* readFx;
			const attempt = yield* Effect.result(applyFx(source.id));
			expect(attempt).toMatchObject({
				_tag: "Failure",
				failure: {
					_tag: "DropDestinationUnavailableError",
				},
			});
			return {
				source,
				receiver,
				before,
				after: yield* readFx,
				saved: yield* saveFx,
			};
		}).pipe(
			useGameFx({
				config,
			}),
		),
	);
	expect(result.saved.state.items).toHaveLength(2);
	expect(result.saved.state.spaces).toEqual(result.before.runtime.spaces);
	expect(result.after.runtime.items.find((item) => item.id === result.receiver.id)).toBe(
		result.before.runtime.items.find((item) => item.id === result.receiver.id),
	);
	expect(
		result.saved.state.items.find((item) => item.id === result.source.id)?.location,
	).toMatchObject({
		space: result.source.location.space,
		position: {
			x: 1,
			y: 0,
		},
	});
	expect(result.after.events).toEqual([]);
});
