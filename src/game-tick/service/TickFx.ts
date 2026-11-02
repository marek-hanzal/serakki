import { Context, type Effect } from "effect";

import type { TickPerformance } from "~/game-tick/type/TickPerformance";
import type { GameConfigFx } from "~/game-config/context/GameConfigFx";
import type { RuntimeStoreFx } from "~/game-runtime/context/RuntimeStoreFx";
import type { advanceRuntimeElapsedFx } from "~/game-tick/fx/advanceRuntimeElapsedFx";
import type { InteractionRuntimeFx } from "~/item-apply-receive/context/InteractionRuntimeFx";

type RuntimeAdvanceFx = Effect.Effect<
	number,
	advanceRuntimeElapsedFx.Error,
	RuntimeStoreFx | GameConfigFx | InteractionRuntimeFx
>;

interface TickFxService {
	/** Advances at most one due fixed step and returns milliseconds until the next wake. */
	readonly advanceRuntime: RuntimeAdvanceFx;
	/** Restarts the local cadence when automatic playback pauses or resumes. */
	readonly rebaseWallClock: Effect.Effect<void, never, never>;
	/** Observes aggregated costs at most once per second; unsubscribe releases the listener. */
	readonly subscribePerformanceFn: (listenerFn: (sample: TickPerformance) => void) => () => void;
}

/** Owns failure-safe automatic pacing without real-time catch-up or simulation debt. */
export class TickFx extends Context.Service<TickFx, TickFxService>()("TickFx") {
	//
}
