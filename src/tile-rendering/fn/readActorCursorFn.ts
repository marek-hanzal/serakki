import type { TileActorItem } from "~/tile-presentation/type/TileActorItem";
import { readItemHoverKindFn } from "~/tile-interaction/fn/readItemHoverKindFn";

export namespace readActorCursorFn {
	export interface Props {
		readonly hasDropTarget?: boolean;
		readonly phase: "dragging" | "idle" | "pending";
		readonly item: Pick<TileActorItem, "shortcutAvailable" | "running">;
	}
}

/** Resolves native Three.js cursor feedback from gesture ownership and target presence. */
export const readActorCursorFn = ({ hasDropTarget, phase, item }: readActorCursorFn.Props) => {
	if (phase === "dragging") return hasDropTarget === false ? "not-allowed" : "grabbing";
	if (item.running) return "progress";
	return readItemHoverKindFn(item) === "action" ? "pointer" : "grab";
};
