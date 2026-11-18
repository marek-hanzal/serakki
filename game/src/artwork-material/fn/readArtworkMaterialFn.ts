import type { MaterialSchema } from "~/artwork-material/schema/MaterialSchema";
import type { IdSchema } from "~/game-value/schema/IdSchema";

/** Resolves exact material identity; an absent definition never becomes an Artwork reference. */
export const readArtworkMaterialFn = ({
	materials,
	uid,
}: {
	readonly materials: readonly MaterialSchema.Type[];
	readonly uid: IdSchema.Type;
}): MaterialSchema.Type | undefined => materials.find((material) => material.uid === uid);
