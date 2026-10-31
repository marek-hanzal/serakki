import { readLineExecutionUidFn } from "~/line-execution/fn/readLineExecutionUidFn";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { Effect, Result } from "effect";
import { expect, it } from "vitest";
import { useGameFx } from "~test/support/useGameFx";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { createJobTestConfig } from "~test/line-execution/support/jobTestConfig";
import { CommittedTransitionsFx } from "~/game-runtime/context/CommittedTransitionsFx";
import { modifyRuntimeFx } from "~/game-runtime/fx/modifyRuntimeFx";
import { RuntimeCheckResultSchema } from "~/game-runtime/schema/RuntimeCheckResultSchema";
import { fromRuntimeFn } from "~/game-persistence/fn/fromRuntimeFn";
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
				yield* spawnItemFx({
					id: "owner",
					itemUid: "forge",
					location: {
						scope: "board",
						space: readSpaceInstanceIdFn({
							spaceUid: "home",
						}),
						position: {
							x: 0,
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
				const attempted = yield* Effect.result(
					modifyRuntimeFx((runtime) =>
						Effect.succeed([
							undefined,
							{
								...runtime,
								jobs: [
									{
										id: "job:invalid",
										ownerItemId: "owner",
										lineUid: "line:forge:run",
										executionUid: readLineExecutionUidFn({
											type: "production",
											uid: "line:forge:run",
										}),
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
						jobId: "job:invalid",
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
					state: fromRuntimeFn({
						runtime: after.runtime,
					}),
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
