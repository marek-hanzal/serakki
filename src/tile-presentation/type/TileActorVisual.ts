import type { ArtworkEffectSchema } from "~/item-definition/schema/ArtworkEffectSchema";

/** Immutable visual facts needed to retain one tile face across transitions. */
export interface TileActorVisual {
	readonly itemUid: string;
	readonly artworkScale: number;
	readonly sourceUrl: string;
	readonly compositeUrl?: string;
	readonly effect?: Omit<ArtworkEffectSchema.Type, "artworkUid"> & {
		readonly sourceUrl: string;
	};
}
