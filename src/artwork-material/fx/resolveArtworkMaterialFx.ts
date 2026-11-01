import { Effect } from "effect";
import type { GameConfig } from "~/game-config/type/GameConfig";
import type { MediaUrl } from "~/resource-delivery/type/MediaUrl";
import type { ArtworkMaterial } from "~/artwork-material/type/ArtworkMaterial";
import { readArtworkMaterialFn } from "~/artwork-material/fn/readArtworkMaterialFn";
import { ArtworkMaterialNotFoundError } from "~/artwork-material/error/ArtworkMaterialNotFoundError";

/** Resolves every authored map through the exact session's resource capability. */
export const resolveArtworkMaterialFx = Effect.fnUntraced(function* ({
	materialUid,
	config,
	getResourceUrlFn,
}: {
	readonly materialUid: string;
	readonly config: Pick<GameConfig, "materials">;
	readonly getResourceUrlFn: (uid: string) => MediaUrl;
}): Effect.fn.Return<ArtworkMaterial, ArtworkMaterialNotFoundError> {
	const definition = readArtworkMaterialFn({
		materials: config.materials,
		uid: materialUid,
	});
	if (definition === undefined)
		return yield* Effect.fail(
			new ArtworkMaterialNotFoundError({
				materialUid,
			}),
		);
	const sourceFn = (uid: string | undefined) =>
		uid === undefined ? undefined : getResourceUrlFn(uid);
	return {
		definition,
		albedo: getResourceUrlFn(definition.artworkUid),
		normal: sourceFn(definition.normal?.artworkUid),
		roughness: sourceFn(definition.roughness?.artworkUid),
		metallic: sourceFn(definition.metallic?.artworkUid),
		specular: sourceFn(definition.specular?.artworkUid),
		emissive: sourceFn(definition.emissive?.artworkUid),
		glow: sourceFn(definition.glow?.artworkUid),
	};
});
