import type { TileActorItem } from "~/tile-presentation/type/TileActorItem";

export namespace readItemHoverKindFn {
	export type Result = "grab" | "action" | "wait";
}

/** Running work owns the hover cue without changing click or drag admission. */
export const readItemHoverKindFn = (
	item: Pick<TileActorItem, "ui" | "primaryAction" | "running">,
): readItemHoverKindFn.Result => {
	if (item.running) return "wait";
	return item.ui === "direct" &&
		item.primaryAction.kind === "enqueue-default-line" &&
		item.primaryAction.canEnqueue
		? "action"
		: "grab";
};
