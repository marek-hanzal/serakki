import type { CameraPoseSchema } from "~/game-scene/schema/CameraPoseSchema";

/**
 * Canvas camera framing by an external director.
 *
 * A pose deliberately bypasses ordinary user travel limits so press capture and practice framing
 * keep exact views; later user navigation applies those limits again. Held keyboard input wins: a
 * pose received meanwhile is discarded. Poses are admitted only in a focused, visible document
 * without text focus or a manual camera gesture; an invalid pose leaves the view unchanged.
 *
 * Dispatched on the exact canvas of the `[data-ui="BoardSurface"]` that owns keyboard input:
 *
 * ```js
 * const canvas = document.querySelector('[data-ui="BoardSurface"] canvas');
 * canvas.dispatchEvent(new CustomEvent("camera", { detail: { kind: "pose", x: 0.7, y: 0.3, zoom: 0.8 } }));
 * ```
 */
export const CameraEvent = "camera";

export namespace CameraEvent {
	export type Detail = CameraPoseSchema.Type;
}
