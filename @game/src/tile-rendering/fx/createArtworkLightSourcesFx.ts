import { LightFalloffProfiles } from "~/lighting/constant/LightFalloffProfiles";
import { Effect } from "effect";
import { DataTexture, FloatType, NearestFilter, RGBAFormat, type Texture } from "three/webgpu";
import type { LightRadiance } from "~/lighting/type/LightRadiance";
import type { PointLight } from "~/lighting/type/PointLight";
import { readLightRadianceFn } from "~/lighting/fn/readLightRadianceFn";

export namespace createArtworkLightSourcesFx {
	export interface Owner {
		/** Stable identity; the ground, fog and surface materials bind it once. */
		readonly texture: Texture;
		readonly updateFx: (sources: readonly PointLight[]) => Effect.Effect<Frame>;
		readonly closeFx: Effect.Effect<void>;
	}
	export interface SelfLight extends LightRadiance {
		readonly saturation: number;
	}

	export interface Frame {
		readonly texture: Texture;
		readonly count: number;
		readonly owners: ReadonlyMap<string, number>;
		readonly selfLights: ReadonlyMap<number, SelfLight>;
	}
}

/** The one light table for the ground, fog and surface materials. Nearest float texels need no optional float32 filtering support. */
export const createArtworkLightSourcesFx = Effect.fn("createArtworkLightSourcesFx")(function* () {
	const texture = new DataTexture(new Float32Array(256 * 4), 256, 1, RGBAFormat, FloatType);
	texture.generateMipmaps = false;
	texture.minFilter = texture.magFilter = NearestFilter;
	texture.needsUpdate = true;
	let previous = new Float32Array(0);
	return {
		texture,
		updateFx: Effect.fnUntraced(function* (
			sources: readonly PointLight[],
		): Effect.fn.Return<createArtworkLightSourcesFx.Frame> {
			const owners = new Map<string, number>();
			const selfLights = new Map<number, createArtworkLightSourcesFx.SelfLight>();
			const height = Math.max(1, Math.ceil(sources.length / 64));
			const data = new Float32Array(256 * height * 4);
			for (const [index, light] of sources.entries()) {
				let owner = owners.get(light.ownerId);
				if (owner === undefined) {
					owner = owners.size;
					owners.set(light.ownerId, owner);
				}
				const physical = readLightRadianceFn(light);
				const previousSelf = selfLights.get(owner);
				const red = (previousSelf?.red ?? 0) + physical.red;
				const green = (previousSelf?.green ?? 0) + physical.green;
				const blue = (previousSelf?.blue ?? 0) + physical.blue;
				const previousEnergy =
					previousSelf === undefined
						? 0
						: previousSelf.red * 0.2126 +
							previousSelf.green * 0.7152 +
							previousSelf.blue * 0.0722;
				const energy =
					physical.red * 0.2126 + physical.green * 0.7152 + physical.blue * 0.0722;
				selfLights.set(owner, {
					red,
					green,
					blue,
					saturation:
						previousEnergy + energy > 0
							? ((previousSelf?.saturation ?? 0) * previousEnergy +
									light.saturation * energy) /
								(previousEnergy + energy)
							: 1,
				});
				const artwork = readLightRadianceFn({
					color: light.itemTint?.color ?? 0,
					intensity: (light.itemTint?.intensity ?? 0) * light.intensity,
				});
				// Four RGBA texels: XY/radius/owner, radiance/saturation, tint/falloff, surface lift.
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
						light.surfaceLift ?? 0,
						0,
						0,
						0,
					],
					index * 16,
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
					width: 256,
					height,
				};
				texture.needsUpdate = true;
			}
			return {
				texture,
				count: sources.length,
				owners,
				selfLights,
			};
		}),
		closeFx: Effect.sync(() => texture.dispose()),
	} satisfies createArtworkLightSourcesFx.Owner;
});
