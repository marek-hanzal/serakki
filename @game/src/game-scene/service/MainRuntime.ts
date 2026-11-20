import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
import type { Effect } from "effect";

/** Main Board canvas lifetime and interaction capability. */
export interface MainRuntime {
	readonly canvas: HTMLCanvasElement;
	/** Current viewport center as a Drop anchor; unavailable during transition or retirement. */
	readonly readViewportCenterLocationFx: Effect.Effect<BoardLocationSchema.Type | null>;
	/** Confirms the exact displayed Space after finite presentation and lighting settle. */
	readonly waitForSpaceFx: (space: number) => Effect.Effect<void, unknown, never>;
	/**
	 * Captures the full viewport after finite state-change feedback and artwork loading settle.
	 * It copies the visible frame once and never renders a second time; close rejects pending captures.
	 */
	readonly capturePngFx: Effect.Effect<string, unknown, never>;
	readonly cancelInteractionFx: Effect.Effect<void, never, never>;
	readonly setInteractionBlockedFx: (blocked: boolean) => Effect.Effect<void, never, never>;
	/** Presentation-only arc tuning in degrees above the Board; 90 is vertical. */
	readonly setCelestialMaterialArcTiltFx: (degrees: number) => Effect.Effect<void>;
	readonly closeFx: Effect.Effect<void, never, never>;
}
