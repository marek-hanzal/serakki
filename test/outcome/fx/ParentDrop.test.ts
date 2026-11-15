import { Effect } from "effect";
import { match } from "ts-pattern";
import { expect, it } from "vitest";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { RuntimeIdSchema } from "~/runtime-identity/schema/RuntimeIdSchema";
import { GameConfigFx } from "~/game-config/context/GameConfigFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { RuntimeStoreFx } from "~/game-runtime/context/RuntimeStoreFx";
import { CommittedTransitionsFx } from "~/game-runtime/context/CommittedTransitionsFx";
import { modifyRuntimeFx } from "~/game-runtime/fx/modifyRuntimeFx";
import { resolveSpaceInstanceFx } from "~/space/fx/resolveSpaceInstanceFx";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { relocateBoardItemFx } from "~/item-placement/fx/relocateBoardItemFx";
import { startLineFx } from "~/production-job/fx/startLineFx";
import { advanceRuntimeElapsedFx } from "~/game-tick/fx/advanceRuntimeElapsedFx";
import { SimulationStepMs } from "~/simulation-time/constant/SimulationStepMs";
import { CheckpointSchema } from "~/game-persistence/schema/CheckpointSchema";
import { resolveOutcomeTableFx } from "~/outcome/fx/resolveOutcomeTableFx";
import { applyOutcomeTableFx } from "~/outcome/fx/applyOutcomeTableFx";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { useGameFx } from "~test/support/useGameFx";
import {
	configFn,
	tableFn,
	originFn,
	itemOutcome,
	SettlementTestUids as U,
} from "./OutcomeSettlement.test/fixture";

const exit = {
	type: "item",
	subject: "self",
	placement: "drop",
	destination: {
		type: "parent",
	},
} as const;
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
const advanceFx = advanceRuntimeElapsedFx({
	elapsedMs: SimulationStepMs,
});
const roomFx = (ownerItemId: RuntimeIdSchema.Type) =>
	modifyRuntimeFx((runtime) =>
		Effect.gen(function* () {
			const resolved = yield* resolveSpaceInstanceFx({
				runtime,
				spaceUid: U.room2,
				ownerItemId,
			});
			if (resolved === undefined) return yield* Effect.die("Expected an Inventory owner");
			return [
				resolved.space,
				resolved.runtime,
				[],
			] as const;
		}),
	);
const moveFx = (itemId: RuntimeIdSchema.Type, space: RuntimeIdSchema.Type, x = 0) =>
	modifyRuntimeFx((runtime) =>
		Effect.gen(function* () {
			const moved = yield* relocateBoardItemFx({
				itemId,
				originItemId: itemId,
				origin: {
					space,
					position: {
						x,
						y: 0,
					},
				},
				runtime,
			});
			return [
				undefined,
				moved.runtime,
				moved.events,
			] as const;
		}),
	);
const spawnFx = (spaceUid: IdSchema.Type, ownerItemId?: RuntimeIdSchema.Type, x = 0) =>
	spawnItemFx({
		itemUid: U.owner,
		spaceUid,
		ownerItemId,
		position: {
			x,
			y: 0,
		},
	});

it("returns exact Self from its saved Inventory beside its moved owner, one nested level at a time, without navigation", async () => {
	const setup = await Effect.runPromise(
		Effect.gen(function* () {
			const bagA = yield* spawnFx(U.home);
			const bagB = yield* spawnFx(U.home, undefined, 1);
			const roomA = yield* roomFx(bagA.id);
			const roomB = yield* roomFx(bagB.id);
			const dwarf = yield* spawnFx(U.room2, bagA.id);
			yield* moveFx(bagA.id, roomB, 1);
			// History and presentation do not own the physical parent destination.
			yield* modifyRuntimeFx((runtime) =>
				Effect.succeed([
					undefined,
					{
						...runtime,
						previousSpace: roomA,
					},
					[],
				] as const),
			);
			const checkpoint = yield* (yield* RuntimeStoreFx).readCheckpoint;
			return {
				checkpoint: CheckpointSchema.parse(JSON.parse(JSON.stringify(checkpoint))),
				bagAId: bagA.id,
				bagBId: bagB.id,
				dwarfId: dwarf.id,
			};
		}).pipe(
			useGameFx({
				config,
			}),
		),
	);
	await Effect.runPromise(
		Effect.gen(function* () {
			const before = yield* readRuntimeFx();
			expect(yield* (yield* RuntimeStoreFx).readCheckpoint).toEqual(setup.checkpoint);
			const dwarf = before.items.find(({ id }) => id === setup.dwarfId);
			const roomB = readSpaceInstanceIdFn({
				spaces: before.spaces,
				spaceUid: U.room2,
				ownerItemId: setup.bagBId,
			});
			expect(roomB).toBeDefined();
			yield* startLineFx({
				ownerItemId: setup.dwarfId,
				productionUid: U.run,
			});
			yield* advanceFx;
			const first = yield* readRuntimeFx();
			expect(first.items.find(({ id }) => id === setup.dwarfId)).toMatchObject({
				id: dwarf?.id,
				counters: dwarf?.counters,
				location: {
					space: roomB,
					position: {
						x: 0,
						y: 0,
					},
				},
			});
			expect(first.items.find(({ id }) => id === setup.bagAId)?.location.space).toBe(roomB);
			yield* startLineFx({
				ownerItemId: setup.dwarfId,
				productionUid: U.run,
			});
			yield* advanceFx;
			const second = yield* readRuntimeFx();
			expect(second.items.find(({ id }) => id === setup.dwarfId)).toMatchObject({
				counters: dwarf?.counters,
				location: {
					space: originFn(before).space,
					position: {
						x: 0,
						y: 0,
					},
				},
			});
			expect(second.currentSpace).toBe(before.currentSpace);
			expect(second.previousSpace).toBe(before.previousSpace);
			expect(second.items.map(({ id }) => id).sort((left, right) => left - right)).toEqual(
				[
					setup.bagAId,
					setup.bagBId,
					setup.dwarfId,
				].sort((left, right) => left - right),
			);
		}).pipe(
			useGameFx({
				config,
				checkpoint: setup.checkpoint,
			}),
		),
	);
});

