import type { TileActorVisual } from "~/tile-presentation/type/TileActorVisual";
import { DefaultItemLighting } from "~/item-definition/constant/DefaultItemLighting";

/** Whether the complete retained artwork can stay in its current visual revision. */
export const isSameTileActorArtworkFn = (left: TileActorVisual, right: TileActorVisual) =>
	left.sourceUrl === right.sourceUrl &&
	(left.lighting?.shadow !== false) === (right.lighting?.shadow !== false) &&
	(left.lighting?.shadowOffset.x ?? 0) === (right.lighting?.shadowOffset.x ?? 0) &&
	(left.lighting?.shadowOffset.y ?? 0) === (right.lighting?.shadowOffset.y ?? 0) &&
	(left.lighting?.occlusionColor ?? DefaultItemLighting.occlusionColor) ===
		(right.lighting?.occlusionColor ?? DefaultItemLighting.occlusionColor) &&
	left.lighting?.source?.color === right.lighting?.source?.color &&
	left.lighting?.source?.intensity === right.lighting?.source?.intensity &&
	left.lighting?.source?.radius === right.lighting?.source?.radius &&
	left.compositeUrl === right.compositeUrl &&
	left.effect?.sourceUrl === right.effect?.sourceUrl &&
	left.effect?.color === right.effect?.color &&
	left.effect?.scale === right.effect?.scale &&
	left.effect?.offsetX === right.effect?.offsetX &&
	left.effect?.offsetY === right.effect?.offsetY &&
	left.effect?.intensity === right.effect?.intensity &&
	left.effect?.blend === right.effect?.blend;
