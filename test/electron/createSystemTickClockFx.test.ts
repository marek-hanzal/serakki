import { readLineExecutionUidFn } from "~/line-execution/fn/readLineExecutionUidFn";
import { readSpaceInstanceIdFn } from "~/space/fn/readSpaceInstanceIdFn";
import { EventEmitter } from "node:events";
import { Effect } from "effect";
import { TestClock } from "effect/testing";
import { expect, it } from "@effect/vitest";
import { createSystemTickClockFx } from "~electron/main/createSystemTickClockFx";
import { createElectronTickClockFx } from "~/game-tick/fx/createElectronTickClockFx";
import { TickClockFx } from "~/game-tick/context/TickClockFx";
import { TickFx } from "~/game-tick/service/TickFx";
import { createGameSessionFx } from "~/game-session/fx/createGameSessionFx";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { createTickFailureTestConfig } from "~test/game-tick/support/createTickFailureTestConfig";
import { spawnItemFx } from "~test/support/spawnItemFx";
import { startLineFx } from "~test/line-execution/support/startLineTestFx";

it.effect("excludes repeated system suspension from Tick time and releases native listeners", () =>
	Effect.gen(function* () {
		const monitor = new EventEmitter();
		const clock = yield* createSystemTickClockFx(monitor);
		const initialMs = yield* clock.readTimeFx;
		yield* TestClock.adjust(100);
		monitor.emit("suspend");
		yield* TestClock.adjust(3_600_000);
		monitor.emit("suspend");
		expect(yield* clock.readTimeFx).toBe(initialMs + 100);
		yield* TestClock.adjust(3_600_000);
		monitor.emit("resume");
		monitor.emit("resume");
		expect(yield* clock.readTimeFx).toBe(initialMs + 100);
		yield* TestClock.adjust(100);
		expect(yield* clock.readTimeFx).toBe(initialMs + 200);
		monitor.emit("suspend");
		yield* TestClock.adjust(3_600_000);
		monitor.emit("resume");
		expect(yield* clock.readTimeFx).toBe(initialMs + 200);
		yield* clock.closeFx;
		expect(monitor.listenerCount("suspend")).toBe(0);
		expect(monitor.listenerCount("resume")).toBe(0);
		expect(monitor.listenerCount("lock-screen")).toBe(0);
		expect(monitor.listenerCount("unlock-screen")).toBe(0);
	}),
);

it.effect("excludes the union of screen lock and sleep in either resume order", () =>
	Effect.gen(function* () {
		const monitor = new EventEmitter();
		let pauses = 0;
		const clock = yield* createSystemTickClockFx(monitor, () => {
			pauses++;
		});
		const initialMs = yield* clock.readTimeFx;
		monitor.emit("lock-screen");
		yield* TestClock.adjust(1000);
		monitor.emit("suspend");
		yield* TestClock.adjust(3_600_000);
		monitor.emit("resume");
		yield* TestClock.adjust(1000);
		expect(yield* clock.readTimeFx).toBe(initialMs);
		monitor.emit("unlock-screen");
		yield* TestClock.adjust(100);
		expect(yield* clock.readTimeFx).toBe(initialMs + 100);
		monitor.emit("suspend");
		monitor.emit("lock-screen");
		yield* TestClock.adjust(1000);
		monitor.emit("unlock-screen");
		yield* TestClock.adjust(3_600_000);
		expect(yield* clock.readTimeFx).toBe(initialMs + 100);
		monitor.emit("resume");
		yield* TestClock.adjust(100);
		expect(yield* clock.readTimeFx).toBe(initialMs + 200);
		expect(pauses).toBe(2);
		yield* clock.closeFx;
	}),
);

it.effect(
	"keeps an active job unchanged across host sleep and preserves Manual mode on resume",
	() =>
		Effect.gen(function* () {
			const monitor = new EventEmitter();
			const nativeClock = yield* createSystemTickClockFx(monitor);
			const tickClockFx = yield* createElectronTickClockFx(() => ({
				readTickTimeFn: () => Effect.runPromise(nativeClock.readTimeFx),
			}));
			const session = yield* createGameSessionFx({
				config: prepareGameConfigFn(createTickFailureTestConfig()),
				startPaused: true,
			}).pipe(Effect.provideService(TickClockFx, tickClockFx));
			yield* Effect.gen(function* () {
				yield* session.runFx(
					spawnItemFx({
						id: "forge",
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
					}),
				);
				yield* session.runFx(
					startLineFx({
						ownerItemId: "forge",
						executionUid: readLineExecutionUidFn({
							type: "production",
							uid: "line:forge:run",
						}),
					}),
				);
				const advanceFx = session.runFx(
					TickFx.pipe(Effect.flatMap((tick) => tick.advanceRuntime)),
				);
				yield* TestClock.adjust(100);
				yield* advanceFx;
				expect(session.getSnapshotFn().jobs[0]?.remainingMs).toBe(100);
				monitor.emit("suspend");
				yield* TestClock.adjust(6 * 3_600_000);
				// A dark wake reads main's frozen clock without any renderer power callback.
				yield* advanceFx;
				expect(session.getSnapshotFn().jobs[0]?.remainingMs).toBe(100);
				monitor.emit("resume");
				yield* advanceFx;
				expect(session.getSnapshotFn().jobs[0]?.remainingMs).toBe(100);
				yield* TestClock.adjust(100);
				// Native resume did not enable automatic playback in a manually paused session.
				expect(session.getSnapshotFn().jobs[0]?.remainingMs).toBe(100);
				yield* advanceFx;
				expect(session.getSnapshotFn().jobs).toEqual([]);
			}).pipe(
				Effect.ensuring(session.disposeWithoutSaveFx.pipe(Effect.orDie)),
				Effect.ensuring(nativeClock.closeFx),
			);
		}),
);
