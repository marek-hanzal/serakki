import { Clock, Effect, Layer } from "effect";

import { TickFx } from "~/game-tick/service/TickFx";

const TickTestClockAdvance = Symbol("TickTestClockAdvance");

interface TickTestClock extends Clock.Clock {
	readonly [TickTestClockAdvance]: (elapsedMs: number) => Effect.Effect<void>;
}

const isTickTestClock = (clock: Clock.Clock): clock is TickTestClock =>
	TickTestClockAdvance in clock && typeof clock[TickTestClockAdvance] === "function";

const makeTickTestClockFx = Effect.fn("makeTickTestClockFx")(function* () {
	const liveClock = yield* Clock.Clock;
	let nowMs = 0;
	const readNanosFn = () => BigInt(Math.trunc(nowMs * 1_000_000));
	return {
		currentTimeMillisUnsafe: () => nowMs,
		currentTimeMillis: Effect.sync(() => nowMs),
		currentTimeNanosUnsafe: readNanosFn,
		currentTimeNanos: Effect.sync(readNanosFn),
		monotonicTimeNanosUnsafe: readNanosFn,
		monotonicTimeNanos: Effect.sync(readNanosFn),
		sleep: (duration) => liveClock.sleep(duration),
		[TickTestClockAdvance]: (elapsedMs) =>
			Effect.sync(() => {
				nowMs += elapsedMs;
			}),
	} satisfies TickTestClock;
});

export const TickTestClockLayer = Layer.effect(Clock.Clock, makeTickTestClockFx());

interface WakeTickAfterProps {
	readonly elapsedMs: number;
}

/** Delays one automatic wake; it never requests an explicit simulation-time replay. */
export const wakeTickAfterFx = Effect.fn("wakeTickAfterFx")(function* ({
	elapsedMs,
}: WakeTickAfterProps) {
	const clock = yield* Clock.Clock;
	if (!isTickTestClock(clock)) {
		throw new Error("wakeTickAfterFx requires the test-owned Tick clock.");
	}
	yield* clock[TickTestClockAdvance](elapsedMs);
	yield* (yield* TickFx).advanceRuntime;
});