it("blocks a full parent atomically, keeps ready work, then retries using the owner's current global Board", async () => {
	await Effect.runPromise(
		Effect.gen(function* () {
			const bag = yield* spawnFx(U.home);
			const home = originFn(yield* readRuntimeFx());
			yield* roomFx(bag.id);
			const dwarf = yield* spawnFx(U.room2, bag.id);
			const remote = yield* modifyRuntimeFx((runtime) =>
				Effect.gen(function* () {
					const resolved = yield* resolveSpaceInstanceFx({
						runtime,
						spaceUid: U.remote,
					});
					if (resolved === undefined) return yield* Effect.die("Expected global room");
					return [
						resolved.space,
						resolved.runtime,
						[],
					] as const;
				}),
			);
			yield* moveFx(bag.id, remote, 1);
			const blocker = yield* spawnFx(U.remote);
			yield* spawnFx(U.remote, undefined, 2);
			yield* startLineFx({
				ownerItemId: dwarf.id,
				productionUid: U.run,
			});
			yield* advanceFx;
			const blocked = yield* readRuntimeFx();
			expect(blocked.items.find(({ id }) => id === dwarf.id)).toEqual(dwarf);
			expect(blocked.jobs).toMatchObject([
				{
					ownerItemId: dwarf.id,
					remainingMs: 0,
				},
			]);
			yield* moveFx(blocker.id, home.space, 1);
			yield* advanceFx;
			const retried = yield* readRuntimeFx();
			expect(retried.jobs).toEqual([]);
			expect(retried.items.find(({ id }) => id === dwarf.id)).toMatchObject({
				counters: dwarf.counters,
				location: {
					space: remote,
					position: {
						x: 0,
						y: 0,
					},
				},
			});
			expect(retried.items).toHaveLength(4);
			expect(retried.currentSpace).toBe(home.space);
		}).pipe(
			useGameFx({
				config,
			}),
		),
	);
});

it("uses the physical Inventory origin for spawned output and rejects a global origin without committing earlier siblings", async () => {
	await Effect.runPromise(
		Effect.gen(function* () {
			const bag = yield* spawnFx(U.home);
			const room = yield* roomFx(bag.id);
			const runtime = yield* readRuntimeFx();
			const origin = originFn(runtime);
			const transitions = yield* CommittedTransitionsFx;
			const committed = yield* transitions.read;
			const definitions = (yield* GameConfigFx).itemById.get(U.owner);
			if (definitions === undefined) return yield* Effect.die("Expected owner definitions.");
			// The write owner supplies the one candidate RNG; neither successful
			// inspection nor blocked siblings are adopted into this publication.
			yield* modifyRuntimeFx((current) =>
				Effect.gen(function* () {
					const spawn = tableFn([
						{
							...itemOutcome,
							destination: {
								type: "parent",
							} as const,
						},
					]);
					const resolved = yield* resolveOutcomeTableFx({
						definitions,
						ownerItemId: bag.id,
						origin: {
							...origin,
							space: room,
						},
						placementOrigin: origin,
						outcome: spawn,
					});
					const applied = yield* applyOutcomeTableFx({
						outcome: resolved,
						runtime: current,
					});
					expect(applied.type).toBe("success");
					const candidate = yield* match(applied)
						.with(
							{
								type: "success",
							},
							({ runtime }) => Effect.succeed(runtime),
						)
						.otherwise(() => Effect.die("Expected the parent placement candidate."));
					expect(
						candidate.items.find(({ item }) => item.uid === U.reward)?.location,
					).toEqual({
						...origin,
						position: {
							x: 1,
							y: 0,
						},
					});
					const invalid = yield* resolveOutcomeTableFx({
						definitions,
						ownerItemId: bag.id,
						origin,
						outcome: tableFn([
							itemOutcome,
							...spawn.outcome,
						]),
					});
					expect(
						yield* applyOutcomeTableFx({
							outcome: invalid,
							runtime: current,
						}),
					).toMatchObject({
						type: "block",
						error: {
							_tag: "DropDestinationUnavailableError",
							reason: "missing-owner",
						},
					});
					return [
						undefined,
						current,
						[],
					] as const;
				}),
			);
			expect(yield* readRuntimeFx()).toBe(runtime);
			expect(yield* transitions.read).toBe(committed);
		}).pipe(
			useGameFx({
				config,
			}),
		),
	);
});
