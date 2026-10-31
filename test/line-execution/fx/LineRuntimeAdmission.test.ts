import { readLineExecutionUidFn } from "~/line-execution/fn/readLineExecutionUidFn";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { Effect, Result } from "effect";
import { expect, it } from "vitest";
import { useGameFx } from "~test/support/useGameFx";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { bufferInputMaterialForTestFx } from "~test/support/bufferInputMaterialForTestFx";
import { createLineRuntimeAdmissionConfigFx } from "~test/line-execution/fx/LineRuntimeAdmission.test/fixture";
import { startFx } from "~/game-start/fx/startFx";
import { enqueueLineFx } from "~/line-execution/fx/enqueueLineFx";
import { attemptQueuedLineStartFx } from "~/line-execution/fx/attemptQueuedLineStartFx";
import { startLineRuntimeFx } from "~/line-execution/fx/startLineRuntimeFx";
import { resolveLineRunFx } from "~/line-execution/fx/resolveLineRunFx";
import { advanceRuntimeElapsedFx } from "~/game-tick/fx/advanceRuntimeElapsedFx";
import { CommittedTransitionsFx } from "~/game-runtime/context/CommittedTransitionsFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { fromRuntimeFn } from "~/game-persistence/fn/fromRuntimeFn";
import { encodeSerakkiSaveFn } from "~/game-persistence/fn/encodeSerakkiSaveFn";
import { decodeSerakkiSaveFx } from "~/game-persistence/fx/decodeSerakkiSaveFx";

it.each([
	"disable",
	"unsafe-duration",
	"nonfinite-duration",
] as const)(
	"preserves accepted work and reloadable saves while %s blocks new starts",
	async (mode) => {
		const config = await Effect.runPromise(createLineRuntimeAdmissionConfigFx(mode));
		const expectedReason = mode === "disable" ? "disabled" : "invalid-runtime";
		await Effect.runPromise(
			Effect.gen(function* () {
				const started = yield* startFx();
				const ownerItemId = started.items[0]!.id;
				const water = yield* spawnItemFx({
					id: "runtime:water",
					itemUid: "water",
					location: {
						scope: "board",
						space: readSpaceInstanceIdFn({
							spaceUid: "initial",
						}),
						position: {
							x: 2,
							y: 0,
						},
					},
				});
				yield* bufferInputMaterialForTestFx({
					ownerItemId,
					executionUid: readLineExecutionUidFn({
						type: "production",
						uid: "line:bounded",
					}),
					inputIndex: 1,
					sourceItemId: water.id,
					sourceItemRevision: water.revision,
				});
				const request = yield* enqueueLineFx({
					ownerItemId,
					executionUid: readLineExecutionUidFn({
						type: "production",
						uid: "line:bounded",
					}),
				});
				yield* spawnItemFx({
					id: "runtime:modifier",
					itemUid: "modifier",
					location: {
						scope: "board",
						space: readSpaceInstanceIdFn({
							spaceUid: "initial",
						}),
						position: {
							x: 1,
							y: 0,
						},
					},
				});
				const transitions = yield* CommittedTransitionsFx;
				const before = yield* transitions.read;
				const beforeBytes = encodeSerakkiSaveFn({
					version: "1.0",
					state: fromRuntimeFn({
						runtime: before.runtime,
					}),
				});
				const run = yield* resolveLineRunFx({
					ownerItemId,
					executionUid: readLineExecutionUidFn({
						type: "production",
						uid: "line:bounded",
					}),
					runtime: before.runtime,
				});
				expect(run.runtimeMs).toBe(mode === "disable" ? 1000 : undefined);
				expect(run.ready).toBe(false);
				expect(run.plan).toBeUndefined();
				const attempted = yield* attemptQueuedLineStartFx({
					requestId: request.id,
					runtime: before.runtime,
				});
				expect(attempted).toMatchObject({
					type: "blocked",
					error: {
						_tag: "LineRunUnavailableError",
						reason: expectedReason,
					},
				});
				expect(attempted.runtime).toBe(before.runtime);
				const admission = yield* Effect.result(
					enqueueLineFx({
						ownerItemId,
						executionUid: readLineExecutionUidFn({
							type: "production",
							uid: "line:bounded",
						}),
					}),
				);
				expect(Result.isFailure(admission)).toBe(true);
				if (Result.isFailure(admission))
					expect(admission.failure).toMatchObject({
						_tag: "LineRunUnavailableError",
						reason: expectedReason,
					});
				const direct = yield* Effect.result(
					startLineRuntimeFx({
						ownerItemId,
						executionUid: readLineExecutionUidFn({
							type: "production",
							uid: "line:bounded",
						}),
						runtime: before.runtime,
					}),
				);
				expect(Result.isFailure(direct)).toBe(true);
				if (Result.isFailure(direct))
					expect(direct.failure).toMatchObject({
						_tag: "LineRunUnavailableError",
						reason: expectedReason,
					});
				expect(yield* transitions.read).toBe(before);
				const blockedBytes = encodeSerakkiSaveFn({
					version: "1.0",
					state: fromRuntimeFn({
						runtime: yield* readRuntimeFx(),
					}),
				});
				expect(blockedBytes).toEqual(beforeBytes);
				yield* decodeSerakkiSaveFx(blockedBytes);

				// The first Tick still sees the blocker; its passive aging cannot spend the queued units.
				yield* advanceRuntimeElapsedFx({
					elapsedMs: 100,
				});
				const waiting = yield* readRuntimeFx();
				expect(waiting.jobs).toEqual([]);
				expect(waiting.jobQueue).toEqual([
					request,
				]);
				expect(
					waiting.items.find((item) => item.id === ownerItemId)?.remainingUnits,
				).toBeUndefined();
				yield* advanceRuntimeElapsedFx({
					elapsedMs: 100,
				});
				const admitted = yield* readRuntimeFx();
				expect(admitted.jobQueue).toEqual([]);
				// Expiry retries the request in the same boundary without retroactive Job time.
				expect(admitted.jobs).toMatchObject([
					{
						durationMs: 1000,
						remainingMs: 1000,
					},
				]);
				expect(
					admitted.items.find((item) => item.id === "runtime:water")?.location.scope,
				).toBe("job");
				if (mode !== "disable")
					yield* spawnItemFx({
						id: "runtime:later-modifier",
						itemUid: "modifier",
						location: {
							scope: "board",
							space: readSpaceInstanceIdFn({
								spaceUid: "initial",
							}),
							position: {
								x: 1,
								y: 0,
							},
						},
					});
				yield* advanceRuntimeElapsedFx({
					elapsedMs: 100,
				});
				const recovered = yield* readRuntimeFx();
				expect(recovered.jobQueue).toEqual([]);
				expect(recovered.jobs).toMatchObject([
					{
						durationMs: 1000,
						remainingMs: 900,
					},
				]);
				expect(
					recovered.items.find((item) => item.id === ownerItemId)?.remainingUnits,
				).toBe(1);
				yield* decodeSerakkiSaveFx(
					encodeSerakkiSaveFn({
						version: "1.0",
						state: fromRuntimeFn({
							runtime: recovered,
						}),
					}),
				);
			}).pipe(
				useGameFx({
					config,
				}),
			),
		);
	},
);
