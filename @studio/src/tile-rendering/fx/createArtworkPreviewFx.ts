import { GameClock } from "~/game-time/constant/GameClock";
import { Effect } from "effect";
import { DefaultAtmosphereLighting } from "~studio/atmosphere-authoring/constant/DefaultAtmosphereLighting";
import type { AtmosphereLightingSchema } from "~/atmosphere/schema/AtmosphereLightingSchema";
import type { PointLight } from "~/lighting/type/PointLight";
import { createAtmospherePreviewFx } from "~studio/tile-rendering/fx/createAtmospherePreviewFx";
import type { ArtworkMaterial } from "~/artwork-material/type/ArtworkMaterial";
import { ArtworkSchema } from "~/item-definition/schema/ArtworkSchema";
import { ItemLightingSchema } from "~/item-definition/schema/ItemLightingSchema";

export namespace createArtworkPreviewFx {
	export interface Artwork {
		readonly material?: ArtworkMaterial;
		readonly scale: number;
		readonly lighting?: ItemLightingSchema.Type;
		readonly atmosphere?: AtmosphereLightingSchema.Type;
		readonly lights?: readonly PointLight[];
	}
	export interface Runtime {
		readonly updateFx: (artwork: Artwork) => Effect.Effect<void, unknown>;
	}
}

/** The Item uses the same static Board renderer as Atmosphere previews. */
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
			material,
			scale,
			lighting,
			atmosphere,
			lights,
		}) {
			if (!ArtworkSchema.shape.scale.safeParse(scale).success)
				return yield* Effect.fail(new Error("Preview artwork scale is invalid."));
			if (lighting !== undefined && !ItemLightingSchema.safeParse(lighting).success)
				return yield* Effect.fail(new Error("Preview Item lighting is invalid."));
			yield* preview.updateFx({
				lighting: atmosphere ?? DefaultAtmosphereLighting,
				lights,
				time: 12 * GameClock.HourMs,
				items:
					material === undefined
						? []
						: [
								{
									artworkScale: scale,
									material,
									lighting,
								},
							],
			});
		}),
	} satisfies createArtworkPreviewFx.Runtime;
});
