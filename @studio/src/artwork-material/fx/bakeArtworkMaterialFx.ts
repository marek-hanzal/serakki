import { Effect } from "effect";
import { MaterialBakeSchema } from "~/artwork-material/schema/MaterialBakeSchema";
import type { MaterialSchema } from "~/artwork-material/schema/MaterialSchema";
import type { MaterialBake } from "~/artwork-material/type/MaterialBake";
import { ImageProcessing } from "~studio/image-processing/service/ImageProcessing";
import { readMaterialBakeRecipeFn } from "~studio/artwork-material/fn/readMaterialBakeRecipeFn";

/** Save and draft preview use the same worker preparation. Files remain ordinary AVIF/f16 bodies. */
export const bakeArtworkMaterialFx = Effect.fn("bakeArtworkMaterialFx")(function* ({
	material,
	readSourceFx,
}: {
	readonly material: MaterialSchema.Type;
	readonly readSourceFx: (uid: number) => Effect.Effect<Uint8Array, unknown>;
}): Effect.fn.Return<MaterialBake, unknown, ImageProcessing> {
	const recipe = readMaterialBakeRecipeFn(material);
	const inputs = yield* Effect.forEach(
		[
			"albedo",
			"roughness",
			"metallic",
			"specular",
			"transmissionNormal",
			"translucency",
			"thickness",
			"emissive",
			"glow",
		] as const,
		(channel) => {
			const uid = recipe.inputs[channel];
			if (uid === undefined) return Effect.succeed(undefined);
			return readSourceFx(uid).pipe(
				Effect.map((bytes) => ({
					channel,
					bytes,
				})),
			);
		},
	);
	const processing = yield* ImageProcessing;
	const result = yield* processing.bakeMaterialFx({
		inputs: inputs.filter((input) => input !== undefined),
		...(recipe.transmission === undefined
			? {}
			: {
					transmission: recipe.transmission,
				}),
		...(recipe.emissiveRadius === undefined
			? {}
			: {
					emissiveRadius: recipe.emissiveRadius,
				}),
		...(recipe.glowRadius === undefined
			? {}
			: {
					glowRadius: recipe.glowRadius,
				}),
	});
	return {
		data: MaterialBakeSchema.omit({
			resources: true,
		}).parse(result.data),
		textures: result.textures,
	};
});
