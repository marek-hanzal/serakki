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
	readonly primaryNormalTextureFx: Effect.Effect<Texture | undefined, unknown, never>;
	readonly primaryBloomTextureFx: Effect.Effect<Texture | undefined, unknown, never>;
	readonly primaryGlowTextureFx: Effect.Effect<Texture | undefined, unknown, never>;
	readonly primaryGlowBloomTextureFx: Effect.Effect<Texture | undefined, unknown, never>;
	readonly primaryEmissiveTextureFx: Effect.Effect<Texture | undefined, unknown, never>;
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
		primaryBloomTextureFx,
		primaryGlowTextureFx,
		primaryGlowBloomTextureFx,
		primaryEmissiveTextureFx,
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
					runPromiseFn(primaryBloomTextureFx),
					runPromiseFn(primaryGlowTextureFx),
					runPromiseFn(primaryGlowBloomTextureFx),
					runPromiseFn(primaryEmissiveTextureFx),
					runPromiseFn(primaryShadowTextureFx),
					runPromiseFn(primaryOcclusionTextureFx),
					runPromiseFn(primaryNormalTextureFx),
					runPromiseFn(primarySurfaceTextureFx),
				])
					.then(
						([
							primary,
							primaryBloom,
							primaryGlowTexture,
							primaryGlowBloom,
							primaryEmissive,
							primaryShadow,
							primaryOcclusion,
							primaryNormal,
							primarySurface,
						]) => {
							if (
								visual.textureState === "destroyed" ||
								visual.textureGeneration !== generation
							) {
								return;
							}
							visual.primary.texture = primary;
							visual.primaryNormal = primaryNormal;
							visual.primarySurface = primarySurface;
							visual.primaryShadow.texture = primaryShadow;
							visual.primaryOcclusion.texture = primaryOcclusion;
							visual.primaryEmissive = primaryEmissive;
							visual.primaryBloom = primaryBloom;
							visual.primaryGlowTexture = primaryGlowTexture;
							visual.primaryGlowBloom = primaryGlowBloom;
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
	let texturesReleased = false;
	const releaseTexturesFn = () => {
		if (texturesReleased) return;
		texturesReleased = true;
		primaryLease.releaseFn();
	};
	const container = new Container({
		eventMode: "none",
		label: `TileActorVisual:${item.id}:${item.revision}`,
	});
	const primary = new Sprite(Texture.EMPTY);
	// Masks are never attached to the display tree. Their leases settle with the artwork;
	// the scene light owner borrows the textures only while this physical face is alive.
	const primaryShadow = new Sprite(Texture.EMPTY);
	const primaryOcclusion = new Sprite({
		texture: Texture.EMPTY,
		blendMode: "multiply",
		alpha: 0.8,
	});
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
	container.addChild(primaryOcclusion, primary, badgeBackground, badge);
	const primaryLighting = yield* createArtworkLightingFx(primary);
	const primaryGlow =
		item.material.definition.glow !== undefined && item.material.definition.glow.intensity > 0
			? yield* createArtworkGlowFx(primary, glowLayer)
			: undefined;
	occlusionLayer?.attach(primaryOcclusion);
	foregroundLayer?.attach(badgeBackground, badge);
	const visual = {
		container,
		primary,
		primaryLighting,
		primaryGlow,
		primaryShadow,
		primaryOcclusion,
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
		primaryNormalTextureFx: primaryLease.normalTextureFx ?? Effect.succeed(undefined),
		primaryBloomTextureFx: primaryLease.bloomTextureFx ?? Effect.succeed(undefined),
		primaryGlowTextureFx: primaryLease.glowTextureFx ?? Effect.succeed(undefined),
		primaryGlowBloomTextureFx: primaryLease.glowBloomTextureFx ?? Effect.succeed(undefined),
		primaryEmissiveTextureFx: primaryLease.emissiveTextureFx ?? Effect.succeed(undefined),
		frames,
		primaryTextureFx: primaryLease.textureFx,
		primaryShadowTextureFx: primaryLease.shadowTextureFx,
		primaryOcclusionTextureFx: primaryLease.occlusionTextureFx,
		visual,
	});
	return visual;
});
