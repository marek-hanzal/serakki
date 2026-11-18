import { Effect, Exit } from "effect";
import { describe, expect, it } from "vitest";
import { createSessionFixtureFx } from "./createGameSession.test/fixture";

describe("C++ session disposal admission", () => {
	it("excludes a cancelled precommit write from the final persisted checkpoint", async () => {
		await Effect.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					const { execution, commandFx, checkpointFx, writes } =
						yield* createSessionFixtureFx({
							persist: true,
						});
					const before = yield* checkpointFx;
					const cancelled = yield* Effect.exit(
						commandFx(
							{
								op: "cheat.spawnItem",
								payload: {
									itemUid: 2,
								},
							},
							() => false,
						),
					);
					expect(Exit.isFailure(cancelled)).toBe(true);
					yield* execution.closeFx("flush");
					expect(writes).toHaveLength(1);
					expect(writes[0]?.checkpoint).toEqual(before);
					expect(execution.readSnapshotFn().fatal).toBeNull();
				}),
			),
		);
	});
});
