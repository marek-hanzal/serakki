import type { Effect } from "effect";

/** A prepared client route value with an exact loader-to-mounted-component lifetime handoff. */
export interface RouteLease<Value> {
	readonly value: Value;
	readonly retainFx: Effect.Effect<Effect.Effect<void>>;
	readonly closeFx: Effect.Effect<void>;
}
