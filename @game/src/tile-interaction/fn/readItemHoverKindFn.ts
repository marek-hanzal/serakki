import type { TileActorItem } from "~/tile-presentation/type/TileActorItem";

export namespace readItemHoverKindFn {
	export type Result = "grab" | "action" | "wait";
}

/** A running Job waits before either idle cue; an available shortcut previews its action. */
export const readItemHoverKindFn = (
	item: Pick<TileActorItem, "shortcutAvailable" | "running">,
): readItemHoverKindFn.Result => {
	if (item.running) return "wait";
	return item.shortcutAvailable ? "action" : "grab";
};
