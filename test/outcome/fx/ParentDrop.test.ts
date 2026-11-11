import { Effect } from "effect";
import { expect, it } from "vitest";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { modifyRuntimeFx } from "~/game-runtime/fx/modifyRuntimeFx";
import { resolveSpaceInstanceFx } from "~/space/fx/resolveSpaceInstanceFx";
import { relocateBoardItemFx } from "~/item-placement/fx/relocateBoardItemFx";
import { startLineFx } from "~/production-job/fx/startLineFx";
import { advanceRuntimeElapsedFx } from "~/game-tick/fx/advanceRuntimeElapsedFx";
import { BackgroundSimulationWindowMs } from "~/game-tick/constant/BackgroundSimulationWindowMs";
import { fromRuntimeFn } from "~/game-persistence/fn/fromRuntimeFn";
import { StateSchema } from "~/game-persistence/schema/StateSchema";
import { resolveOutcomeTableFx } from "~/outcome/fx/resolveOutcomeTableFx";
import { applyOutcomeTableFx } from "~/outcome/fx/applyOutcomeTableFx";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { useGameFx } from "~test/support/useGameFx";
import { configFn, tableFn, origin, itemOutcome } from "./OutcomeSettlement.test/fixture";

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
			uid: "charge",
			initial: 7,
			min: 0,
		},
	],
);
const advanceFx = advanceRuntimeElapsedFx({
	elapsedMs: BackgroundSimulationWindowMs,
});
const roomFx = (ownerItemId: string) =>
	modifyRuntimeFx((runtime) =>
		Effect.gen(function* () {
			const resolved = yield* resolveSpaceInstanceFx({
				runtime,
				spaceUid: "room-2",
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
const moveFx = (itemId: string, space: string, x = 0) =>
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
const spawnFx = (id: string, space: string, x = 0) =>
	spawnItemFx({
		id,
		itemUid: "owner",
		location: {
			space,
			position: {
				x,
				y: 0,
			},
		},
	});

it("returns exact Self from its saved Inventory beside its moved owner, one nested level at a time, without navigation", async () => {
	const state = await Effect.runPromise(
		Effect.gen(function* () {
			yield* spawnFx("bag-a", origin.space);
			yield* spawnFx("bag-b", origin.space, 1);
			const roomA = yield* roomFx("bag-a");
			const roomB = yield* roomFx("bag-b");
			yield* spawnFx("dwarf", roomA);
			yield* moveFx("bag-a", roomB, 1);
			// Player history points elsewhere; neither that history nor the displayed Board owns the exit.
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
			return StateSchema.parse(
				JSON.parse(
					JSON.stringify(
						fromRuntimeFn({
							runtime: yield* readRuntimeFx(),
						}),
					),
				),
			);
		}).pipe(
			useGameFx({
				config,
			}),
		),
	);
	await Effect.runPromise(
		Effect.gen(function* () {
			const before = yield* readRuntimeFx();
			const dwarf = before.items.find(({ id }) => id === "dwarf");
			const bagB = before.items.find(({ id }) => id === "bag-b");
			const roomB = bagB?.inventories?.["room-2"];
			expect(roomB).toBeDefined();
			yield* startLineFx({
				ownerItemId: "dwarf",
				productionUid: "run",
			});
			yield* advanceFx;
			const first = yield* readRuntimeFx();
			expect(first.items.find(({ id }) => id === "dwarf")).toMatchObject({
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
			expect(first.items.find(({ id }) => id === "bag-a")?.location.space).toBe(roomB);
			yield* startLineFx({
				ownerItemId: "dwarf",
				productionUid: "run",
			});
			yield* advanceFx;
			const second = yield* readRuntimeFx();
			expect(second.items.find(({ id }) => id === "dwarf")).toMatchObject({
				counters: dwarf?.counters,
				location: {
					space: origin.space,
					position: {
						x: 0,
						y: 0,
					},
				},
			});
			expect(second.currentSpace).toBe(before.currentSpace);
			expect(second.previousSpace).toBe(before.previousSpace);
			expect(second.items.map(({ id }) => id).sort()).toEqual([
				"bag-a",
				"bag-b",
				"dwarf",
			]);
		}).pipe(
			useGameFx({
				config,
				state,
			}),
		),
	);
});

it("blocks a full parent atomically, keeps ready work, then retries using the owner's current global Board", async () => {
	await Effect.runPromise(
		Effect.gen(function* () {
			yield* spawnFx("bag", origin.space);
			const room = yield* roomFx("bag");
			yield* spawnFx("dwarf", room);
			const remote = yield* modifyRuntimeFx((runtime) =>
				Effect.gen(function* () {
					const resolved = yield* resolveSpaceInstanceFx({
						runtime,
						spaceUid: "remote",
					});
					if (resolved === undefined) return yield* Effect.die("Expected global room");
					return [
						resolved.space,
						resolved.runtime,
						[],
					] as const;
				}),
			);
			yield* moveFx("bag", remote, 1);
			yield* spawnFx("block-a", remote);
			yield* spawnFx("block-b", remote, 2);
			const dwarf = (yield* readRuntimeFx()).items.find(({ id }) => id === "dwarf");
			yield* startLineFx({
				ownerItemId: "dwarf",
				productionUid: "run",
			});
			yield* advanceFx;
			const blocked = yield* readRuntimeFx();
			expect(blocked.items.find(({ id }) => id === "dwarf")).toEqual(dwarf);
			expect(blocked.jobs).toMatchObject([
				{
					ownerItemId: "dwarf",
					remainingMs: 0,
				},
			]);
			yield* moveFx("block-a", origin.space, 1);
			yield* advanceFx;
			const retried = yield* readRuntimeFx();
			expect(retried.jobs).toEqual([]);
			expect(retried.items.find(({ id }) => id === "dwarf")).toMatchObject({
				counters: dwarf?.counters,
				location: {
					space: remote,
					position: {
						x: 0,
						y: 0,
					},
				},
			});
			expect(retried.items).toHaveLength(4);
			expect(retried.currentSpace).toBe(origin.space);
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
			yield* spawnFx("bag", origin.space);
			const room = yield* roomFx("bag");
			const runtime = yield* readRuntimeFx();
			const spawn = tableFn([
				{
					...itemOutcome,
					destination: {
						type: "parent",
					} as const,
				},
			]);
			const resolved = yield* resolveOutcomeTableFx({
				definitions: config.items.owner,
				origin: {
					...origin,
					space: room,
				},
				placementOrigin: origin,
				outcome: spawn,
			});
			const applied = yield* applyOutcomeTableFx({
				outcome: resolved,
				runtime,
			});
			expect(applied.type).toBe("success");
			if (applied.type === "success")
				expect(
					applied.runtime.items.find(({ item }) => item.uid === "reward")?.location,
				).toEqual({
					...origin,
					position: {
						x: 1,
						y: 0,
					},
				});
			const invalid = yield* resolveOutcomeTableFx({
				definitions: config.items.owner,
				origin,
				outcome: tableFn([
					itemOutcome,
					...spawn.outcome,
				]),
			});
			expect(
				yield* applyOutcomeTableFx({
					outcome: invalid,
					runtime,
				}),
			).toMatchObject({
				type: "block",
				error: {
					_tag: "DropDestinationUnavailableError",
					reason: "missing-owner",
				},
			});
			expect(yield* readRuntimeFx()).toBe(runtime);
		}).pipe(
			useGameFx({
				config,
			}),
		),
	);
});
