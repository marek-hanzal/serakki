import type { CameraPoseSchema } from "~/game-scene/schema/CameraPoseSchema";

/**
 * Canvas camera framing by an external director; null releases the director's hold.
 *
 * A pose deliberately bypasses ordinary user travel limits so press capture and practice framing
 * keep exact views. It then suppresses edge navigation until null release, a pan key press, a
 * right-button press on the canvas, or any camera cancel (`0` fit, blur, hidden document, block,
 * resize, surface change, text focus, modifier keydown). Wheel zoom stays available meanwhile and
 * moves the view within ordinary travel limits. Held keyboard input wins: a pose received
 * meanwhile is discarded. Poses are admitted only in a focused, visible document without text
 * focus or a manual camera gesture; an invalid pose leaves view and hold unchanged.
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
	export type Detail = CameraPoseSchema.Type | null;
}
