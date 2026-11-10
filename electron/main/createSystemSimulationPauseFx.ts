import type { EventEmitter } from "node:events";
import { Effect } from "effect";
import type { SerakkiElectronApi } from "../contract/SerakkiElectronApi";

/** Sleep and screen lock are independent reasons; only changes to their union cross IPC. */
export const createSystemSimulationPauseFx = Effect.fn("createSystemSimulationPauseFx")(function* (
	monitor: Pick<EventEmitter, "on" | "removeListener">,
	onChangeFn: (state: SerakkiElectronApi.SimulationPauseState) => void,
) {
	let suspended = false;
	let locked = false;
	let state: SerakkiElectronApi.SimulationPauseState = {
		revision: 0,
		paused: false,
	};
	const publishFn = () => {
		const paused = suspended || locked;
		if (paused === state.paused) return;
		state = {
			revision: state.revision + 1,
			paused,
		};
		onChangeFn(state);
	};
	const onSuspendFn = () => {
		suspended = true;
		publishFn();
	};
	const onResumeFn = () => {
		suspended = false;
		publishFn();
	};
	const onLockFn = () => {
		locked = true;
		publishFn();
	};
	const onUnlockFn = () => {
		locked = false;
		publishFn();
	};
	yield* Effect.sync(() => {
		monitor.on("suspend", onSuspendFn);
		monitor.on("resume", onResumeFn);
		monitor.on("lock-screen", onLockFn);
		monitor.on("unlock-screen", onUnlockFn);
	});
	return {
		readFn: () => state,
		closeFx: Effect.sync(() => {
			monitor.removeListener("suspend", onSuspendFn);
			monitor.removeListener("resume", onResumeFn);
			monitor.removeListener("lock-screen", onLockFn);
			monitor.removeListener("unlock-screen", onUnlockFn);
		}),
	};
});
