import defaultUrl from "~/game-scene/asset/default-cursor.png?url";
import panUrl from "~/game-scene/asset/pan-cursor.png?url";
import dragUrl from "~/game-scene/asset/drag-cursor.png?url";
import type { CursorSchema } from "~/game-config/schema/CursorSchema";
import type { CursorSlotEnumSchema } from "~/game-config/schema/CursorSlotEnumSchema";

/** Application-owned artworks and click points shared by playback and Studio previews. */
export const BuiltinGameCursors = {
	default: {
		url: defaultUrl,
		hotspotX: 8,
		hotspotY: 4,
	},
	pan: {
		url: panUrl,
		hotspotX: 50,
		hotspotY: 50,
	},
	drag: {
		url: dragUrl,
		hotspotX: 33,
		hotspotY: 24,
	},
} as const satisfies Record<
	CursorSlotEnumSchema.Type,
	Pick<CursorSchema.Type, "hotspotX" | "hotspotY"> & {
		readonly url: string;
	}
>;
