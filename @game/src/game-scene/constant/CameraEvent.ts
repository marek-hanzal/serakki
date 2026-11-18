import type { CameraCommandSchema } from "~/game-scene/schema/CameraCommandSchema";

/** Canvas camera control; null releases the external director's current intent. */
export const CameraEvent = "camera";

export namespace CameraEvent {
	export type Detail = CameraCommandSchema.Input | null;
}
