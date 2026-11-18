import { Effect } from "effect";
import { describe, expect, it } from "vitest";
import { createSessionFixtureFx } from "./createGameSession.test/fixture";

describe("C++ session readiness replay", () => {
	it("replays one current context and every later committed sequence in order", async () => {
		await Effect.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					const { execution, commandFx, checkpointFx } = yield* createSessionFixtureFx();
					yield* commandFx({
						op: "cheat.spawnItem",
						payload: {
							itemUid: 2,
						},
					});
					const initial = execution.readSnapshotFn().sequence;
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
						yield* commandFx({
							op: "simulation.advance",
							payload: {
								steps: 1,
							},
						});
						expect(delivered).toEqual([
							initial,
							initial + 1,
							initial + 2,
						]);
						expect((yield* checkpointFx).sequence).toBe(delivered.at(-1));
					} finally {
						unsubscribe();
					}
				}),
			),
		);
	});
});
