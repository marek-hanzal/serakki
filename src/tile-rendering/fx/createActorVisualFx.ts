import { createArtworkLightingFx } from "~/tile-rendering/fx/createArtworkLightingFx";
import { type Context, Effect } from "effect";
import {
	Container,
	Filter,
	Graphics,
	Sprite,
	Text,
	Texture,
	UniformGroup,
	type RenderLayer,
} from "pixi.js";

import type { TileActorItem } from "~/tile-presentation/type/TileActorItem";
import type { ActorVisual } from "~/tile-rendering/type/ActorVisual";
import { runVisualReadinessFx } from "~/tile-rendering/fx/runVisualReadinessFx";
import { updateActorVisualFx } from "~/tile-rendering/fx/updateActorVisualFx";
import type { PixiScenePalette } from "~/tile-rendering/type/PixiScenePalette";
import type { DemandFrameLoop } from "~/tile-rendering/service/DemandFrameLoop";
import type { TextureStore } from "~/tile-rendering/type/TextureStore";
import type { ArtworkEffectLayers } from "~/tile-rendering/type/ArtworkEffectLayers";
import { DefaultItemLighting } from "~/item-definition/constant/DefaultItemLighting";

export namespace createActorVisualFx {
	export interface Props {
		readonly frames: DemandFrameLoop;
		readonly item: TileActorItem;
		readonly palette: PixiScenePalette;
		readonly size: number;
		readonly textures: TextureStore;
		readonly effectLayers?: ArtworkEffectLayers;
		readonly foregroundLayer?: RenderLayer;
		readonly occlusionLayer?: RenderLayer;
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
	readonly effectTextureFx: Effect.Effect<Texture, unknown, never>;
	readonly frames: DemandFrameLoop;
	readonly primaryTextureFx: Effect.Effect<Texture, unknown, never>;
	readonly primaryShadowTextureFx: Effect.Effect<Texture, unknown, never>;
	readonly primaryOcclusionTextureFx: Effect.Effect<Texture, unknown, never>;
	readonly visual: ActorVisual;
}

const unitsFadeVertex = `
in vec2 aPosition;
out vec2 vTextureCoord;
out vec2 vFaceCoord;
uniform vec4 uInputSize;
uniform vec4 uOutputFrame;
uniform vec4 uOutputTexture;

void main() {
  vec2 position = aPosition * uOutputFrame.zw + uOutputFrame.xy;
  position.x = position.x * (2.0 / uOutputTexture.x) - 1.0;
  position.y = position.y * (2.0 * uOutputTexture.z / uOutputTexture.y) - uOutputTexture.z;
  gl_Position = vec4(position, 0.0, 1.0);
  vTextureCoord = aPosition * (uOutputFrame.zw * uInputSize.zw);
  vFaceCoord = aPosition;
}
`;

const unitsFadeFragment = `
in vec2 vTextureCoord;
in vec2 vFaceCoord;
out vec4 finalColor;
uniform sampler2D uTexture;
uniform float uColorFraction;

void main() {
  vec4 color = texture(uTexture, vTextureCoord);
  float depleted = 1.0 - clamp(uColorFraction, 0.0, 1.0);
  float boundary = depleted <= 0.0 ? -0.08 : depleted >= 1.0 ? 1.08 : depleted;
  float grayAmount = 1.0 - smoothstep(boundary - 0.08, boundary + 0.08, vFaceCoord.y);
  float gray = dot(color.rgb, vec3(0.2126, 0.7152, 0.0722));
  finalColor = vec4(mix(color.rgb, vec3(gray), grayAmount), color.a);
}
`;

const unitsFadeWgsl = `
struct GlobalFilterUniforms {
  uInputSize: vec4<f32>,
  uInputPixel: vec4<f32>,
  uInputClamp: vec4<f32>,
  uOutputFrame: vec4<f32>,
  uGlobalFrame: vec4<f32>,
  uOutputTexture: vec4<f32>,
};

struct UnitsFadeUniforms {
  uColorFraction: f32,
};

@group(0) @binding(0) var<uniform> gfu: GlobalFilterUniforms;
@group(0) @binding(1) var uTexture: texture_2d<f32>;
@group(0) @binding(2) var uSampler: sampler;
@group(1) @binding(0) var<uniform> unitsFadeUniforms: UnitsFadeUniforms;

struct VSOutput {
  @builtin(position) position: vec4<f32>,
  @location(0) uv: vec2<f32>,
  @location(1) faceUv: vec2<f32>,
};

@vertex
fn mainVertex(@location(0) aPosition: vec2<f32>) -> VSOutput {
  var position = aPosition * gfu.uOutputFrame.zw + gfu.uOutputFrame.xy;
  position.x = position.x * (2.0 / gfu.uOutputTexture.x) - 1.0;
  position.y = position.y * (2.0 * gfu.uOutputTexture.z / gfu.uOutputTexture.y) - gfu.uOutputTexture.z;
  return VSOutput(
    vec4<f32>(position, 0.0, 1.0),
    aPosition * (gfu.uOutputFrame.zw * gfu.uInputSize.zw),
    aPosition,
  );
}

@fragment
fn mainFragment(@location(0) uv: vec2<f32>, @location(1) faceUv: vec2<f32>) -> @location(0) vec4<f32> {
  let color = textureSample(uTexture, uSampler, uv);
  let depleted = 1.0 - clamp(unitsFadeUniforms.uColorFraction, 0.0, 1.0);
  var boundary = depleted;
  if (depleted <= 0.0) {
    boundary = -0.08;
  } else if (depleted >= 1.0) {
    boundary = 1.08;
  }
  let grayAmount = 1.0 - smoothstep(boundary - 0.08, boundary + 0.08, faceUv.y);
  let gray = dot(color.rgb, vec3<f32>(0.2126, 0.7152, 0.0722));
  return vec4<f32>(mix(color.rgb, vec3<f32>(gray), grayAmount), color.a);
}
`;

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
		effectTextureFx,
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
					runPromiseFn(effectTextureFx),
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
							effect,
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
							if (visual.effectSprite !== undefined)
								visual.effectSprite.texture = effect;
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
	effectLayers,
	foregroundLayer,
	occlusionLayer,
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
	const effectLease =
		item.effect === undefined ? undefined : textures.acquireFn(item.effect.sourceUrl);
	let texturesReleased = false;
	const releaseTexturesFn = () => {
		if (texturesReleased) return;
		texturesReleased = true;
		primaryLease.releaseFn();
		compositeLease?.releaseFn();
		effectLease?.releaseFn();
	};
	const container = new Container({
		eventMode: "none",
		label: `TileActorVisual:${item.id}:${item.revision}`,
	});
	const artworkLayer = new Container({
		eventMode: "none",
		label: `TileActorArtwork:${item.id}:${item.revision}`,
	});

