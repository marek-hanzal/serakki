import { Effect, Result } from "effect";
import { expect, it } from "vitest";
import { inventoryTestConfigFn, inventoryStateFn } from "~test/space/support/inventoryTestConfig";
import { useGameFx } from "~test/support/useGameFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { RuntimeFx } from "~/game-runtime/context/RuntimeFx";
import { modifyRuntimeFx } from "~/game-runtime/fx/modifyRuntimeFx";
import { resolveInventoryFx } from "~/space/fx/resolveInventoryFx";
import { attemptJobCompletionFx } from "~/production-job/fx/attemptJobCompletionFx";
import { startLineFx } from "~test/production-job/support/startLineTestFx";

it("cannot allocate past 29999 or reuse pinned addresses, and keeps a room-opening Job pending", () => {
	const result = Effect.runSync(
		Effect.gen(function* () {
			yield* startLineFx({
				ownerItemId: "first",
				lineUid: "enter",
			});
			const before = yield* readRuntimeFx();
			const occupied = Object.fromEntries(
				Array.from(
					{
						length: 10_000,
					},
					(_, index) => [
						20_000 + index,
						"room",
					],
				),
			);
			const snapshot = {
				...before,
				templateUidBySpace: occupied,
			};
			const attempt = yield* modifyRuntimeFx((runtime) =>
				Effect.gen(function* () {
					const room = yield* resolveInventoryFx({
						ownerItemId: "first",
						templateUid: "room",
						runtime,
					});
					return [
						undefined,
						room?.runtime ?? runtime,
					] as const;
				}).pipe(
					Effect.provideService(RuntimeFx, {
						read: Effect.succeed(snapshot),
					}),
				),
			).pipe(Effect.result);
			const after = yield* readRuntimeFx();
			const pending = yield* attemptJobCompletionFx({
				jobId: before.jobs[0]!.id,
				runtime: snapshot,
			});
			const freedSnapshot = {
				...snapshot,
				templateUidBySpace: Object.fromEntries(
					Object.entries(occupied).filter(([space]) => space !== "29999"),
				),
			};
			const lastRoom = yield* resolveInventoryFx({
				ownerItemId: "first",
				templateUid: "room",
				runtime: before,
			}).pipe(
				Effect.provideService(RuntimeFx, {
					read: Effect.succeed(freedSnapshot),
				}),
			);
			return {
				before,
				attempt,
				after,
				pending,
				lastRoom,
			};
		}).pipe(
			useGameFx({
				config: inventoryTestConfigFn(),
				state: inventoryStateFn(),
			}),
		),
	);
	expect(Result.isFailure(result.attempt)).toBe(true);
	if (Result.isFailure(result.attempt))
		expect(result.attempt.failure._tag).toBe("InventorySpaceUnavailableError");
	expect(result.after).toBe(result.before);
	expect(result.after.items.find(({ id }) => id === "first")?.inventories).toBeUndefined();
	expect(result.pending).toMatchObject({
		type: "blocked",
		runtime: {
			...result.before,
			templateUidBySpace: expect.any(Object),
		},
		error: {
			_tag: "InventorySpaceUnavailableError",
		},
	});
	expect(result.lastRoom?.space).toBe(29_999);
	expect(result.lastRoom?.runtime.items.find(({ id }) => id === "first")?.inventories).toEqual({
		room: 29_999,
	});
});
