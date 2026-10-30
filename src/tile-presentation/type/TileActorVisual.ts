import type { ItemLightingSchema } from "~/item-definition/schema/ItemLightingSchema";
import type { ArtworkMaterial } from "~/artwork-material/type/ArtworkMaterial";

/** Immutable visual facts needed to retain one tile face across transitions. */
export interface TileActorVisual {
	readonly itemUid: string;
	readonly lighting?: ItemLightingSchema.Type;
	readonly artworkScale: number;
	readonly material: ArtworkMaterial;
	readonly compositeMaterial?: ArtworkMaterial;
}
