import type { Effect } from "effect";
import type { CloudServices } from "~/application-backend/type/CloudServices";

/** Only the cloud server root lends execution of its process-owned capabilities. */
export interface CloudHost {
	readonly runPromiseFn: <A, E>(
		operation: Effect.Effect<A, E, CloudServices>,
		options?: Effect.RunOptions,
	) => Promise<A>;
}
