import { RendererCommandRuntime } from "~/application-runtime/atom/RendererCommandRuntime";
import { Effect } from "effect";
import * as Atom from "effect/reactivity/Atom";

import { applyCheatAvailabilityFx } from "~/application-settings/fx/applyCheatAvailabilityFx";
import { writeCheatAvailabilityFx } from "~/application-settings/fx/writeCheatAvailabilityFx";
import type { CheatAvailabilitySchema } from "~/application-settings/schema/CheatAvailabilitySchema";

/**
 * Publishes cheat availability only after persistence succeeds.
 * Concurrent command execution keeps queued writes alive; the host owns FIFO settlement.
 */
export const setCheatAvailabilityAtom = RendererCommandRuntime.fn(
	(available: CheatAvailabilitySchema.Type) =>
		writeCheatAvailabilityFx(available).pipe(
			Effect.andThen(applyCheatAvailabilityFx(available)),
		),
	{
		concurrent: true,
	},
).pipe(Atom.setIdleTTL(0));