	const primary = new Sprite(Texture.EMPTY);
	const composite = new Sprite(Texture.EMPTY);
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
	const effectSprite = item.effect === undefined ? undefined : new Sprite(Texture.EMPTY);
	const unitsFadeUniforms = new UniformGroup({
		uColorFraction: {
			value: item.colorFraction ?? 1,
			type: "f32",
		},
	});
	const unitsFadeFilter = Filter.from({
		gpu: {
			vertex: {
				entryPoint: "mainVertex",
				source: unitsFadeWgsl,
			},
			fragment: {
				entryPoint: "mainFragment",
				source: unitsFadeWgsl,
			},
		},
		gl: {
			vertex: unitsFadeVertex,
			fragment: unitsFadeFragment,
		},
		resources: {
			unitsFadeUniforms,
		},
		resolution: "inherit",
	});
	unitsFadeFilter.enabled = item.colorFraction !== undefined && item.colorFraction < 1;
	artworkLayer.filters = [
		unitsFadeFilter,
	];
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
	artworkLayer.addChild(primary, composite);
	const primaryLighting = yield* createArtworkLightingFx(primary);
	const compositeLighting = yield* createArtworkLightingFx(composite);
	container.addChild(primaryOcclusion, compositeOcclusion, artworkLayer, badgeBackground, badge);
	occlusionLayer?.attach(primaryOcclusion, compositeOcclusion);
	foregroundLayer?.attach(badgeBackground, badge);
	if (effectSprite !== undefined && item.effect !== undefined) {
		container.addChild(effectSprite);
		effectLayers?.[item.effect.blend].attach(effectSprite);
	}
	const visual = {
		container,
		primary,
		composite,
		primaryLighting,
		compositeLighting,
		primaryShadow,
		compositeShadow,
		primaryOcclusion,
		compositeOcclusion,
		effectSprite,
		unitsFadeFilter,
		unitsFadeUniforms,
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
		effectTextureFx: effectLease?.textureFx ?? Effect.succeed(Texture.EMPTY),
		frames,
		primaryTextureFx: primaryLease.textureFx,
		primaryShadowTextureFx: primaryLease.shadowTextureFx,
		primaryOcclusionTextureFx: primaryLease.occlusionTextureFx,
		visual,
	});
	return visual;
});
