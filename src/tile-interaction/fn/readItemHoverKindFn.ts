import type { TileActorItem } from "~/tile-presentation/type/TileActorItem";

export namespace readItemHoverKindFn {
	export type Result = "grab" | "action";
}

/** Click readiness comes from the live primary-action projection, independently of running work. */
export const readItemHoverKindFn = (
	item: Pick<TileActorItem, "ui" | "primaryAction">,
): readItemHoverKindFn.Result =>
	item.ui === "direct" &&
	item.primaryAction.kind === "enqueue-default-line" &&
	item.primaryAction.canEnqueue
		? "action"
		: "grab";
