import { Effect } from "effect";
import { describe, expect, it } from "vitest";
import { createSessionFixtureFx, createSessionOpenFn } from "./createGameSession.test/fixture";

describe("C++ session commit delivery", () => {
	it("exposes the canonical committed context synchronously when the command returns", async () => {
		await Effect.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					const { execution, commandFx, checkpointFx } = yield* createSessionFixtureFx();
					const initial = execution.readSnapshotFn();
					const delivered: number[] = [];
					const unsubscribe = execution.subscribeFn(() =>
						delivered.push(execution.readSnapshotFn().sequence),
					);
					try {
						yield* commandFx({
							op: "cheat.spawnItem",
							payload: {
								itemUid: 2,
							},
						});
						const checkpoint = yield* checkpointFx;
						expect(checkpoint.state.items).toHaveLength(2);
						expect(execution.readSnapshotFn().sequence).toBe(checkpoint.sequence);
						expect(delivered).toEqual([
							initial.sequence,
							checkpoint.sequence,
						]);
					} finally {
						unsubscribe();
					}
				}),
			),
		);
	});
	it("replays the current commit to a listener registered during delivery without duplicating it", async () => {
		await Effect.runPromise(
			Effect.scoped(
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
			),
		);
	});
	it("keeps paid-start and completion event batches in their exact committed checkpoint order", async () => {
		await Effect.runPromise(
			Effect.scoped(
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
					expect(
						checkpoint.state.items.filter((item) => item.itemUid === 2),
					).toHaveLength(1);
					const batches = history.entries.filter((entry) =>
						entry.events.some((event) => event.type.startsWith("job:")),
					);
					expect(batches.map((entry) => entry.events.map((event) => event.type))).toEqual(
						[
							[
								"job:started",
							],
							[
								"job:completed",
								"item:spawned",
							],
						],
					);
					expect(batches[0]?.sequence).toBeLessThan(batches[1]?.sequence ?? 0);
					expect(batches.at(-1)?.sequence).toBe(checkpoint.sequence);
				}),
			),
		);
	});
});
