import { RendererCommandRuntime } from "~/renderer/atom/RendererCommandRuntime";
import { Effect } from "effect";
import * as Atom from "effect/reactivity/Atom";

import { CheatAvailabilityAtom } from "~/settings/atom/CheatAvailabilityAtom";
import { PlayerPreferences } from "~/settings/service/PlayerPreferences";

/**
 * Publishes cheat availability after the shared owner accepts memory.
 * Concurrent command execution keeps queued changes alive; persistence runs in the host background.
 */
export const setCheatAvailabilityAtom = RendererCommandRuntime.fn(
	(available: boolean) =>
		PlayerPreferences.pipe(
			Effect.flatMap((preferences) =>
				preferences.updateFx({
					cheats: available,
				}),
			),
			Effect.andThen(Atom.set(CheatAvailabilityAtom, available)),
		),
	{
		concurrent: true,
	},
).pipe(Atom.setIdleTTL(0));
