import type { ItemLightingSchema } from "~/item-definition/schema/ItemLightingSchema";
import type { MediaUrl } from "~/resource-delivery/type/MediaUrl";
import type { ArtworkEffectSchema } from "~/item-definition/schema/ArtworkEffectSchema";

/** Immutable visual facts needed to retain one tile face across transitions. */
export interface TileActorVisual {
	readonly itemUid: string;
	readonly lighting?: ItemLightingSchema.Type;
	readonly artworkScale: number;
	readonly sourceUrl: MediaUrl;
	readonly compositeUrl?: MediaUrl;
	readonly effect?: Omit<ArtworkEffectSchema.Type, "artworkUid"> & {
		readonly sourceUrl: MediaUrl;
	};
}
