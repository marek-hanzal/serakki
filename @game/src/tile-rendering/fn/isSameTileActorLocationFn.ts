import type { TileActorItem } from "~/tile-presentation/type/TileActorItem";

/** Compares the complete physical identity of two renderer-visible grid locations. */
export const isSameTileActorLocationFn = (
	left: TileActorItem["location"],
	right: TileActorItem["location"],
) =>
	left.space === right.space &&
	left.position.x === right.position.x &&
	left.position.y === right.position.y;
