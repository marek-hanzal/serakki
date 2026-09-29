import { Effect } from "effect";
import { describe, expect, it } from "vitest";
import { GameConfigFx } from "~/game-config/context/GameConfigFx";
import { checkRuntimeFx } from "~/game-runtime/fx/checkRuntimeFx";
import { RuntimeSchema } from "~/game-runtime/schema/RuntimeSchema";
import { readRuntimeItemPrimaryActionFx } from "~/item-interaction/fx/readRuntimeItemPrimaryActionFx";
import {
	queueConfig,
	queueRuntimeFn,
	readActorFn,
	readActorsFx,
	runtimeItemFn,
} from "./readTileActorsFx.queue.test/fixture";

describe("readTileActorsFx queue snapshot", () => {
	it("keeps interleaved work attached to its exact owner across Spaces and departed owners", () => {
		const runtime = RuntimeSchema.parse({
			...queueRuntimeFn(),
			items: [
				...queueRuntimeFn().items,
				{
					...runtimeItemFn("departed"),
					remainingUnits: 0,
					location: {
						scope: "terminal",
						origin: {
							scope: "board",
							space: 0,
							position: {
								x: 4,
								y: 0,
							},
						},
					},
				},
			],
			jobs: [
				{
					id: "job:b",
					ownerItemId: "b",
					lineUid: "timed",
					durationMs: 1000,
					remainingMs: 800,
				},
				{
					id: "job:a",
					ownerItemId: "a",
					lineUid: "timed",
					durationMs: 1000,
					remainingMs: 500,
				},
				{
					id: "job:departed",
					ownerItemId: "departed",
					lineUid: "timed",
					durationMs: 1000,
					remainingMs: 100,
				},
			],
			jobQueue: [
				{
					id: "request:a:1",
					ownerItemId: "a",
					lineUid: "instant",
				},
				{
					id: "request:b",
					ownerItemId: "b",
					lineUid: "timed",
				},
				{
					id: "request:a:2",
					ownerItemId: "a",
					lineUid: "timed",
				},
			],
		});
		expect(
			Effect.runSync(
				checkRuntimeFx({
					runtime,
				}).pipe(Effect.provideService(GameConfigFx, queueConfig)),
			).issues,
		).toEqual([]);
		const before = structuredClone(runtime);
		const actors = Effect.runSync(readActorsFx(runtime));
		expect(actors.map((a) => a.id)).toEqual([
			"a",
			"c",
		]);
		expect(actors[0]).toMatchObject({
			running: true,
			progressRatio: 0.5,
			badgeCount: 3,
			primaryAction: {
				kind: "enqueue-default-line",
				canEnqueue: false,
				queue: {
					used: 3,
					capacity: 3,
					available: false,
				},
			},
		});
		expect(actors[1]?.badgeCount).toBeUndefined();
		expect(actors[1]?.primaryAction).toMatchObject({
			canEnqueue: true,
			queue: {
				used: 0,
				available: true,
			},
		});
		const hidden = readActorFn(
			{
				...runtime,
				currentSpace: 1,
			},
			"b",
		);
		expect(hidden).toMatchObject({
			running: true,
			badgeCount: 2,
			primaryAction: {
				canEnqueue: true,
				queue: {
					used: 2,
					available: true,
				},
			},
		});
		expect(hidden.progressRatio).toBeCloseTo(0.2);
		for (const actor of actors) {
			const item = runtime.items.find((i) => i.id === actor.id);
			if (item === undefined) throw new Error("Missing projected owner");
			expect(actor.primaryAction).toEqual(
				Effect.runSync(
					readRuntimeItemPrimaryActionFx({
						item,
						runtime,
					}).pipe(Effect.provideService(GameConfigFx, queueConfig)),
				),
			);
		}
		expect(runtime).toEqual(before);
	});

	it("reads new queue and job snapshots even when owner identity and revision never change", () => {
		const runtime = queueRuntimeFn();
		const request = {
			id: "request:a",
			ownerItemId: "a",
			lineUid: "instant",
		};
		const pending = {
			...runtime,
			jobQueue: [
				request,
			],
			defaultLineByOwnerItemId: {
				a: "instant",
			},
		};
		expect(readActorFn(pending).badgeCount).toBeUndefined();
		expect(readActorFn(pending).primaryAction).toMatchObject({
			queue: {
				used: 1,
			},
		});
		const waiting = {
			...pending,
			jobQueue: [
				request,
				{
					...request,
					id: "request:a:2",
				},
			],
		};
		expect(readActorFn(waiting).badgeCount).toBe(1);
		const active = RuntimeSchema.parse({
			...waiting,
			jobs: [
				{
					id: "job:a",
					ownerItemId: "a",
					lineUid: "instant",
					durationMs: 0,
					remainingMs: 0,
				},
			],
		});
		const running = {
			...active,
			items: runtime.items,
			jobQueue: [
				request,
			],
		};
		expect(readActorFn(running)).toMatchObject({
			running: false,
			badgeCount: 1,
			primaryAction: {
				queue: {
					used: 2,
				},
			},
		});
		expect(
			readActorFn({
				...running,
				jobQueue: [],
			}).badgeCount,
		).toBeUndefined();
		expect(
			readActorFn({
				...running,
				jobQueue: [],
				jobs: running.jobs.map((job) => ({
					...job,
					lineUid: "timed",
					durationMs: 1000,
					remainingMs: 500,
				})),
			}),
		).toMatchObject({
			running: true,
			badgeCount: 1,
			progressRatio: 0.5,
		});
		expect(readActorFn(runtime).primaryAction).toMatchObject({
			canEnqueue: true,
			queue: {
				used: 0,
			},
		});
		expect(runtime.items[0]).toBe(running.items[0]);
		expect(runtime.jobQueue).toEqual([]);
		expect(runtime.jobs).toEqual([]);
	});
});
