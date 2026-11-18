import { Effect, Exit, Fiber } from "effect";
import { describe, expect, it } from "vitest";
import { createSessionFixtureFx } from "./createGameSession.test/fixture";

describe("C++ session synchronous admission", () => {
	it("permits reentrant close during readiness replay and removes later notifications", async () => {
		await Effect.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					const { execution, commandFx } = yield* createSessionFixtureFx();
					let notifications = 0;
					const closing = execution.closeFx("discard");
					let disposed: Fiber.Fiber<void, unknown> | undefined;
					const unsubscribe = execution.subscribeFn(() => {
						notifications++;
						disposed ??= Effect.runFork(closing);
					});
					try {
						expect(notifications).toBe(1);
						if (disposed === undefined)
							throw new Error("Close was not started by readiness replay.");
						yield* Fiber.join(disposed);
						expect(
							Exit.isFailure(
								yield* Effect.exit(
									commandFx({
										op: "game.acknowledgeEntry",
										payload: {},
									}),
								),
							),
						).toBe(true);
						expect(notifications).toBe(1);
						expect(execution.readSnapshotFn().fatal).toBeNull();
					} finally {
						unsubscribe();
					}
				}),
			),
		);
	});
	it("keeps the old committed context at admission and publishes the complete next commit before return", async () => {
		await Effect.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					const { execution, commandFx, checkpointFx } = yield* createSessionFixtureFx();
					const before = yield* checkpointFx;
					const observed: number[] = [];
					const unsubscribe = execution.subscribeFn(() =>
						observed.push(execution.readSnapshotFn().sequence),
					);
					try {
						yield* commandFx(
							{
								op: "cheat.spawnItem",
								payload: {
									itemUid: 2,
								},
							},
							() => {
								expect(execution.readSnapshotFn().sequence).toBe(before.sequence);
								expect(observed).toEqual([
									before.sequence,
								]);
								return true;
							},
						);
						const after = yield* checkpointFx;
						expect(after.state.items).toHaveLength(before.state.items.length + 1);
						expect(observed).toEqual([
							before.sequence,
							after.sequence,
						]);
					} finally {
						unsubscribe();
					}
				}),
			),
		);
	});
});
