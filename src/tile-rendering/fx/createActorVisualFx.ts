import { createArtworkGlowFx } from "~/tile-rendering/fx/createArtworkGlowFx";
import { createArtworkLightingFx } from "~/tile-rendering/fx/createArtworkLightingFx";
import { type Context, Effect } from "effect";
import { Container, Graphics, Sprite, Text, Texture, type RenderLayer } from "pixi.js";

import type { TileActorItem } from "~/tile-presentation/type/TileActorItem";
import type { ActorVisual } from "~/tile-rendering/type/ActorVisual";
import { runVisualReadinessFx } from "~/tile-rendering/fx/runVisualReadinessFx";
import { updateActorVisualFx } from "~/tile-rendering/fx/updateActorVisualFx";
import type { PixiScenePalette } from "~/tile-rendering/type/PixiScenePalette";
import type { DemandFrameLoop } from "~/tile-rendering/service/DemandFrameLoop";
import type { TextureStore } from "~/tile-rendering/type/TextureStore";
import { DefaultItemLighting } from "~/item-definition/constant/DefaultItemLighting";

export namespace createActorVisualFx {
	export interface Props {
		readonly frames: DemandFrameLoop;
		readonly item: TileActorItem;
		readonly palette: PixiScenePalette;
		readonly size: number;
		readonly textures: TextureStore;
		readonly foregroundLayer?: RenderLayer;
		readonly occlusionLayer?: RenderLayer;
		readonly glowLayer?: RenderLayer;
	}
}

interface LoadVisualTexturesProps {
	readonly primarySurfaceTextureFx: Effect.Effect<Texture | undefined, unknown, never>;
	readonly compositeSurfaceTextureFx: Effect.Effect<Texture | undefined, unknown, never>;
	readonly primaryNormalTextureFx: Effect.Effect<Texture | undefined, unknown, never>;
	readonly compositeNormalTextureFx: Effect.Effect<Texture | undefined, unknown, never>;
	readonly compositeTextureFx: Effect.Effect<Texture, unknown, never>;
	readonly compositeShadowTextureFx: Effect.Effect<Texture, unknown, never>;
	readonly compositeOcclusionTextureFx: Effect.Effect<Texture, unknown, never>;
	readonly primaryBloomTextureFx: Effect.Effect<Texture | undefined, unknown, never>;
	readonly compositeBloomTextureFx: Effect.Effect<Texture | undefined, unknown, never>;
	readonly primaryGlowTextureFx: Effect.Effect<Texture | undefined, unknown, never>;
	readonly compositeGlowTextureFx: Effect.Effect<Texture | undefined, unknown, never>;
	readonly primaryGlowBloomTextureFx: Effect.Effect<Texture | undefined, unknown, never>;
	readonly compositeGlowBloomTextureFx: Effect.Effect<Texture | undefined, unknown, never>;
	readonly primaryEmissiveTextureFx: Effect.Effect<Texture | undefined, unknown, never>;
	readonly compositeEmissiveTextureFx: Effect.Effect<Texture | undefined, unknown, never>;
	readonly frames: DemandFrameLoop;
	readonly primaryTextureFx: Effect.Effect<Texture, unknown, never>;
	readonly primaryShadowTextureFx: Effect.Effect<Texture, unknown, never>;
	readonly primaryOcclusionTextureFx: Effect.Effect<Texture, unknown, never>;
	readonly visual: ActorVisual;
}

