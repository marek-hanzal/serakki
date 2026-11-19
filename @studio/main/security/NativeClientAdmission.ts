import type { Effect } from "effect";

/** Exact native renderer binding; dialogs retain it until the selected operation is admitted. */
export interface NativeClientAdmission {
	readonly withActiveFx: <A, E, R>(
		operation: Effect.Effect<A, E, R>,
	) => Effect.Effect<A, E | Error, R>;
}
