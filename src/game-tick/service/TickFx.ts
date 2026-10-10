import { Context, type Effect } from "effect";

import type { TickPerformance } from "~/game-tick/type/TickPerformance";
import type { GameConfigFx } from "~/game-config/context/GameConfigFx";
import type { RuntimeStoreFx } from "~/game-runtime/context/RuntimeStoreFx";
import type { AdvanceRuntimeElapsedError } from "~/game-tick/fx/advanceRuntimeElapsedFx";
import type { MergeRuntimeFx } from "~/item-merge/context/MergeRuntimeFx";

type RuntimeAdvanceFx = Effect.Effect<
	number,
	AdvanceRuntimeElapsedError,
	RuntimeStoreFx | GameConfigFx | MergeRuntimeFx
>;

interface TickFxService {
	/** Advances due simulation work and returns milliseconds until the next wake. */
	readonly advanceRuntime: RuntimeAdvanceFx;
	/** Discards elapsed simulation-clock time when an Editor session enters or leaves manual mode. */
	readonly rebaseWallClock: Effect.Effect<void, never, never>;
	/** Observes aggregated costs at most once per second; unsubscribe releases the listener. */
	readonly subscribePerformanceFn: (listenerFn: (sample: TickPerformance) => void) => () => void;
}

/** Owns one failure-safe, at-most-once simulation-time budget for a game session. */
export class TickFx extends Context.Service<TickFx, TickFxService>()("TickFx") {
	//
}
