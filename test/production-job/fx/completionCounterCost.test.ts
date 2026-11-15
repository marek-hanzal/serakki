import { JobTestUids as U } from "~test/production-job/support/jobTestConfig";
import { CounterCompletionTestUids as C } from "./completionCounterCost.test/fixture";
import { Effect } from "effect";
import { expect, it } from "vitest";
import { CommittedTransitionsFx } from "~/game-runtime/context/CommittedTransitionsFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { startLineFx as startProductionLineFx } from "~/production-job/fx/startLineFx";
import { advanceRuntimeElapsedFx } from "~/game-tick/fx/advanceRuntimeElapsedFx";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { useGameFx } from "~test/support/useGameFx";
import {
	createCounterCompletionConfigFn,
	removeBoardItemFx,
} from "./completionCounterCost.test/fixture";

it("checks start-only Counter availability and debits exactly once with successful completion after blocked retries", () => {
	Effect.runSync(
		Effect.gen(function* () {
			const owner = yield* spawnItemFx({
				itemUid: U.forge,
				spaceUid: U.home,
				position: {
					x: 0,
					y: 0,
				},
			});
			const blocker = yield* spawnItemFx({
				itemUid: U.tool,
				spaceUid: U.home,
				position: {
					x: 1,
					y: 0,
				},
			});
			yield* spawnItemFx({
				itemUid: U.tool,
				spaceUid: U.home,
				position: {
					x: 2,
					y: 0,
				},
			});
			const input = {
				ownerItemId: owner.id,
				productionUid: C.work,
			};
			yield* startProductionLineFx(input);
			const started = yield* readRuntimeFx();
			expect(started.jobs).toHaveLength(1);
			expect(started.jobs[0].remainingMs).toBe(100);
			expect(
				started.items.find(({ id }) => id === owner.id)?.counters?.[C.energy].value,
			).toBe(1);
			const admission = yield* (yield* CommittedTransitionsFx).read;
			expect(admission.events.filter(({ type }) => type === "counter:changed")).toHaveLength(
				0,
			);
			yield* advanceRuntimeElapsedFx({
				elapsedMs: 100,
			});
			const blocked = yield* readRuntimeFx();
			expect(blocked.jobs[0].remainingMs).toBe(0);
			expect(
				blocked.items.find(({ id }) => id === owner.id)?.counters?.[C.energy].value,
			).toBe(1);
			yield* advanceRuntimeElapsedFx({
				elapsedMs: 300,
			});
			const retried = yield* readRuntimeFx();
			expect(retried.jobs).toEqual(blocked.jobs);
			expect(retried.items).toEqual(blocked.items);
			const retries = yield* (yield* CommittedTransitionsFx).read;
			expect(retries.events.some(({ type }) => type === "counter:changed")).toBe(false);
			yield* removeBoardItemFx(blocker.id);
			yield* advanceRuntimeElapsedFx({
				elapsedMs: 100,
			});
			const completed = yield* readRuntimeFx();
			expect(completed.jobs).toHaveLength(0);
			expect(completed.items.filter(({ item }) => item.uid === U.tool)).toHaveLength(2);
			expect(
				completed.items.find(({ id }) => id === owner.id)?.counters?.[C.energy].value,
			).toBe(0);
			expect(yield* Effect.result(startProductionLineFx(input))).toMatchObject({
				_tag: "Failure",
				failure: {
					_tag: "LineRunUnavailableError",
					reason: "disabled",
				},
			});
		}).pipe(
			useGameFx({
				config: createCounterCompletionConfigFn(),
			}),
		),
	);
});
