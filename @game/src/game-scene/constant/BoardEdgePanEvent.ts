export const BoardEdgePanEvent = "serakki-board-edge-pan";

export namespace BoardEdgePanEvent {
	export type Direction = "left" | "right" | "up" | "down";
	export type Detail = Direction | null;
}
