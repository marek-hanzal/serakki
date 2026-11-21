import type { AtmosphereBackgroundSchema } from "~/atmosphere/schema/AtmosphereBackgroundSchema";

/** Whole-appearance weights, including color-only and hidden/black endpoints. */
export interface AtmosphereBackgroundSample {
	/** Renderer-owned ping-pong tile; no GPU object or capture enters authored/runtime data. */
	readonly capture?: 0 | 1;
	readonly background?: AtmosphereBackgroundSchema.Type;
	readonly weight: number;
	/** Game milliseconds per horizontal repeat, independent of the selected phase. Omission disables drift. */
	readonly periodMs?: number;
	/** Renderer-owned repeat offset; authored sampling does not reconstruct elapsed days. */
	readonly offset?: number;
}
