import defaultUrl from "~/game-scene/asset/default-cursor.png?url";
import grabUrl from "~/game-scene/asset/grab-cursor.png?url";
import actionUrl from "~/game-scene/asset/action-cursor.png?url";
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

/**
 * Application-owned artwork and click point of every Board cursor slot, in paint order.
 * The first entry is the fallback while a selected slot's image has not loaded.
 * Hotspots are percentages of the square image from its top-left corner, independent of resolution.
 */
export const BuiltinGameCursors = [
	{
		slot: "default",
		url: defaultUrl,
		hotspotX: 8,
		hotspotY: 4,
	},
	{
		slot: "grab",
		url: grabUrl,
		hotspotX: 50,
		hotspotY: 56,
	},
	{
		slot: "action",
		url: actionUrl,
		hotspotX: 44.5,
		hotspotY: 5,
	},
	{
		slot: "back",
		url: backUrl,
		hotspotX: 2,
		hotspotY: 36,
	},
	{
		slot: "wait",
		url: waitUrl,
		hotspotX: 50,
		hotspotY: 50,
	},
	{
		slot: "pan",
		url: panUrl,
		hotspotX: 50,
		hotspotY: 50,
	},
	{
		slot: "drag",
		url: dragUrl,
		hotspotX: 33,
		hotspotY: 24,
	},
	{
		slot: "drag-apply-receive",
		url: interactionUrl,
		hotspotX: 50,
		hotspotY: 50,
	},
	{
		slot: "drag-swap",
		url: swapUrl,
		hotspotX: 50,
		hotspotY: 50,
	},
	{
		slot: "blocked",
		url: blockedUrl,
		hotspotX: 50,
		hotspotY: 50,
	},
	{
		slot: "edge-left",
		url: leftUrl,
		hotspotX: 50,
		hotspotY: 50,
	},
	{
		slot: "edge-right",
		url: rightUrl,
		hotspotX: 50,
		hotspotY: 50,
	},
	{
		slot: "edge-up",
		url: upUrl,
		hotspotX: 50,
		hotspotY: 50,
	},
	{
		slot: "edge-down",
		url: downUrl,
		hotspotX: 50,
		hotspotY: 50,
	},
] as const satisfies ReadonlyArray<{
	readonly slot: string;
	readonly url: string;
	readonly hotspotX: number;
	readonly hotspotY: number;
}>;

export namespace BuiltinGameCursors {
	export type Slot = (typeof BuiltinGameCursors)[number]["slot"];
}
