import { Effect } from "effect";
import { expect, it } from "vitest";
import { useGameFx } from "~test/support/useGameFx";
import { CommittedTransitionsFx } from "~/game-runtime/context/CommittedTransitionsFx";
import { clearItemJobQueueFx } from "~/production-job/fx/clearItemJobQueueFx";
import { enqueueLineFx } from "~/production-job/fx/enqueueLineFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import {
	clearItemJobQueueConfig,
	clearItemJobQueueState,
} from "./clearItemJobQueueFx.test/fixture";

it("clears all and only the owner's pending intent without changing paid work or Board stock", () => {
	Effect.runSync(
		Effect.gen(function* () {
			const before = yield* readRuntimeFx();
			const cleared = yield* clearItemJobQueueFx({
				ownerItemId: "runtime:forge:primary",
			});
			const after = yield* readRuntimeFx();
			expect(cleared.map(({ id }) => id)).toEqual([
				"job:queued:first",
				"job:queued:second",
			]);
			expect(after.jobs).toEqual(before.jobs);
			expect(after.items).toEqual(before.items);
			expect(after.jobQueue.map(({ id }) => id)).toEqual([
				"job:queued:other:first",
				"job:queued:other:second",
			]);
			expect((yield* (yield* CommittedTransitionsFx).read).events).toContainEqual({
				type: "job-queue:cleared",
				space: readSpaceInstanceIdFn({
					spaceUid: "home",
				}),
				itemUid: "forge",
				ownerItemId: "runtime:forge:primary",
				clearedRequestCount: 2,
			});
		}).pipe(
			useGameFx({
				config: clearItemJobQueueConfig,
				state: clearItemJobQueueState,
			}),
		),
	);
});

it("re-enqueues cleared work with a fresh identity at the end of global accepted order", () => {
	Effect.runSync(
		Effect.gen(function* () {
			const cleared = yield* clearItemJobQueueFx({
				ownerItemId: "runtime:forge:primary",
			});
			const requeued = yield* enqueueLineFx({
				ownerItemId: "runtime:forge:primary",
				executionUid: readItemLineUseUidFn({
					type: "production",
					uid: "line:forge:run",
				}),
			});
			expect(cleared.map(({ id }) => id)).not.toContain(requeued.id);
			expect((yield* readRuntimeFx()).jobQueue.map(({ id }) => id)).toEqual([
				"job:queued:other:first",
				"job:queued:other:second",
				requeued.id,
			]);
		}).pipe(
			useGameFx({
				config: clearItemJobQueueConfig,
				state: clearItemJobQueueState,
			}),
		),
	);
});

it("cancels only the requested identity and stale or foreign requests cannot cancel subsequent work", () => {
	Effect.runSync(
		Effect.gen(function* () {
			const before = yield* readRuntimeFx();
			const props = {
				ownerItemId: "runtime:forge:primary",
				requestId: "job:queued:first",
			};
			yield* clearItemJobQueueFx(props);
			const after = yield* readRuntimeFx();
			yield* clearItemJobQueueFx(props);
			yield* clearItemJobQueueFx({
				...props,
				requestId: "job:queued:other:first",
			});
			expect(after.jobQueue).toEqual(
				before.jobQueue.filter(({ id }) => id !== props.requestId),
			);
			expect(after.jobs).toEqual(before.jobs);
			expect(after.items).toEqual(before.items);
			expect(yield* readRuntimeFx()).toBe(after);
		}).pipe(
			useGameFx({
				config: clearItemJobQueueConfig,
				state: clearItemJobQueueState,
			}),
		),
	);
});
