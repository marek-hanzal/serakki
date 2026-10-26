import type { TileActorItem } from "~/tile-presentation/type/TileActorItem";

export namespace readActorCursorFn {
	export interface Props {
		readonly hasDropTarget?: boolean;
		readonly phase: "dragging" | "idle" | "pending";
		readonly item: Pick<TileActorItem, "ui" | "primaryAction" | "running">;
	}
}

/** Resolves native Pixi cursor feedback from gesture ownership and target presence. */
export const readActorCursorFn = ({ hasDropTarget, phase, item }: readActorCursorFn.Props) => {
	if (phase === "dragging") return hasDropTarget === false ? "not-allowed" : "grabbing";
	if (item.running) return "progress";
	return item.ui === "direct" &&
		item.primaryAction.kind === "enqueue-default-line" &&
		item.primaryAction.canEnqueue
		? "pointer"
		: "grab";
};
