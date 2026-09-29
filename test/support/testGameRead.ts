import { Effect } from "effect";

import type { Game } from "~/installed-game/type/Game";

/** Runs service-free read effects for test-only Game fixtures. */
export const testGameRead = ((effect: Effect.Effect<unknown, unknown>) =>
	// biome-ignore lint/nursery/noUnsafeTypeAssertion: Renderer-only fixtures pass service-free reads here; serviceful reads use a real GameSession fixture.
	Effect.runSyncExit(effect)) as Game["readFn"];
