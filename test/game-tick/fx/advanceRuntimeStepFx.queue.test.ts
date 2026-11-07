import { Effect } from "effect";
import { describe, expect, it } from "vitest";
import { useGameFx } from "~test/support/useGameFx";
import { readItemLineUseUidFn } from "~/item-definition/fn/readItemLineUseUidFn";
import { advanceRuntimeStepFx } from "~/game-tick/fx/advanceRuntimeStepFx";
import { projectCommittedEngineFactsFn } from "~/game-event/fn/projectCommittedEngineFactsFn";
import {
	boardFn,
	materialFn,
	itemFn,
	prepareQueueFx,
	queueConfig,
	requestFn,
} from "./advanceRuntimeStepFx.queue.test/queueRuntime";

describe("Tick queue progress priority", () => {
	it("preserves a bypassed request and unclaimed Board stock, then restores its priority after unblocking", () => {
		Effect.runSync(
			Effect.gen(function* () {
				const older = requestFn("older", "line:older");
				const later = requestFn("later", "line:later");
				const last = requestFn("last", "line:later");
				const stock = materialFn();
				const prepared = yield* prepareQueueFx(
					[
						older,
						later,
						last,
					],
					[
						stock,
					],
				);
				const bypassed = yield* advanceRuntimeStepFx(prepared);
				expect(bypassed.runtime.jobs).toMatchObject([
					{
						ownerItemId: "owner:a",
						executionUid: later.executionUid,
						remainingMs: 1000,
					},
				]);
				expect(bypassed.runtime.jobQueue).toEqual([
					older,
					last,
				]);
				expect(bypassed.runtime.items.find(({ id }) => id === stock.id)).toEqual(stock);
				expect(
					projectCommittedEngineFactsFn({
						previousRuntime: prepared,
						runtime: bypassed.runtime,
						facts: bypassed.facts,
					}),
				).toMatchObject([
					{
						type: "job:started",
						executionUid: later.executionUid,
					},
				]);
				const active = yield* advanceRuntimeStepFx(bypassed.runtime);
				expect(active.runtime.jobQueue).toEqual([
					older,
					last,
				]);
				expect(active.runtime.items.find(({ id }) => id === stock.id)).toEqual(stock);
				expect(
					projectCommittedEngineFactsFn({
						previousRuntime: bypassed.runtime,
						runtime: active.runtime,
						facts: active.facts,
					}),
				).toEqual([]);
				let draft = {
					...active.runtime,
					items: [
						...active.runtime.items,
						materialFn("stock:second", 2),
					],
				};
				for (let step = 0; step < 9; step++)
					draft = (yield* advanceRuntimeStepFx(draft)).runtime;
				expect(draft.jobs).toMatchObject([
					{
						ownerItemId: "owner:a",
						executionUid: older.executionUid,
						remainingMs: 1000,
					},
				]);
				expect(draft.jobQueue).toEqual([
					last,
				]);
				expect(draft.items.some(({ item }) => item.uid === "tool")).toBe(false);
			}).pipe(
				useGameFx({
					config: queueConfig,
				}),
			),
		);
	});

	it("keeps interleaved global order when blocked A1 precedes B1 and A2 competing for one source", () => {
		Effect.runSync(
			Effect.gen(function* () {
				const queue = [
					requestFn("a1", "line:older"),
					requestFn("b1", "line:water", "owner:b"),
					requestFn("a2", "line:water"),
				];
				const prepared = yield* prepareQueueFx(queue, [
					itemFn("owner:b", "forge", boardFn(4)),
					itemFn("source:water", "water", boardFn(2)),
				]);
				const result = yield* advanceRuntimeStepFx(prepared);
				expect(result.runtime.jobs).toMatchObject([
					{
						ownerItemId: "owner:b",
						executionUid: readItemLineUseUidFn({
							type: "production",
							uid: "line:water",
						}),
						remainingMs: 1000,
					},
				]);
				expect(result.runtime.jobQueue).toEqual([
					queue[0],
					queue[2],
				]);
				expect(result.runtime.items.some(({ id }) => id === "source:water")).toBe(false);
			}).pipe(
				useGameFx({
					config: queueConfig,
				}),
			),
		);
	});
});
