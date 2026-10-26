import type { TileActorItem } from "~/tile-presentation/type/TileActorItem";
import type { MainActivationIntent } from "~/tile-interaction/type/MainActivationIntent";

export namespace readItemHoverKindFn {
	export type Result = "grab" | "action" | "queue" | "wait";
}

/** Running work owns the hover cue without changing click or drag admission. */
export const readItemHoverKindFn = (
	item: Pick<TileActorItem, "ui" | "primaryAction" | "running">,
	intent: MainActivationIntent = "detail",
): readItemHoverKindFn.Result => {
	if (item.running) return "wait";
	if (item.primaryAction.kind !== "enqueue-default-line" || !item.primaryAction.canEnqueue)
		return "grab";
	if (intent === "fill-default-line-queue") return "queue";
	return intent === "primary" || item.ui === "direct" ? "action" : "grab";
};
