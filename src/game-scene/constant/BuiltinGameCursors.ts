import defaultUrl from "~/game-scene/asset/default-cursor.png?url";
import grabUrl from "~/game-scene/asset/grab-cursor.png?url";
import actionUrl from "~/game-scene/asset/action-cursor.png?url";
import queueUrl from "~/game-scene/asset/queue-cursor.png?url";
import backUrl from "~/game-scene/asset/back-cursor.png?url";
import waitUrl from "~/game-scene/asset/wait-cursor.png?url";
import panUrl from "~/game-scene/asset/pan-cursor.png?url";
import dragUrl from "~/game-scene/asset/drag-cursor.png?url";
import interactionUrl from "~/game-scene/asset/apply-receive-cursor.png?url";
import swapUrl from "~/game-scene/asset/swap-cursor.png?url";
import blockedUrl from "~/game-scene/asset/blocked-cursor.png?url";
import leftUrl from "~/game-scene/asset/edge-left-cursor.png?url";
import rightUrl from "~/game-scene/asset/edge-right-cursor.png?url";
import upUrl from "~/game-scene/asset/edge-up-cursor.png?url";
import downUrl from "~/game-scene/asset/edge-down-cursor.png?url";
import type { CursorSchema } from "~/game-config/schema/CursorSchema";
import type { CursorSlotEnumSchema } from "~/game-config/schema/CursorSlotEnumSchema";

/** Application-owned artworks and click points shared by playback and Studio previews. */
export const BuiltinGameCursors = {
	default: {
		url: defaultUrl,
		hotspotX: 8,
		hotspotY: 4,
	},
	grab: {
		url: grabUrl,
		hotspotX: 50,
		hotspotY: 56,
	},
	action: {
		url: actionUrl,
		hotspotX: 44.5,
		hotspotY: 5,
	},
	queue: {
		url: queueUrl,
		hotspotX: 50,
		hotspotY: 50,
	},
	back: {
		url: backUrl,
		hotspotX: 2,
		hotspotY: 36,
	},
	wait: {
		url: waitUrl,
		hotspotX: 50,
		hotspotY: 50,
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
	"drag-apply-receive": {
		url: interactionUrl,
		hotspotX: 50,
		hotspotY: 50,
	},
	"drag-swap": {
		url: swapUrl,
		hotspotX: 50,
		hotspotY: 50,
	},
	blocked: {
		url: blockedUrl,
		hotspotX: 50,
		hotspotY: 50,
	},
	"edge-left": {
		url: leftUrl,
		hotspotX: 50,
		hotspotY: 50,
	},
	"edge-right": {
		url: rightUrl,
		hotspotX: 50,
		hotspotY: 50,
	},
	"edge-up": {
		url: upUrl,
		hotspotX: 50,
		hotspotY: 50,
	},
	"edge-down": {
		url: downUrl,
		hotspotX: 50,
		hotspotY: 50,
	},
} as const satisfies Record<
	CursorSlotEnumSchema.Type,
	Pick<CursorSchema.Type, "hotspotX" | "hotspotY"> & {
		readonly url: string;
	}
>;
