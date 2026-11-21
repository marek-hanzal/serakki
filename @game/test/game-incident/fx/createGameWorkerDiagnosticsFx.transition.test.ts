import { Clock, Effect } from "effect";
import { expect, it } from "vitest";
import { GameWorkerProtocolSchema } from "~/game-worker/schema/GameWorkerProtocolSchema";
import { createSessionConfigFn } from "~test/game-session/fx/createGameSession.test/fixture";
import { createDiagnosticExecutionFx } from "./createGameWorkerDiagnosticsFx.test/fixture";

it("captures a real 100-item reset within wire budgets using the exact construction Clock", async () => {
	let nowMs = 1_234_000;
	const nativeClock = Effect.runSync(Clock.Clock);
	const readTimeFn = () => nowMs;
	const clock: Clock.Clock = {
		monotonicTimeNanos: nativeClock.monotonicTimeNanos,
		monotonicTimeNanosUnsafe: () => nativeClock.monotonicTimeNanosUnsafe(),
		sleep: (duration) => nativeClock.sleep(duration),
		currentTimeMillis: Effect.sync(readTimeFn),
		currentTimeMillisUnsafe: readTimeFn,
		currentTimeNanos: Effect.sync(() => BigInt(nowMs) * 1_000_000n),
		currentTimeNanosUnsafe: () => BigInt(nowMs) * 1_000_000n,
	};
	const config = createSessionConfigFn();
	config.spaces[0]!.width = 10;
	config.spaces[0]!.height = 10;
	config.spaces[0]!.board = Array.from(
		{
			length: 100,
		},
		(_, index) => ({
			itemUid: 1,
			x: index % 10,
			y: Math.floor(index / 10),
		}),
	);
	await Effect.runPromise(
		Effect.scoped(
			Effect.gen(function* () {
				const fixture = yield* createDiagnosticExecutionFx({
					config,
					sessionId: "transition:test",
				});
				expect((yield* fixture.captureFx).text.history).toContain(
					new Date(nowMs).toISOString(),
				);
				nowMs += 1000;
				const before = yield* fixture.checkpointFx;
				yield* fixture.commandFx({
					op: "studio.resetSpace",
					payload: {
						space: before.state.currentSpace,
						spaceUid: 10,
					},
				});
				const diagnostics = yield* fixture.execution.captureDiagnosticsFx;
				expect(diagnostics.checkpoint.state.items).toHaveLength(100);
				expect(diagnostics.history.entries.at(-1)?.truncated).toBe(true);
				expect(diagnostics.history.entries.at(-1)?.events).toHaveLength(100);
				expect(fixture.execution.readSnapshotFn().fatal).toBeNull();
				const capture = yield* fixture.captureFx;
				GameWorkerProtocolSchema.parse(
					structuredClone({
						protocol: 1,
						sessionId: "transition:test",
						kind: "diagnostics",
						capture,
					}),
				);
				expect(capture.text.history).toContain(
					`## Sequence ${diagnostics.checkpoint.sequence} · ${new Date(nowMs).toISOString()}`,
				);
				expect(capture.text.history).toContain("truncated or unavailable detail");
				expect(capture.checkpoint).toEqual(diagnostics.checkpoint);
				nowMs += 1000;
				fixture.execution.freezeFn("presentation", new Error("Product failure"));
				yield* fixture.execution.quiesceFx;
				const failed = yield* fixture.captureFx;
				expect(failed.text.incident).toContain(
					`Captured: ${new Date(nowMs).toISOString()}`,
				);
				expect(failed.records.at(-1)).toMatchObject({
					event: "session-failed",
					level: "fatal",
					data: {
						source: "presentation",
						sequence: diagnostics.checkpoint.sequence,
					},
				});
			}),
		).pipe(Effect.provideService(Clock.Clock, clock)),
	);
});
