import { RendererCommandRuntime } from "~/renderer/atom/RendererCommandRuntime";
import { Effect } from "effect";
import * as Atom from "effect/reactivity/Atom";

import { applyCheatAvailabilityFx } from "~/settings/fx/applyCheatAvailabilityFx";
import { PlayerPreferences } from "~/settings/service/PlayerPreferences";
import type { CheatAvailabilitySchema } from "~/settings/schema/CheatAvailabilitySchema";

/**
 * Publishes cheat availability after the shared owner accepts memory.
 * Concurrent command execution keeps queued changes alive; persistence runs in the host background.
 */
export const setCheatAvailabilityAtom = RendererCommandRuntime.fn(
	(available: CheatAvailabilitySchema.Type) =>
		PlayerPreferences.pipe(
			Effect.flatMap((preferences) =>
				preferences.updateFx({
					cheats: available,
				}),
			),
			Effect.andThen(applyCheatAvailabilityFx(available)),
		),
	{
		concurrent: true,
	},
).pipe(Atom.setIdleTTL(0));
