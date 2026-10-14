import type { TileActorVisual } from "~/tile-presentation/type/TileActorVisual";

/** Whether the complete retained artwork can stay in its current visual revision. */
export const isSameTileActorArtworkFn = (left: TileActorVisual, right: TileActorVisual) =>
	left.sourceUrl === right.sourceUrl &&
	left.compositeUrl === right.compositeUrl &&
	left.effect?.sourceUrl === right.effect?.sourceUrl &&
	left.effect?.color === right.effect?.color &&
	left.effect?.scale === right.effect?.scale &&
	left.effect?.offsetX === right.effect?.offsetX &&
	left.effect?.offsetY === right.effect?.offsetY &&
	left.effect?.intensity === right.effect?.intensity &&
	left.effect?.blend === right.effect?.blend;
