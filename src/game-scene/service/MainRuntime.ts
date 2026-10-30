import type { Effect } from "effect";

/** Main Board canvas lifetime and interaction capability. */
export interface MainRuntime {
	readonly canvas: HTMLCanvasElement;
	/** Captures the full viewport after finite state-change feedback and artwork loading settle. */
	readonly capturePngFx: Effect.Effect<string, unknown, never>;
	readonly cancelInteractionFx: Effect.Effect<void, never, never>;
	/** Reprojects caller-owned surface material controls without changing Engine state. */
	readonly refreshLightingFx: Effect.Effect<void, never, never>;
	readonly setInteractionBlockedFx: (blocked: boolean) => Effect.Effect<void, never, never>;
	readonly closeFx: Effect.Effect<void, never, never>;
}
