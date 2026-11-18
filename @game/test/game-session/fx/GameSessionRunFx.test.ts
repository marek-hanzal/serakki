import { Deferred, Effect, Exit, Fiber } from "effect";
import { describe, expect, it } from "vitest";
import { createSessionFixtureFx } from "./createGameSession.test/fixture";

describe("C++ session finite command admission", () => {
	it("preserves an expected domain refusal without publishing a checkpoint change", async () => {
		await Effect.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					const { commandFx, checkpointFx } = yield* createSessionFixtureFx();
					const before = yield* checkpointFx;
					const exit = yield* Effect.exit(
						commandFx({
							op: "production.start",
							payload: {
								origin: {
									kind: "tool",
								},
								ownerItemId: 999,
								productionUid: 1,
							},
						}),
					);
					expect(Exit.isFailure(exit)).toBe(true);
					if (Exit.isFailure(exit)) {
						expect(exit.cause.reasons).toHaveLength(1);
						const reason = exit.cause.reasons[0];
						expect(reason?._tag).toBe("Fail");
						if (reason?._tag === "Fail")
							expect(reason.error).toMatchObject({
								code: "owner-unavailable",
								itemId: 999,
								domainTag: "ItemNotFoundError",
							});
					}
					expect(yield* checkpointFx).toEqual(before);
				}),
			),
		);
	});
	it("cancels before the exact commit gate without consuming identities or RNG", async () => {
		await Effect.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					const { commandFx, checkpointFx } = yield* createSessionFixtureFx();
					const before = yield* checkpointFx;
					let admissions = 0;
					expect(
						Exit.isFailure(
							yield* Effect.exit(
								commandFx(
									{
										op: "cheat.spawnItem",
										payload: {
											itemUid: 2,
										},
									},
									() => {
										admissions++;
										return false;
									},
								),
							),
						),
					).toBe(true);
					expect(admissions).toBe(1);
					expect(yield* checkpointFx).toEqual(before);
				}),
			),
		);
	});
	it("rejects gameplay while the final save is pending and after release", async () => {
		await Effect.runPromise(
			Effect.scoped(
				Effect.gen(function* () {
					const entered = yield* Deferred.make<void>(),
						release = yield* Deferred.make<void>();
					const { execution, commandFx } = yield* createSessionFixtureFx({
						persist: true,
						writeSaveFx: (save) =>
							Deferred.succeed(entered, undefined).pipe(
								Effect.andThen(Deferred.await(release)),
								Effect.as({
									status: "written" as const,
									slot: save.slot,
									coveredSequence: save.capturedAtSequence,
									writeId: "close",
									savedAtUnixMs: 0,
								}),
							),
					});
					const closing = yield* execution.closeFx("flush").pipe(
						Effect.forkChild({
							startImmediately: true,
						}),
					);
					try {
						yield* Deferred.await(entered);
						const operation = {
							op: "game.acknowledgeEntry" as const,
							payload: {},
						};
						expect(Exit.isFailure(yield* Effect.exit(commandFx(operation)))).toBe(true);
						yield* Deferred.succeed(release, undefined);
						yield* Fiber.join(closing);
						expect(Exit.isFailure(yield* Effect.exit(commandFx(operation)))).toBe(true);
					} finally {
						yield* Deferred.succeed(release, undefined);
					}
				}),
			),
		);
	});
});
