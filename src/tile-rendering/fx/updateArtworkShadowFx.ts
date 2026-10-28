import { Effect } from "effect";
import { PlaneGeometry, type MeshPlane } from "pixi.js";
import type { ActorVisual } from "~/tile-rendering/type/ActorVisual";
import type { ArtworkShadowLighting } from "~/tile-rendering/type/ArtworkShadowLighting";

const updateMeshFx = Effect.fn("updateShadowMeshFx")(
	({
		mesh,
		size,
		lift,
		light,
	}: {
		readonly mesh: MeshPlane;
		readonly size: number;
		readonly lift: number;
		readonly light: ArtworkShadowLighting.Light;
	}) =>
		Effect.sync(() => {
			mesh.alpha = light.alpha;
			mesh.tint = light.color;
			if (light.alpha === 0) return;
			const { geometry, texture } = mesh;
			if (!(geometry instanceof PlaneGeometry))
				throw new Error("Artwork shadow requires a plane geometry.");
			const positions = geometry.positions;
			for (let row = 0; row < geometry.verticesY; row += 1) {
				const y =
					((row / (geometry.verticesY - 1)) * texture.frame.height +
						(texture.trim?.y ?? 0)) /
					texture.orig.height;
				const rise = 1 - y;
				for (let column = 0; column < geometry.verticesX; column += 1) {
					const x =
						((column / (geometry.verticesX - 1)) * texture.frame.width +
							(texture.trim?.x ?? 0)) /
						texture.orig.width;
					const offset = (row * geometry.verticesX + column) * 2;
					// At the artwork foot rise is zero: width and anchor remain exactly 1:1 for both lights.
					positions[offset] =
						(0.5 +
							(x - 0.5) * (1 + rise * (0.22 + lift * 0.18)) +
							rise * light.offset) *
						size;
					positions[offset + 1] = (1 - rise * (light.length + lift * 0.08)) * size;
				}
			}
			geometry.getBuffer("aPosition").update();
		}),
);

/** Applies the current two-body lighting and lift to one current, retained or loading face. */
export const updateArtworkShadowFx = Effect.fn("updateArtworkShadowFx")(function* (
	visual: ActorVisual,
) {
	const { inset = 0, size = 1, secondaryInset = 0 } = visual.artworkLayout ?? {};
	const center = visual.size / 2;
	visual.shadowContainer.pivot.set(center, center);
	visual.shadowContainer.position.set(center, center - visual.size * 0.08 * visual.shadowLift);
	for (const [mesh, light, position] of [
		[
			visual.primaryShadow,
			visual.shadowLighting.day,
			inset,
		],
		[
			visual.compositeShadow,
			visual.shadowLighting.day,
			secondaryInset,
		],
		[
			visual.primaryNightShadow,
			visual.shadowLighting.night,
			inset,
		],
		[
			visual.compositeNightShadow,
			visual.shadowLighting.night,
			secondaryInset,
		],
	] as const) {
		mesh.position.set(position, position);
		yield* updateMeshFx({
			mesh,
			light,
			size,
			lift: visual.shadowLift,
		});
	}
});
