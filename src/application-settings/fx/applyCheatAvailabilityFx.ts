import { Deferred, Effect } from "effect";
import { CheatAvailabilityAtom } from "~/application-settings/atom/CheatAvailabilityAtom";
import { cheatAvailabilityReady } from "~/application-settings/deferred/cheatAvailabilityReady";
import * as Atom from "effect/reactivity/Atom";

/** Publishes changed cheat availability and completes initial readiness once. */
export const applyCheatAvailabilityFx = Effect.fn("applyCheatAvailabilityFx")(
	(available: boolean) =>
		Effect.gen(function* () {
			const current = yield* Atom.get(CheatAvailabilityAtom);
			if (current !== available) {
				yield* Atom.set(CheatAvailabilityAtom, available);
			}
			yield* Deferred.succeed(cheatAvailabilityReady, undefined);
		}),
);
