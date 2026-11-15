import { Effect, Result } from "effect";
import { expect, it } from "vitest";
import { useGameFx } from "~test/support/useGameFx";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { createJobTestConfig, JobTestUids } from "~test/production-job/support/jobTestConfig";
import { CommittedTransitionsFx } from "~/game-runtime/context/CommittedTransitionsFx";
import { modifyRuntimeFx } from "~/game-runtime/fx/modifyRuntimeFx";
import { RuntimeCheckResultSchema } from "~/game-runtime/schema/RuntimeCheckResultSchema";
import { RuntimeStoreFx } from "~/game-runtime/context/RuntimeStoreFx";
import { encodeSerakkiSaveFn } from "~/game-persistence/fn/encodeSerakkiSaveFn";
import { decodeSerakkiSaveFx } from "~/game-persistence/fx/decodeSerakkiSaveFx";

it.each([
	{
		durationMs: Infinity,
		remainingMs: Infinity,
		reason: "invalid-duration",
		durationDiagnostic: "Infinity",
		remainingDiagnostic: "Infinity",
	},
	{
		durationMs: Number.MAX_SAFE_INTEGER + 1,
		remainingMs: Number.MAX_SAFE_INTEGER + 1,
		reason: "invalid-duration",
		durationDiagnostic: Number.MAX_SAFE_INTEGER + 1,
		remainingDiagnostic: Number.MAX_SAFE_INTEGER + 1,
	},
	{
		durationMs: 1000,
		remainingMs: NaN,
		reason: "invalid-remaining",
		durationDiagnostic: 1000,
		remainingDiagnostic: "NaN",
	},
])(
	"rejects invalid captured Job time before Runtime or save publication ($reason, $durationMs/$remainingMs)",
	({ durationMs, remainingMs, reason, durationDiagnostic, remainingDiagnostic }) => {
		Effect.runSync(
			Effect.gen(function* () {
				const owner = yield* spawnItemFx({
					itemUid: JobTestUids.forge,
					spaceUid: JobTestUids.home,
					position: {
						x: 0,
						y: 0,
					},
				});
				const transitions = yield* CommittedTransitionsFx;
				const store = yield* RuntimeStoreFx;
				const before = yield* transitions.read;
				const beforeBytes = encodeSerakkiSaveFn({
					version: "1.0",
					checkpoint: yield* store.readCheckpoint,
				});
				const attempted = yield* Effect.result(
					modifyRuntimeFx((runtime) =>
						Effect.succeed([
							undefined,
							{
								...runtime,
								jobs: [
									{
										id: 900_000,
										ownerItemId: owner.id,
										productionUid: JobTestUids.line,
										durationMs,
										remainingMs,
									},
								],
							},
						] as const),
					),
				);
				expect(Result.isFailure(attempted)).toBe(true);
				if (Result.isFailure(attempted)) {
					expect(attempted.failure._tag).toBe("RuntimeInvalidError");
					expect(attempted.failure.result.issues).toContainEqual({
						type: "job:time-invalid",
						jobId: 900_000,
						reason,
						durationMs: durationDiagnostic,
						remainingMs: remainingDiagnostic,
					});
					// The failure can cross strict diagnostic/JSON boundaries without fabricating a valid time.
					expect(
						RuntimeCheckResultSchema.parse(
							JSON.parse(JSON.stringify(attempted.failure.result)),
						),
					).toEqual(attempted.failure.result);
				}
				const after = yield* transitions.read;
				expect(after).toBe(before);
				const afterBytes = encodeSerakkiSaveFn({
					version: "1.0",
					checkpoint: yield* store.readCheckpoint,
				});
				expect(afterBytes).toEqual(beforeBytes);
				yield* decodeSerakkiSaveFx(afterBytes);
			}).pipe(
				useGameFx({
					config: createJobTestConfig(),
				}),
			),
		);
	},
);
