import { type Context, Effect } from "effect";
import {
	Container,
	Filter,
	Graphics,
	MeshPlane,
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
import { updateArtworkShadowFx } from "~/tile-rendering/fx/updateArtworkShadowFx";

import type { ArtworkShadowLighting } from "~/tile-rendering/type/ArtworkShadowLighting";

export namespace createActorVisualFx {
	export interface Props {
		readonly frames: DemandFrameLoop;
		readonly item: TileActorItem;
		readonly palette: PixiScenePalette;
		readonly lighting: ArtworkShadowLighting;
		readonly size: number;
		readonly textures: TextureStore;
		readonly effectLayers?: ArtworkEffectLayers;
		readonly shadowLayer?: RenderLayer;
		readonly foregroundLayer?: RenderLayer;
	}
}

interface LoadVisualTexturesProps {
	readonly compositeTextureFx: Effect.Effect<Texture, unknown, never>;
	readonly compositeShadowTextureFx: Effect.Effect<Texture, unknown, never>;
	readonly effectTextureFx: Effect.Effect<Texture, unknown, never>;
	readonly frames: DemandFrameLoop;
	readonly primaryTextureFx: Effect.Effect<Texture, unknown, never>;
	readonly primaryShadowTextureFx: Effect.Effect<Texture, unknown, never>;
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
		compositeTextureFx,
		compositeShadowTextureFx,
		effectTextureFx,
		frames,
		primaryTextureFx,
		primaryShadowTextureFx,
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
				])
					.then(([primary, composite, effect, primaryShadow, compositeShadow]) => {
						if (
							visual.textureState === "destroyed" ||
							visual.textureGeneration !== generation
						) {
							return;
						}
						visual.primary.texture = primary;
						visual.composite.texture = composite;
						visual.primaryShadow.texture = primaryShadow;
						visual.compositeShadow.texture = compositeShadow;
						visual.primaryNightShadow.texture = primaryShadow;
						visual.compositeNightShadow.texture = compositeShadow;
						runSyncFn(updateArtworkShadowFx(visual));
						if (visual.effectSprite !== undefined) visual.effectSprite.texture = effect;
						runSyncFn(
							runVisualReadinessFx({
								generation,
								kind: "complete",
								visual,
							}),
						);
						runSyncFn(frames.invalidateFx);
					})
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
	lighting,
	size,
	textures,
	effectLayers,
	shadowLayer,
	foregroundLayer,
}: createActorVisualFx.Props) {
	const primaryLease = textures.acquireFn(item.sourceUrl, {
		shadow: true,
	});
	const compositeLease =
		item.compositeUrl === undefined
			? undefined
			: textures.acquireFn(item.compositeUrl, {
					shadow: true,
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
	// Cached shadows share the artwork lease; these faces allocate no derived textures or filters.
	const shadowContainer = new Container({
		eventMode: "none",
	});
	const primaryShadow = new MeshPlane({
		texture: Texture.EMPTY,
		verticesX: 2,
		verticesY: 8,
	});
	const compositeShadow = new MeshPlane({
		texture: Texture.EMPTY,
		verticesX: 2,
		verticesY: 8,
	});
	const primaryNightShadow = new MeshPlane({
		texture: Texture.EMPTY,
		verticesX: 2,
		verticesY: 8,
	});
	const compositeNightShadow = new MeshPlane({
		texture: Texture.EMPTY,
		verticesX: 2,
		verticesY: 8,
	});
	compositeShadow.visible = compositeNightShadow.visible = item.compositeUrl !== undefined;
	for (const shadow of [
		primaryShadow,
		compositeShadow,
		primaryNightShadow,
		compositeNightShadow,
	]) {
		shadow.label = `TileActorShadow:${item.id}:${item.revision}`;
		shadow.eventMode = "none";
		shadow.alpha = 0;
		shadow.autoResize = false;
	}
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
	shadowContainer.addChild(
		primaryShadow,
		compositeShadow,
		primaryNightShadow,
		compositeNightShadow,
	);
	container.addChild(shadowContainer, artworkLayer, badgeBackground, badge);
	foregroundLayer?.attach(badgeBackground, badge);
	shadowLayer?.attach(primaryShadow, compositeShadow, primaryNightShadow, compositeNightShadow);
	if (effectSprite !== undefined && item.effect !== undefined) {
		container.addChild(effectSprite);
		effectLayers?.[item.effect.blend].attach(effectSprite);
	}
	const visual = {
		container,
		primary,
		composite,
		primaryShadow,
		compositeShadow,
		primaryNightShadow,
		compositeNightShadow,
		shadowContainer,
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
		shadowLift: 0,
		shadowLighting: lighting,
		textureState: "loading",
	} satisfies ActorVisual;
	yield* updateActorVisualFx({
		item,
		palette,
		size,
		visual,
	});
	yield* loadVisualTexturesFx({
		compositeTextureFx: compositeLease?.textureFx ?? Effect.succeed(Texture.EMPTY),
		compositeShadowTextureFx: compositeLease?.shadowTextureFx ?? Effect.succeed(Texture.EMPTY),
		effectTextureFx: effectLease?.textureFx ?? Effect.succeed(Texture.EMPTY),
		frames,
		primaryTextureFx: primaryLease.textureFx,
		primaryShadowTextureFx: primaryLease.shadowTextureFx,
		visual,
	});
	return visual;
});
