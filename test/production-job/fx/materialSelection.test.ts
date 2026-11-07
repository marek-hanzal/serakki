import { Effect } from "effect";
import { expect, it } from "vitest";
import { useGameFx } from "~test/support/useGameFx";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { advanceRuntimeElapsedFx } from "~/game-tick/fx/advanceRuntimeElapsedFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { modifyRuntimeFx } from "~/game-runtime/fx/modifyRuntimeFx";
import { enqueueLineFx } from "~/production-job/fx/enqueueLineFx";
import { attemptQueuedLineStartFx } from "~/production-job/fx/attemptQueuedLineStartFx";
import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";
import { fromRuntimeFn } from "~/game-persistence/fn/fromRuntimeFn";
import { fromStateFx } from "~/game-persistence/fx/fromStateFx";
import { StateSchema } from "~/game-persistence/schema/StateSchema";
import {
	createConfigFn,
	target,
	spawnOwnerFx,
	spawnWaterFx,
} from "./materialSelection.test/fixture";

it("consumes the exact complete Board cohort at start and never charges late supply after hydration", () => {
	Effect.runSync(
		Effect.gen(function* () {
			yield* spawnOwnerFx();
			yield* spawnWaterFx("selected");
			yield* enqueueLineFx(target);
			yield* advanceRuntimeElapsedFx({
				elapsedMs: 100,
			});
			const started = yield* readRuntimeFx();
			expect(started.jobs).toHaveLength(1);
			expect(started.jobs[0].remainingMs).toBe(2000);
			expect(started.jobQueue).toEqual([]);
			expect(started.items.some(({ id }) => id === "selected")).toBe(false);
			const hydrated = yield* fromStateFx({
				state: StateSchema.parse(
					JSON.parse(
						JSON.stringify(
							fromRuntimeFn({
								runtime: started,
							}),
						),
					),
				),
			});
			yield* modifyRuntimeFx(() =>
				Effect.succeed([
					undefined,
					hydrated,
				] as const),
			);
			yield* spawnWaterFx("late", 4);
			yield* advanceRuntimeElapsedFx({
				elapsedMs: 2000,
			});
			const completed = yield* readRuntimeFx();
			expect(completed.jobs).toEqual([]);
			expect(completed.items.find(({ id }) => id === "late")?.location.position.x).toBe(4);
			yield* enqueueLineFx(target);
			yield* advanceRuntimeElapsedFx({
				elapsedMs: 100,
			});
			expect((yield* readRuntimeFx()).items.some(({ id }) => id === "late")).toBe(false);
		}).pipe(
			useGameFx({
				config: createConfigFn(1),
			}),
		),
	);
});

it("leaves an incomplete recipe wholly unclaimed so a competing owner can use its stock", () => {
	Effect.runSync(
		Effect.gen(function* () {
			yield* spawnOwnerFx();
			yield* spawnWaterFx("first");
			const request = yield* enqueueLineFx(target);
			const before = yield* readRuntimeFx();
			const blocked = yield* attemptQueuedLineStartFx({
				requestId: request.id,
				runtime: before,
			});
			expect(blocked.type).toBe("blocked");
			expect(blocked.runtime).toBe(before);
			yield* spawnItemFx({
				id: "competitor",
				itemUid: "forge",
				location: {
					...before.items[0].location,
					position: {
						x: 3,
						y: 1,
					},
				},
			});
			yield* enqueueLineFx({
				ownerItemId: "competitor",
				executionUid: readItemLineUseUidFn({
					type: "production",
					uid: "small",
				}),
			});
			yield* advanceRuntimeElapsedFx({
				elapsedMs: 100,
			});
			const competed = yield* readRuntimeFx();
			expect(competed.jobs).toMatchObject([
				{
					ownerItemId: "competitor",
					remainingMs: 2000,
				},
			]);
			expect(competed.jobQueue).toEqual([
				request,
			]);
			expect(competed.items.some(({ id }) => id === "first")).toBe(false);
			yield* spawnWaterFx("second", 1);
			yield* advanceRuntimeElapsedFx({
				elapsedMs: 100,
			});
			expect((yield* readRuntimeFx()).items.some(({ id }) => id === "second")).toBe(true);
			yield* spawnWaterFx("third", 2);
			yield* advanceRuntimeElapsedFx({
				elapsedMs: 100,
			});
			const started = yield* readRuntimeFx();
			expect(started.jobs.map(({ ownerItemId }) => ownerItemId)).toEqual([
				"competitor",
				"owner",
			]);
			expect(started.jobQueue).toEqual([]);
			expect(started.items.some(({ item }) => item.uid === "water")).toBe(false);
		}).pipe(
			useGameFx({
				config: createConfigFn(2),
			}),
		),
	);
});

it("resolves fresh stock after loss instead of retaining a selected cohort or blocking later same-line intent", () => {
	Effect.runSync(
		Effect.gen(function* () {
			yield* spawnOwnerFx();
			yield* spawnWaterFx("lost");
			const first = yield* enqueueLineFx(target);
			yield* enqueueLineFx(target);
			yield* modifyRuntimeFx((runtime) =>
				Effect.succeed([
					undefined,
					{
						...runtime,
						items: runtime.items.filter(({ id }) => id !== "lost"),
					},
				] as const),
			);
			yield* advanceRuntimeElapsedFx({
				elapsedMs: 100,
			});
			const waiting = yield* readRuntimeFx();
			expect(waiting.jobs).toEqual([]);
			expect(waiting.jobQueue[0]).toEqual(first);
			yield* spawnWaterFx("replacement", 4);
			yield* advanceRuntimeElapsedFx({
				elapsedMs: 100,
			});
			const started = yield* readRuntimeFx();
			expect(started.jobs).toHaveLength(1);
			expect(started.jobQueue).toEqual(waiting.jobQueue.slice(1));
			expect(started.items.some(({ id }) => id === "replacement")).toBe(false);
		}).pipe(
			useGameFx({
				config: createConfigFn(1),
			}),
		),
	);
});
