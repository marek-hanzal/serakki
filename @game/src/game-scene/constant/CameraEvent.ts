import type { CameraCommandSchema } from "~/game-scene/schema/CameraCommandSchema";

/**
 * Canvas camera control; null releases the external director's current intent.
 *
 * `move` and `pose` deliberately bypass ordinary user travel limits so press capture and practice
 * framing keep exact poses. Held keyboard input wins: external samples received meanwhile are
 * discarded and never resumed. Commands are admitted only in a focused, visible document without
 * text focus or a manual camera gesture; an invalid command leaves view and intent unchanged.
 *
 * Dispatched on the exact canvas of the `[data-ui="BoardSurface"]` that owns keyboard input:
 *
 * ```js
 * const canvas = document.querySelector('[data-ui="BoardSurface"] canvas');
 * canvas.dispatchEvent(new CustomEvent("camera", { detail: { kind: "pose", x: 0.7, y: 0.3, zoom: 0.8 } }));
 * canvas.dispatchEvent(new CustomEvent("camera", { detail: null })); // release in the director's stop path
 * ```
 */
export const CameraEvent = "camera";

export namespace CameraEvent {
	export type Detail = CameraCommandSchema.Input | null;
}
