import { Effect } from "effect";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { CheatAvailabilityAtom } from "~/application-settings/atom/CheatAvailabilityAtom";
import { SimpleModePreferenceAtom } from "~/application-settings/atom/SimpleModePreferenceAtom";
import type { GameWorkerClient } from "~/game-worker/type/GameWorkerClient";
import type { GameWorkerProtocolSchema } from "~/game-worker/schema/GameWorkerProtocolSchema";

/** The installed Game Scope forwards accepted global preferences and joins them before Worker close. */
export const bindInstalledGamePreferencesFx = Effect.fn("bindInstalledGamePreferencesFx")(
	function* (game: GameWorkerClient, initial: GameWorkerProtocolSchema.Open["preferences"]) {
		const registry = yield* AtomRegistry.AtomRegistry;
		let accepted = initial;
		let pending = Promise.resolve();
		let active = true;
		const publishFn = () => {
			if (!active) return;
			const simpleMode = registry.get(SimpleModePreferenceAtom);
			const next = {
				simpleMode: simpleMode,
				cheats: registry.get(CheatAvailabilityAtom),
			};
			if (next.simpleMode === accepted.simpleMode && next.cheats === accepted.cheats) return;
			accepted = next;
			pending = pending
				.then(() =>
					game.requestFn({
						op: "session.preferences",
						payload: next,
					}),
				)
				.then(
					() => undefined,
					(cause: unknown) => game.failStopFn("host", cause),
				);
		};
		const unsubscribeSimpleModeFn = registry.subscribe(SimpleModePreferenceAtom, publishFn);
		const unsubscribeCheatsFn = registry.subscribe(CheatAvailabilityAtom, publishFn);
		publishFn();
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
