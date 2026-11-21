import { Effect } from "effect";
import { describe, expect, it } from "@effect/vitest";
import {
	createSessionFixtureFx,
	createSessionOpenFn,
} from "~test/engine-worker/support/createSessionFixtureFx";

describe("C++ execution commit delivery", () => {
	it.effect(
		"replays the current commit to a listener registered during delivery without duplicating it",
		() =>
			Effect.gen(function* () {
				const { execution, commandFx } = yield* createSessionFixtureFx();
				const initial = execution.readSnapshotFn().sequence;
				const observed: number[] = [];
				let nested: (() => void) | undefined;
				const unsubscribe = execution.subscribeFn(() => {
					if (execution.readSnapshotFn().sequence > initial && nested === undefined)
						nested = execution.subscribeFn(() =>
							observed.push(execution.readSnapshotFn().sequence),
						);
				});
				try {
					yield* commandFx({
						op: "cheat.spawnItem",
						payload: {
							itemUid: 2,
						},
					});
					expect(observed).toEqual([
						initial + 1,
					]);
					yield* commandFx({
						op: "cheat.spawnItem",
						payload: {
							itemUid: 2,
						},
					});
					expect(observed).toEqual([
						initial + 1,
						initial + 2,
					]);
				} finally {
					nested?.();
					unsubscribe();
				}
			}),
	);
	it.effect(
		"keeps paid-start and completion event batches in their exact committed checkpoint order",
		() =>
			Effect.gen(function* () {
				const { execution, commandFx, startFx } = yield* createSessionFixtureFx({
					open: {
						...createSessionOpenFn(),
						diagnostics: {
							projectId: "game:session",
							projectRevision: 0,
						},
					},
				});
				yield* startFx;
				yield* commandFx({
					op: "simulation.advance",
					payload: {
						steps: 2,
					},
				});
				const { checkpoint, history } = yield* execution.captureDiagnosticsFx;
				expect(checkpoint.state.jobs).toHaveLength(0);
				expect(checkpoint.state.items.filter((item) => item.itemUid === 2)).toHaveLength(1);
				const batches = history.entries.filter((entry) =>
					entry.events.some((event) => event.type.startsWith("job:")),
				);
				expect(batches.map((entry) => entry.events.map((event) => event.type))).toEqual([
					[
						"job:started",
					],
					[
						"job:completed",
						"item:spawned",
					],
				]);
				expect(batches[0]?.sequence).toBeLessThan(batches[1]?.sequence ?? 0);
				expect(batches.at(-1)?.sequence).toBe(checkpoint.sequence);
			}),
	);
	it.effect(
		"stops a subscription synchronously while later commits reach healthy listeners",
		() =>
			Effect.gen(function* () {
				const { execution, commandFx } = yield* createSessionFixtureFx();
				const initial = execution.readSnapshotFn().sequence;
				const stopped: number[] = [],
					healthy: number[] = [];
				const unsubscribe = execution.subscribeFn(() =>
					stopped.push(execution.readSnapshotFn().sequence),
				);
				const unsubscribeHealthy = execution.subscribeFn(() =>
					healthy.push(execution.readSnapshotFn().sequence),
				);
				try {
					unsubscribe();
					yield* commandFx({
						op: "cheat.spawnItem",
						payload: {
							itemUid: 2,
						},
					});
					expect(stopped).toEqual([
						initial,
					]);
					expect(healthy).toEqual([
						initial,
						initial + 1,
					]);
				} finally {
					unsubscribeHealthy();
				}
			}),
	);
	it.effect(
		"does not let a pending async observer block committed state or remaining observers",
		() =>
			Effect.gen(function* () {
				const { execution, commandFx, checkpointFx } = yield* createSessionFixtureFx();
				let release: (() => void) | undefined;
				const pending = new Promise<void>((resolve) => {
					release = resolve;
				});
				let healthy = 0;
				const unsubscribePending = execution.subscribeFn(async () => {
					await pending;
				});
				const unsubscribeHealthy = execution.subscribeFn(() => {
					healthy++;
				});
				try {
					yield* commandFx({
						op: "cheat.spawnItem",
						payload: {
							itemUid: 2,
						},
					});
					expect((yield* checkpointFx).state.items).toHaveLength(2);
					expect(healthy).toBe(2);
				} finally {
					release?.();
					unsubscribePending();
					unsubscribeHealthy();
				}
			}),
	);
});
