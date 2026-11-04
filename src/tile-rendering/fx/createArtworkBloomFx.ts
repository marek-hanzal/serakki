import { Effect } from "effect";
import {
	CustomBlending,
	AddEquation,
	OneFactor,
	SrcAlphaFactor,
	ZeroFactor,
	Mesh,
	MeshBasicMaterial,
	PlaneGeometry,
	type MeshBasicNodeMaterial,
	type Texture,
} from "three/webgpu";
import type { MaterialSchema } from "~/artwork-material/schema/MaterialSchema";
import { readLightRadianceFn } from "~/lighting/fn/readLightRadianceFn";

export namespace createArtworkBloomFx {
	export interface Owner {
		readonly updateFx: (input: {
			readonly material?: MaterialSchema.Type;
			readonly texture?: Texture;
			readonly maxBrightness: number;
		}) => Effect.Effect<void>;
		readonly closeFx: Effect.Effect<void>;
	}
}

/** A shared linear convolution becomes one additive optical draw, outside the depth/AO pass. */
export const createArtworkBloomFx = Effect.fn("createArtworkBloomFx")(function* (
	primary: Mesh<PlaneGeometry, MeshBasicNodeMaterial>,
) {
	const halo = new Mesh(
		new PlaneGeometry(1, 1),
		new MeshBasicMaterial({
			fog: false,
			transparent: true,
			depthWrite: false,
			depthTest: false,
			blending: CustomBlending,
			blendEquation: AddEquation,
			blendSrc: SrcAlphaFactor,
			blendDst: OneFactor,
			blendSrcAlpha: ZeroFactor,
			blendDstAlpha: OneFactor,
			toneMapped: false,
		}),
	);
	halo.layers.set(1);
	halo.visible = false;
	primary.parent?.add(halo);
	return {
		updateFx: Effect.fnUntraced(function* (input) {
			const emission = input.material?.emissive;
			halo.visible =
				input.texture !== undefined &&
				emission !== undefined &&
				emission.bloom.intensity > 0 &&
				emission.intensity > 0;
			if (!halo.visible || emission === undefined || input.texture === undefined) return;
			if (halo.material.map !== input.texture) {
				halo.material.map = input.texture;
				halo.material.needsUpdate = true;
			}
			const energy = readLightRadianceFn({
				color: Number.parseInt(emission.color.slice(1), 16),
				intensity: emission.intensity * emission.bloom.intensity,
			});
			halo.material.color.setRGB(energy.red, energy.green, energy.blue);
			halo.renderOrder = primary.renderOrder + 1;
			halo.material.opacity = primary.material.opacity;
			const size = primary.scale.x * (1 + 2 * emission.bloom.radius);
			halo.scale.set(size, size, 1);
			halo.position.set(primary.position.x, primary.position.y + primary.scale.y / 2, 0);
		}),
		closeFx: Effect.sync(() => halo.removeFromParent()).pipe(
			Effect.ensuring(Effect.sync(() => halo.geometry.dispose())),
			Effect.ensuring(Effect.sync(() => halo.material.dispose())),
		),
	} satisfies createArtworkBloomFx.Owner;
});
