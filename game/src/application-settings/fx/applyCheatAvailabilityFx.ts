import { Effect } from "effect";
import { CheatAvailabilityAtom } from "~/application-settings/atom/CheatAvailabilityAtom";
import * as Atom from "effect/reactivity/Atom";

/** Publishes cheat availability only when its accepted value changes. */
export const applyCheatAvailabilityFx = Effect.fn("applyCheatAvailabilityFx")(
	(available: boolean) =>
		Effect.gen(function* () {
			const current = yield* Atom.get(CheatAvailabilityAtom);
			if (current !== available) {
				yield* Atom.set(CheatAvailabilityAtom, available);
			}
		}),
);
