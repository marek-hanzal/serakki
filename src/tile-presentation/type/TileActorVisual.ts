import type { ItemLightingSchema } from "~/item-definition/schema/ItemLightingSchema";
import type { MediaUrl } from "~/resource-delivery/type/MediaUrl";
import type { ArtworkEffectSchema } from "~/item-definition/schema/ArtworkEffectSchema";
import type { ArtworkMaterial } from "~/artwork-material/type/ArtworkMaterial";

/** Immutable visual facts needed to retain one tile face across transitions. */
export interface TileActorVisual {
	readonly itemUid: string;
	readonly lighting?: ItemLightingSchema.Type;
	readonly artworkScale: number;
	readonly material: ArtworkMaterial;
	readonly compositeMaterial?: ArtworkMaterial;
	readonly effect?: Omit<ArtworkEffectSchema.Type, "artworkUid"> & {
		readonly sourceUrl: MediaUrl;
	};
}
