import { LightFalloffProfiles } from "~/lighting/constant/LightFalloffProfiles";
import { Effect } from "effect";
import { DataTexture, FloatType, NearestFilter, RGBAFormat, type Texture } from "three/webgpu";
import type { PointLight } from "~/lighting/type/PointLight";
import { readLightRadianceFn } from "~/lighting/fn/readLightRadianceFn";

export namespace createArtworkLightSourcesFx {
	export interface Owner {
		readonly updateFx: (sources: readonly PointLight[]) => Effect.Effect<Frame>;
		readonly closeFx: Effect.Effect<void>;
	}
	export interface Frame {
		readonly texture: Texture;
		readonly count: number;
		readonly owners: ReadonlyMap<string, number>;
	}
}

/** One shared table for all surface materials. Nearest float texels need no optional float32 filtering support. */
export const createArtworkLightSourcesFx = Effect.fn("createArtworkLightSourcesFx")(function* () {
	const texture = new DataTexture(new Float32Array(192 * 4), 192, 1, RGBAFormat, FloatType);
	texture.generateMipmaps = false;
	texture.minFilter = texture.magFilter = NearestFilter;
	texture.needsUpdate = true;
	let previous = new Float32Array(0);
	return {
		updateFx: Effect.fnUntraced(function* (
			sources: readonly PointLight[],
		): Effect.fn.Return<createArtworkLightSourcesFx.Frame> {
			const owners = new Map<string, number>();
			const height = Math.max(1, Math.ceil(sources.length / 64));
			const data = new Float32Array(192 * height * 4);
			for (const [index, light] of sources.entries()) {
				let owner = owners.get(light.ownerId);
				if (owner === undefined) {
					owner = owners.size;
					owners.set(light.ownerId, owner);
				}
				const physical = readLightRadianceFn(light);
				const artwork = readLightRadianceFn({
					color: light.itemTint?.color ?? 0,
					intensity: (light.itemTint?.intensity ?? 0) * light.intensity,
				});
				data.set(
					[
						light.x,
						light.y,
						light.radius,
						owner,
						physical.red,
						physical.green,
						physical.blue,
						light.saturation,
						artwork.red,
						artwork.green,
						artwork.blue,
						LightFalloffProfiles[light.falloff].index,
					],
					index * 12,
				);
			}
			if (
				data.length !== previous.length ||
				data.some((value, index) => value !== previous[index])
			) {
				previous = data;
				// Retire native storage before resizing; material nodes keep the shared Texture identity.
				if (texture.image.height !== height) texture.dispose();
				texture.image = {
					data,
					width: 192,
					height,
				};
				texture.needsUpdate = true;
			}
			return {
				texture,
				count: sources.length,
				owners,
			};
		}),
		closeFx: Effect.sync(() => texture.dispose()),
	} satisfies createArtworkLightSourcesFx.Owner;
});
