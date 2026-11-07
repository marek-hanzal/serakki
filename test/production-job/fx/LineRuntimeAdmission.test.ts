import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { Effect, Result } from "effect";
import { expect, it } from "vitest";
import { useGameFx } from "~test/support/useGameFx";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { createLineRuntimeAdmissionConfigFx } from "~test/production-job/fx/LineRuntimeAdmission.test/fixture";
import { startFx } from "~/game-start/fx/startFx";
import { startLineFx as startProductionLineFx } from "~/production-job/fx/startLineFx";
import { startLineRuntimeFx } from "~/production-job/fx/startLineRuntimeFx";
import { resolveLineRunFx } from "~/production-job/fx/resolveLineRunFx";
import { advanceRuntimeElapsedFx } from "~/game-tick/fx/advanceRuntimeElapsedFx";
import { CommittedTransitionsFx } from "~/game-runtime/context/CommittedTransitionsFx";
import { readRuntimeFx } from "~/game-runtime/fx/readRuntimeFx";
import { fromRuntimeFn } from "~/game-persistence/fn/fromRuntimeFn";
import { encodeSerakkiSaveFn } from "~/game-persistence/fn/encodeSerakkiSaveFn";
import { decodeSerakkiSaveFx } from "~/game-persistence/fx/decodeSerakkiSaveFx";

it("preserves accepted work and reloadable saves while Available blocks new starts", async () => {
	const config = await Effect.runPromise(createLineRuntimeAdmissionConfigFx());

	await Effect.runPromise(
		Effect.gen(function* () {
			const started = yield* startFx();
			const ownerItemId = started.items[0]!.id;
			yield* spawnItemFx({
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
			const job = yield* startProductionLineFx({
				ownerItemId,
				productionUid: "line:bounded",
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
				productionUid: "line:bounded",
				runtime: before.runtime,
			});
			expect(run.runtimeMs).toBe(1000);
			expect(run.ready).toBe(false);
			expect(run.plan).toBeUndefined();

			const admission = yield* Effect.result(
				startProductionLineFx({
					ownerItemId,
					productionUid: "line:bounded",
				}),
			);
			expect(Result.isFailure(admission)).toBe(true);
			if (Result.isFailure(admission))
				expect(admission.failure).toMatchObject({
					_tag: "JobOwnerBusyError",
					ownerItemId,
				});
			const direct = yield* Effect.result(
				startLineRuntimeFx({
					ownerItemId,
					productionUid: "line:bounded",
					runtime: before.runtime,
				}),
			);
			expect(Result.isFailure(direct)).toBe(true);
			if (Result.isFailure(direct))
				expect(direct.failure).toMatchObject({
					_tag: "JobOwnerBusyError",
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

			// Already paid work pauses while its live Available gate is false.
			yield* advanceRuntimeElapsedFx({
				elapsedMs: 100,
			});
			const waiting = yield* readRuntimeFx();
			expect(waiting.jobs).toMatchObject([
				{
					id: job.id,
					remainingMs: 1000,
				},
			]);
			yield* advanceRuntimeElapsedFx({
				elapsedMs: 100,
			});
			const admitted = yield* readRuntimeFx();
			// Expiry happens after the frozen continuation decision; work resumes next step.
			expect(admitted.jobs).toMatchObject([
				{
					durationMs: 1000,
					remainingMs: 1000,
				},
			]);
			expect(
				admitted.items.find((item) => item.id === "runtime:water")?.location.scope,
			).toBeUndefined();
			yield* advanceRuntimeElapsedFx({
				elapsedMs: 100,
			});
			const recovered = yield* readRuntimeFx();
			expect(recovered.jobs).toMatchObject([
				{
					durationMs: 1000,
					remainingMs: 900,
				},
			]);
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
});
