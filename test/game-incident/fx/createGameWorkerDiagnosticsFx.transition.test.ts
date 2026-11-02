import { Clock, Effect, Exit, Scope } from "effect";
import { expect, it, vi } from "vitest";
import { resetSpaceFx } from "~/space/fx/resetSpaceFx";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { createGameWorkerDiagnosticsFx } from "~/game-incident/fx/createGameWorkerDiagnosticsFx";
import { GameWorkerProtocolSchema } from "~/game-worker/schema/GameWorkerProtocolSchema";
import { createGameSessionFx } from "~/game-session/fx/createGameSessionFx";
import { startFx } from "~/game-start/fx/startFx";
import { startTestConfig } from "~test/game-start/support/startTestConfig";

it("captures a real 100-item reset within wire budgets using the exact construction Clock", async () => {
	const scope = Effect.runSync(Scope.make());
	let nowMs = 1_234_000;
	const nativeClock = Effect.runSync(Clock.Clock);
	const readTimeFn = vi.fn(() => nowMs);
	const clock: Clock.Clock = {
		monotonicTimeNanos: nativeClock.monotonicTimeNanos,
		monotonicTimeNanosUnsafe: () => nativeClock.monotonicTimeNanosUnsafe(),
		sleep: (duration) => nativeClock.sleep(duration),
		currentTimeMillis: Effect.sync(readTimeFn),
		currentTimeMillisUnsafe: readTimeFn,
		currentTimeNanos: Effect.sync(() => BigInt(nowMs) * 1_000_000n),
		currentTimeNanosUnsafe: () => BigInt(nowMs) * 1_000_000n,
	};
	const config = prepareGameConfigFn(
		GameConfigSchema.parse({
			...startTestConfig,
			spaces: [
				{
					atmosphereUid: "atmosphere:default",
					uid: "start",
					title: "Start",
					width: 10,
					height: 10,
					board: Array.from(
						{
							length: 100,
						},
						(_, index) => ({
							itemUid: "tree",
							x: index % 10,
							y: Math.floor(index / 10),
						}),
					),
				},
			],
		}),
	);
	const session = await Effect.runPromise(
		createGameSessionFx({
			config,
			startPaused: true,
		}),
	);
	try {
		const diagnostics = Effect.runSync(
			createGameWorkerDiagnosticsFx({
				config,
				session,
				sessionId: "transition:test",
				identity: {
					projectId: "project:test",
					projectRevision: 1,
				},
				restored: false,
			}).pipe(Effect.provideService(Clock.Clock, clock), Scope.provide(scope)),
		);
		expect(diagnostics.captureFn().text.history).toContain(new Date(nowMs).toISOString());
		nowMs += 1000;
		await session.runFn(startFx());
		expect(diagnostics.captureFn().text.history).toContain(
			`## Sequence 1 · ${new Date(nowMs).toISOString()}`,
		);
		nowMs += 1000;
		await session.runFn(
			resetSpaceFx({
				spaceUid: "start",
			}),
		);
		const transition = session.getTransitionSnapshotFn();
		expect(transition.events).toHaveLength(101);
		expect(transition.runtime.items).toHaveLength(100);
		expect(session.getFatalErrorFn()).toBeNull();
		const capture = diagnostics.captureFn();
		GameWorkerProtocolSchema.parse(
			structuredClone({
				protocol: 1,
				sessionId: "transition:test",
				kind: "diagnostics",
				capture,
			}),
		);
		expect(capture.text.history).toContain(
			`## Sequence ${transition.sequence} · ${new Date(nowMs).toISOString()}`,
		);
		expect(capture.text.history).toContain("truncated or unavailable detail");
		expect(capture.state.items).toHaveLength(100);
		nowMs += 1000;
		session.failStopFn("ui", new Error("Product failure"));
		const reads = readTimeFn.mock.calls.length;
		const failed = diagnostics.captureFn();
		expect(readTimeFn).toHaveBeenCalledTimes(reads + 1);
		expect(failed.text.incident).toContain(`Captured: ${new Date(nowMs).toISOString()}`);
		expect(failed.records.at(-1)).toMatchObject({
			event: "session-failed",
			data: {
				source: "ui",
				sequence: transition.sequence,
			},
		});
	} finally {
		await Effect.runPromise(Scope.close(scope, Exit.void));
		await Effect.runPromise(session.disposeWithoutSaveFx);
	}
});
