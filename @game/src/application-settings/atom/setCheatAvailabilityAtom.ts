import { RendererCommandRuntime } from "~/application-runtime/atom/RendererCommandRuntime";
import { Effect } from "effect";
import * as Atom from "effect/reactivity/Atom";

import { applyCheatAvailabilityFx } from "~/application-settings/fx/applyCheatAvailabilityFx";
import { CheatAvailabilityPreferences } from "~/application-settings/service/CheatAvailabilityPreferences";
import type { CheatAvailabilitySchema } from "~/application-settings/schema/CheatAvailabilitySchema";

/**
 * Publishes cheat availability after the shared owner accepts memory.
 * Concurrent command execution keeps queued changes alive; persistence runs in the host background.
 */
export const setCheatAvailabilityAtom = RendererCommandRuntime.fn(
	(available: CheatAvailabilitySchema.Type) =>
		CheatAvailabilityPreferences.pipe(
			Effect.flatMap((preferences) => preferences.writeFx(available)),
			Effect.andThen(applyCheatAvailabilityFx(available)),
		),
	{
		concurrent: true,
	},
).pipe(Atom.setIdleTTL(0));
