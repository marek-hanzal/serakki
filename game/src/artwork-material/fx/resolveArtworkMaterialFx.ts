import { readMaterialTextureChannelsFn } from "~/artwork-material/fn/readMaterialTextureChannelsFn";
import { Effect } from "effect";
import type { GameConfig } from "~/game-config/type/GameConfig";
import type { MediaUrl } from "~/resource-delivery/type/MediaUrl";
import type { ArtworkMaterial } from "~/artwork-material/type/ArtworkMaterial";
import { readArtworkMaterialFn } from "~/artwork-material/fn/readArtworkMaterialFn";
import { ArtworkMaterialNotFoundError } from "~/artwork-material/error/ArtworkMaterialNotFoundError";
import { readMaterialBakeResourceUidFn } from "~/artwork-material/fn/readMaterialBakeResourceUidFn";

/** Resolves the complete prepared Material through the exact session's resource capability. */
export const resolveArtworkMaterialFx = Effect.fnUntraced(function* ({
	materialUid,
	config,
	getResourceUrlFn,
}: {
	readonly materialUid: number;
	readonly config: Pick<GameConfig, "materials">;
	readonly getResourceUrlFn: (uid: number) => MediaUrl;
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
	const textures = Object.fromEntries(
		yield* Effect.forEach(
			definition.baked === undefined ? [] : readMaterialTextureChannelsFn(definition),
			(channel) =>
				Effect.try(() => {
					const uid = readMaterialBakeResourceUidFn(definition, channel);
					return uid === undefined ? undefined : getResourceUrlFn(uid);
				}).pipe(
					Effect.catch(() => Effect.succeed(undefined)),
					Effect.map((url) => [
						channel,
						url,
					]),
				),
		),
	);
	return {
		definition,
		...textures,
		albedo: getResourceUrlFn(definition.artworkUid),
		normal:
			definition.normal === undefined
				? undefined
				: getResourceUrlFn(definition.normal.artworkUid),
		emissive:
			definition.emissive?.artworkUid === undefined
				? undefined
				: getResourceUrlFn(definition.emissive.artworkUid),
		glow:
			definition.glow === undefined
				? undefined
				: getResourceUrlFn(definition.glow.artworkUid),
	};
});
