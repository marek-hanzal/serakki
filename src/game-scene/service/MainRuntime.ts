import type { Effect } from "effect";

/** Main Board canvas lifetime and interaction capability. */
export interface MainRuntime {
	readonly canvas: HTMLCanvasElement;
	/** Captures the full viewport after finite state-change feedback and artwork loading settle. */
	readonly capturePngFx: Effect.Effect<string, unknown, never>;
	readonly cancelInteractionFx: Effect.Effect<void, never, never>;
	readonly setInteractionBlockedFx: (blocked: boolean) => Effect.Effect<void, never, never>;
	/** Presentation-only arc tuning in degrees above the Board; 90 is vertical. */
	readonly setCelestialMaterialArcTiltFx: (degrees: number) => Effect.Effect<void>;
	readonly closeFx: Effect.Effect<void, never, never>;
}
