import { Effect } from "effect";
import { DefaultAtmosphereLighting } from "~/atmosphere/constant/DefaultAtmosphereLighting";
import type { AtmosphereLightingSchema } from "~/atmosphere/schema/AtmosphereLightingSchema";
import type { PointLight } from "~/lighting/type/PointLight";
import { createAtmospherePreviewFx } from "~/atmosphere-authoring/fx/createAtmospherePreviewFx";
import type { ArtworkMaterial } from "~/artwork-material/type/ArtworkMaterial";
import { ArtworkSchema } from "~/item-definition/schema/ArtworkSchema";
import { ItemLightingSchema } from "~/item-definition/schema/ItemLightingSchema";

export namespace createArtworkPreviewFx {
	export interface Artwork {
		readonly materials: readonly ArtworkMaterial[];
		readonly scale: number;
		readonly lighting?: ItemLightingSchema.Type;
		readonly atmosphere?: AtmosphereLightingSchema.Type;
		readonly lights?: readonly PointLight[];
	}
	export interface Runtime {
		readonly updateFx: (artwork: Artwork) => Effect.Effect<void, unknown>;
	}
}

/** The Item's composition uses the same static Board renderer as Atmosphere previews. */
export const createArtworkPreviewFx = Effect.fn("createArtworkPreviewFx")(function* ({
	host,
	reportFailureFn,
}: {
	readonly host: HTMLElement;
	readonly reportFailureFn: (cause: unknown) => void;
}) {
	const preview = yield* Effect.acquireRelease(
		createAtmospherePreviewFx({
			host,
			reportFailureFn,
			layout: "item",
		}),
		(owner) => owner.closeFx,
		{
			interruptible: true,
		},
	);
	return {
		updateFx: Effect.fn("ArtworkPreview.updateFx")(function* ({
			materials,
			scale,
			lighting,
			atmosphere,
			lights,
		}) {
			if (!ArtworkSchema.shape.scale.safeParse(scale).success)
				return yield* Effect.fail(new Error("Preview artwork scale is invalid."));
			if (lighting !== undefined && !ItemLightingSchema.safeParse(lighting).success)
				return yield* Effect.fail(new Error("Preview Item lighting is invalid."));
			const [material, compositeMaterial] = materials;
			yield* preview.updateFx({
				lighting: atmosphere ?? DefaultAtmosphereLighting,
				lights,
				time: 720,
				items:
					material === undefined
						? []
						: [
								{
									itemUid: "artwork-preview",
									artworkScale: scale,
									material,
									compositeMaterial,
									lighting,
								},
							],
			});
		}),
	} satisfies createArtworkPreviewFx.Runtime;
});
