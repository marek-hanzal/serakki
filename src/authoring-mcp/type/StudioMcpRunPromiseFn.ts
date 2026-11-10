import type { Effect } from "effect";

/** Runs fully provided MCP callbacks in the listener's callback Scope. */
export type StudioMcpRunPromiseFn = <Value, Error>(
	effect: Effect.Effect<Value, Error, never>,
	options?: {
		readonly signal: AbortSignal;
	},
) => Promise<Value>;
