import type { EventEmitter } from "node:events";
import { Clock, Effect } from "effect";

/** Main owns awake elapsed time, so renderer wake ordering cannot replay a sleep interval. */
export const createSystemTickClockFx = Effect.fn("createSystemTickClockFx")(function* (
	monitor: Pick<EventEmitter, "on" | "removeListener">,
	onPauseFn: () => void = () => undefined,
) {
	const clock = yield* Clock.Clock;
	let suspended = false;
	let locked = false;
	let pausedAtNanos: bigint | undefined;
	let pausedNanos = 0n;
	const updatePauseFn = () => {
		if (suspended || locked) {
			if (pausedAtNanos !== undefined) return;
			pausedAtNanos = clock.monotonicTimeNanosUnsafe();
			onPauseFn();
		} else if (pausedAtNanos !== undefined) {
			pausedNanos += clock.monotonicTimeNanosUnsafe() - pausedAtNanos;
			pausedAtNanos = undefined;
		}
	};
	const onSuspendFn = () => {
		suspended = true;
		updatePauseFn();
	};
	const onResumeFn = () => {
		suspended = false;
		updatePauseFn();
	};
	const onLockFn = () => {
		locked = true;
		updatePauseFn();
	};
	const onUnlockFn = () => {
		locked = false;
		updatePauseFn();
	};
	monitor.on("suspend", onSuspendFn);
	monitor.on("resume", onResumeFn);
	monitor.on("lock-screen", onLockFn);
	monitor.on("unlock-screen", onUnlockFn);
	return {
		readTimeFx: Effect.sync(() =>
			Number(
				((pausedAtNanos ?? clock.monotonicTimeNanosUnsafe()) - pausedNanos) / 1_000_000n,
			),
		),
		closeFx: Effect.sync(() => {
			monitor.removeListener("suspend", onSuspendFn);
			monitor.removeListener("resume", onResumeFn);
			monitor.removeListener("lock-screen", onLockFn);
			monitor.removeListener("unlock-screen", onUnlockFn);
		}),
	};
});
