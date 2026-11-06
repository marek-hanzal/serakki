import { Effect, Option } from "effect";
import type { Mesh, MeshBasicNodeMaterial, PlaneGeometry, Texture } from "three/webgpu";
import type { MaterialSchema } from "~/artwork-material/schema/MaterialSchema";
import type { Light } from "~/lighting/type/Light";
import type { LightRadiance } from "~/lighting/type/LightRadiance";
import { readDisplayLightFn } from "~/lighting/fn/readDisplayLightFn";
import { createArtworkMaterialShaderFx } from "~/tile-rendering/fx/createArtworkMaterialShaderFx";
import { createArtworkBloomFx } from "~/tile-rendering/fx/createArtworkBloomFx";
import { ArtworkMaterialShader } from "~/tile-rendering/service/ArtworkMaterialShader";

export namespace createArtworkLightingFx {
	export interface Owner {
		readonly updateFx: (input: {
			readonly ambient: Light;
			readonly local: LightRadiance;
			readonly maxBrightness: number;
			readonly saturation: number;
			readonly material?: MaterialSchema.Type;
			readonly emissive?: Texture;
			readonly bloom?: Texture;
			readonly surface?: Omit<
				createArtworkMaterialShaderFx.Input,
				"texture" | "ambient" | "maxBrightness"
			>;
		}) => Effect.Effect<void>;
		readonly closeFx: Effect.Effect<void>;
	}
}

/** One native node material covers flat and mini-PBR response without an intermediate image. */
export const createArtworkLightingFx = Effect.fn("createArtworkLightingFx")(function* (
	mesh: Mesh<PlaneGeometry, MeshBasicNodeMaterial>,
) {
	const shared = Option.getOrUndefined(yield* Effect.serviceOption(ArtworkMaterialShader));
	const shader = shared ?? (yield* createArtworkMaterialShaderFx());
	const surface = yield* shader.createFaceFx;
	mesh.material.dispose();
	mesh.material = surface.material;
	let bloom: createArtworkBloomFx.Owner | undefined;
	let closed = false;
	return {
		updateFx: Effect.fnUntraced(function* (input) {
			if (closed || mesh.material.map === null) return;
			if (bloom === undefined && input.bloom !== undefined)
				bloom = yield* createArtworkBloomFx(mesh);
			yield* bloom?.updateFx({
				material: input.material,
				texture: input.bloom,
				maxBrightness: input.maxBrightness,
			}) ?? Effect.void;
			yield* surface.updateFx({
				texture: mesh.material.map,
				ambient: input.ambient,
				maxBrightness: input.maxBrightness,
				ambientSaturation: input.saturation,
				owner: -1,
				origin: [
					0,
					0,
				],
				axisX: [
					1,
					0,
				],
				axisY: [
					0,
					1,
				],
				material: input.material,
				emissive: input.emissive,
				flat: readDisplayLightFn({
					ambient: input.ambient,
					unshadowed: input.local,
					maxBrightness: input.maxBrightness,
				}),
				...input.surface,
			});
		}),
		closeFx: Effect.sync(() => {
			closed = true;
		}).pipe(
			Effect.ensuring(Effect.suspend(() => bloom?.closeFx ?? Effect.void)),
			Effect.ensuring(surface.closeFx),
			Effect.ensuring(shared === undefined ? shader.closeFx : Effect.void),
		),
	} satisfies createArtworkLightingFx.Owner;
});
