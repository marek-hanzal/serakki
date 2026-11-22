import { Effect } from "effect";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { CheatAvailabilityAtom } from "~/settings/atom/CheatAvailabilityAtom";
import { SimpleModePreferenceAtom } from "~/settings/atom/SimpleModePreferenceAtom";
import type { GameWorkerClient } from "~/game-worker/type/GameWorkerClient";
import type { GameWorkerProtocolSchema } from "~/game-worker/schema/GameWorkerProtocolSchema";

/**
 * The installed Game Scope forwards accepted global preferences and joins them before Worker close.
 * Speed up is a Cheat control, so revoking Cheats returns automatic simulation to 1×.
 */
export const bindInstalledGamePreferencesFx = Effect.fn("bindInstalledGamePreferencesFx")(
	function* (game: GameWorkerClient, initial: GameWorkerProtocolSchema.Open["preferences"]) {
		const registry = yield* AtomRegistry.AtomRegistry;
		let accepted = initial;
		let cheats = registry.get(CheatAvailabilityAtom);
		let pending = Promise.resolve();
		let active = true;
		const enqueueFn = (operation: GameWorkerProtocolSchema.Operation) => {
			pending = pending
				.then(() => game.requestFn(operation))
				.then(
					() => undefined,
					(cause: unknown) => game.failStopFn("host", cause),
				);
		};
		const publishSimpleModeFn = () => {
			if (!active) return;
			const simpleMode = registry.get(SimpleModePreferenceAtom);
			if (simpleMode === accepted.simpleMode) return;
			accepted = {
				simpleMode,
			};
			enqueueFn({
				op: "session.preferences",
				payload: accepted,
			});
		};
		const publishCheatsFn = () => {
			if (!active) return;
			const next = registry.get(CheatAvailabilityAtom);
			if (next === cheats) return;
			cheats = next;
			if (!cheats)
				enqueueFn({
					op: "playback.setSpeed",
					payload: {
						speedMultiplier: 1,
					},
				});
		};
		const unsubscribeSimpleModeFn = registry.subscribe(
			SimpleModePreferenceAtom,
			publishSimpleModeFn,
		);
		const unsubscribeCheatsFn = registry.subscribe(CheatAvailabilityAtom, publishCheatsFn);
		publishSimpleModeFn();
		const retireFx = Effect.promise(() => {
			active = false;
			unsubscribeSimpleModeFn();
			unsubscribeCheatsFn();
			return pending;
		});
		yield* Effect.addFinalizer(() => retireFx);
		yield* Effect.promise(() => pending);
		return retireFx;
	},
);
