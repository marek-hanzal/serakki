import url from "~/game-scene/asset/default-cursor.png?url";
import type { CursorSchema } from "~/game-config/schema/CursorSchema";

/** Application-owned artwork and click point, shared by playback and Studio preview. */
export const DefaultGameCursor = {
	url,
	hotspotX: 8,
	hotspotY: 4,
} as const satisfies Pick<CursorSchema.Type, "hotspotX" | "hotspotY"> & {
	readonly url: string;
};
