import { Effect, Result } from "effect";
import { describe, expect, it } from "vitest";
import { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import {
	queueRuntimeFn,
	readActorFn,
	readActorsFx,
	runtimeItemFn,
} from "./readTileActorsFx.queue.test/fixture";

describe("readTileActorsFx live queue admission", () => {
	it("preserves pending order and distinguishes missing material, delivery and startable instant work", () => {
		const runtime = queueRuntimeFn();
		const material = {
			id: "request:material",
			ownerItemId: "a",
			lineUid: "material",
		};
		const instant = {
			id: "request:instant",
			ownerItemId: "a",
			lineUid: "instant",
		};
		expect(
			readActorFn({
				...runtime,
				jobQueue: [
					material,
					instant,
				],
			}).badgeCount,
		).toBe(2);
		expect(
			readActorFn({
				...runtime,
				jobQueue: [
					instant,
					material,
				],
			}).badgeCount,
		).toBe(1);
		const delivery = RuntimeSchema.parse({
			...runtime,
			jobQueue: [
				material,
			],
			items: [
				...runtime.items,
				{
					...runtimeItemFn("supply", "supply", 0, 4),
					location: {
						scope: "delivery",
						phase: "outbound",
						generation: 0,
						remainingDurationMs: 100,
						origin: {
							scope: "board",
							space: 0,
							position: {
								x: 4,
								y: 0,
							},
						},
						target: {
							kind: "line-input",
							ownerItemId: "a",
							lineUid: "material",
							inputIndex: 0,
						},
					},
				},
			],
		});
		expect(readActorFn(delivery).badgeCount).toBe(1);
		const delivered = RuntimeSchema.parse({
			...delivery,
			items: delivery.items.map((item) =>
				item.id !== "supply"
					? item
					: {
							...item,
							location: {
								scope: "input",
								ownerItemId: "a",
								lineUid: "material",
								inputIndex: 0,
							},
						},
			),
		});
		expect(readActorFn(delivered).badgeCount).toBeUndefined();
		expect(delivery.items.at(-1)?.location.scope).toBe("delivery");
	});

	it("still reads live rules outside the indexed owner instead of caching its admission or activity", () => {
		const runtime = queueRuntimeFn();
		const blocked = {
			...runtime,
			items: [
				...runtime.items,
				runtimeItemFn("blocker", "blocker", 0, 4),
			],
		};
		expect(blocked.items[0]).toBe(runtime.items[0]);
		expect(readActorFn(runtime).primaryAction).toMatchObject({
			canEnqueue: true,
		});
		expect(readActorFn(blocked).primaryAction).toMatchObject({
			canEnqueue: false,
			queue: {
				available: true,
				used: 0,
			},
		});
		const job = RuntimeSchema.parse({
			...runtime,
			jobs: [
				{
					id: "job:a",
					ownerItemId: "a",
					lineUid: "timed",
					durationMs: 1000,
					remainingMs: 500,
				},
			],
		}).jobs;
		expect(
			readActorFn({
				...runtime,
				jobs: job,
			}).running,
		).toBe(true);
		expect(
			readActorFn({
				...blocked,
				jobs: job,
			}),
		).toMatchObject({
			running: false,
			badgeCount: 1,
			progressRatio: 0.5,
		});
		expect(
			readActorFn({
				...runtime,
				items: [
					...runtime.items,
					runtimeItemFn("blocker", "blocker", 1, 4),
				],
			}).primaryAction,
		).toMatchObject({
			canEnqueue: true,
		});
	});

	it("keeps an invalid active line as a typed projection failure", () => {
		const runtime = RuntimeSchema.parse({
			...queueRuntimeFn(),
			jobs: [
				{
					id: "job:a",
					ownerItemId: "a",
					lineUid: "missing",
					durationMs: 1000,
					remainingMs: 500,
				},
			],
		});
		const result = Effect.runSync(Effect.result(readActorsFx(runtime)));
		expect(Result.isFailure(result)).toBe(true);
		if (Result.isFailure(result))
			expect(result.failure).toMatchObject({
				_tag: "LineNotFoundError",
				itemId: "a",
				lineUid: "missing",
			});
	});
});