/** Loads one complete visual revision before publishing any texture slot. */
const loadVisualTexturesFx = Effect.fn("loadVisualTexturesFx")(
	({
		primaryNormalTextureFx,
		primarySurfaceTextureFx,
		compositeSurfaceTextureFx,
		compositeNormalTextureFx,
		compositeTextureFx,
		compositeShadowTextureFx,
		compositeOcclusionTextureFx,
		primaryBloomTextureFx,
		compositeBloomTextureFx,
		primaryGlowTextureFx,
		compositeGlowTextureFx,
		primaryGlowBloomTextureFx,
		compositeGlowBloomTextureFx,
		primaryEmissiveTextureFx,
		compositeEmissiveTextureFx,
		frames,
		primaryTextureFx,
		primaryShadowTextureFx,
		primaryOcclusionTextureFx,
		visual,
	}: LoadVisualTexturesProps) =>
		Effect.contextWith((context: Context.Context<never>) =>
			Effect.sync(() => {
				const runSyncFn = Effect.runSyncWith(context);
				const runPromiseFn = Effect.runPromiseWith(context);
				const generation = runSyncFn(
					runVisualReadinessFx({
						kind: "begin",
						visual,
					}),
				);
				void Promise.all([
					runPromiseFn(primaryTextureFx),
					runPromiseFn(compositeTextureFx),
					runPromiseFn(primaryBloomTextureFx),
					runPromiseFn(compositeBloomTextureFx),
					runPromiseFn(primaryGlowTextureFx),
					runPromiseFn(compositeGlowTextureFx),
					runPromiseFn(primaryGlowBloomTextureFx),
					runPromiseFn(compositeGlowBloomTextureFx),
					runPromiseFn(primaryEmissiveTextureFx),
					runPromiseFn(compositeEmissiveTextureFx),
					runPromiseFn(primaryShadowTextureFx),
					runPromiseFn(compositeShadowTextureFx),
					runPromiseFn(primaryOcclusionTextureFx),
					runPromiseFn(compositeOcclusionTextureFx),
					runPromiseFn(primaryNormalTextureFx),
					runPromiseFn(compositeNormalTextureFx),
					runPromiseFn(primarySurfaceTextureFx),
					runPromiseFn(compositeSurfaceTextureFx),
				])
					.then(
						([
							primary,
							composite,
							primaryBloom,
							compositeBloom,
							primaryGlowTexture,
							compositeGlowTexture,
							primaryGlowBloom,
							compositeGlowBloom,
							primaryEmissive,
							compositeEmissive,
							primaryShadow,
							compositeShadow,
							primaryOcclusion,
							compositeOcclusion,
							primaryNormal,
							compositeNormal,
							primarySurface,
							compositeSurface,
						]) => {
							if (
								visual.textureState === "destroyed" ||
								visual.textureGeneration !== generation
							) {
								return;
							}
							visual.primary.texture = primary;
							visual.composite.texture = composite;
							visual.primaryNormal = primaryNormal;
							visual.compositeNormal = compositeNormal;
							visual.primarySurface = primarySurface;
							visual.compositeSurface = compositeSurface;
							visual.primaryShadow.texture = primaryShadow;
							visual.compositeShadow.texture = compositeShadow;
							visual.primaryOcclusion.texture = primaryOcclusion;
							visual.compositeOcclusion.texture = compositeOcclusion;
							visual.primaryEmissive = primaryEmissive;
							visual.primaryBloom = primaryBloom;
							visual.compositeBloom = compositeBloom;
							visual.primaryGlowTexture = primaryGlowTexture;
							visual.compositeGlowTexture = compositeGlowTexture;
							visual.primaryGlowBloom = primaryGlowBloom;
							visual.compositeGlowBloom = compositeGlowBloom;
							visual.compositeEmissive = compositeEmissive;
							runSyncFn(
								runVisualReadinessFx({
									generation,
									kind: "complete",
									visual,
								}),
							);
							runSyncFn(frames.invalidateFx);
						},
					)
					.catch((cause) => {
						if (
							visual.textureState === "destroyed" ||
							visual.textureGeneration !== generation
						) {
							return;
						}
						runSyncFn(
							runVisualReadinessFx({
								generation,
								kind: "fail",
								visual,
							}),
						);
						visual.releaseTexturesFn();
						frames.reportCriticalFailureFn(cause);
					});
			}),
		),
);

/** Creates one independently loadable, atomically publishable tile face revision. */
export const createActorVisualFx = Effect.fn("createActorVisualFx")(function* ({
	frames,
	item,
	palette,
	size,
	textures,
	foregroundLayer,
	occlusionLayer,
	glowLayer,
}: createActorVisualFx.Props) {
	const lighting = item.lighting ?? DefaultItemLighting;
	const shadow = lighting.shadow || lighting.occlusionColor.toUpperCase() !== "#FFFFFF";
	const primaryLease = textures.acquireMaterialFn(item.material, {
		shadow,
	});
	const compositeLease =
		item.compositeMaterial === undefined
			? undefined
			: textures.acquireMaterialFn(item.compositeMaterial, {
					shadow,
				});
	let texturesReleased = false;
	const releaseTexturesFn = () => {
		if (texturesReleased) return;
		texturesReleased = true;
		primaryLease.releaseFn();
		compositeLease?.releaseFn();
	};
	const container = new Container({
		eventMode: "none",
		label: `TileActorVisual:${item.id}:${item.revision}`,
	});
	const primary = new Sprite(Texture.EMPTY);
	const composite = new Sprite(Texture.EMPTY);
	composite.visible = item.compositeMaterial !== undefined;
	// Masks are never attached to the display tree. Their leases settle with the artwork;
	// the scene light owner borrows the textures only while this physical face is alive.
	const primaryShadow = new Sprite(Texture.EMPTY);
	const compositeShadow = new Sprite(Texture.EMPTY);
	compositeShadow.visible = item.compositeMaterial !== undefined;
	const primaryOcclusion = new Sprite({
		texture: Texture.EMPTY,
		blendMode: "multiply",
		alpha: 0.8,
	});
	const compositeOcclusion = new Sprite({
		texture: Texture.EMPTY,
		blendMode: "multiply",
		alpha: 0.8,
	});
	compositeOcclusion.visible = item.compositeMaterial !== undefined;
	const badgeBackground = new Graphics();
	const badge = new Text({
		style: {
			fill: palette.overlayForeground,
			fontFamily: "Inter, ui-sans-serif, system-ui, sans-serif",
			fontSize: 14,
			fontWeight: "700",
		},
		text: "",
	});
	container.addChild(
		primaryOcclusion,
		compositeOcclusion,
		primary,
		composite,
		badgeBackground,
		badge,
	);
	const primaryLighting = yield* createArtworkLightingFx(primary);
	const compositeLighting = yield* createArtworkLightingFx(composite);
	const primaryGlow =
		item.material.definition.glow !== undefined && item.material.definition.glow.intensity > 0
			? yield* createArtworkGlowFx(primary, glowLayer)
			: undefined;
	const compositeGlow =
		item.compositeMaterial?.definition.glow !== undefined &&
		item.compositeMaterial.definition.glow.intensity > 0
			? yield* createArtworkGlowFx(composite, glowLayer)
			: undefined;
	occlusionLayer?.attach(primaryOcclusion, compositeOcclusion);
	foregroundLayer?.attach(badgeBackground, badge);
	const visual = {
		container,
		primary,
		composite,
		primaryLighting,
		compositeLighting,
		primaryGlow,
		compositeGlow,
		primaryShadow,
		compositeShadow,
		primaryOcclusion,
		compositeOcclusion,
		badge,
		badgeBackground,
		readyListeners: new Set(),
		releaseTexturesFn,
		reportCriticalFailureFn: frames.reportCriticalFailureFn,
		item,
		size,
		textureGeneration: 0,
		textureState: "loading",
	} satisfies ActorVisual;
	yield* updateActorVisualFx({
		item,
		palette,
		size,
		visual,
	});
	yield* loadVisualTexturesFx({
		primarySurfaceTextureFx: primaryLease.surfaceTextureFx ?? Effect.succeed(undefined),
		compositeSurfaceTextureFx: compositeLease?.surfaceTextureFx ?? Effect.succeed(undefined),
		primaryNormalTextureFx: primaryLease.normalTextureFx ?? Effect.succeed(undefined),
		compositeNormalTextureFx: compositeLease?.normalTextureFx ?? Effect.succeed(undefined),
		compositeTextureFx: compositeLease?.textureFx ?? Effect.succeed(Texture.EMPTY),
		compositeShadowTextureFx: compositeLease?.shadowTextureFx ?? Effect.succeed(Texture.EMPTY),
		compositeOcclusionTextureFx:
			compositeLease?.occlusionTextureFx ?? Effect.succeed(Texture.EMPTY),
		primaryBloomTextureFx: primaryLease.bloomTextureFx ?? Effect.succeed(undefined),
		compositeBloomTextureFx: compositeLease?.bloomTextureFx ?? Effect.succeed(undefined),
		primaryGlowTextureFx: primaryLease.glowTextureFx ?? Effect.succeed(undefined),
		compositeGlowTextureFx: compositeLease?.glowTextureFx ?? Effect.succeed(undefined),
		primaryGlowBloomTextureFx: primaryLease.glowBloomTextureFx ?? Effect.succeed(undefined),
		compositeGlowBloomTextureFx:
			compositeLease?.glowBloomTextureFx ?? Effect.succeed(undefined),
		primaryEmissiveTextureFx: primaryLease.emissiveTextureFx ?? Effect.succeed(undefined),
		compositeEmissiveTextureFx: compositeLease?.emissiveTextureFx ?? Effect.succeed(undefined),
		frames,
		primaryTextureFx: primaryLease.textureFx,
		primaryShadowTextureFx: primaryLease.shadowTextureFx,
		primaryOcclusionTextureFx: primaryLease.occlusionTextureFx,
		visual,
	});
	return visual;
});
