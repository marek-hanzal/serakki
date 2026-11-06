import { Effect } from "effect";
import {
	EqualStencilFunc,
	Group,
	Mesh,
	MeshBasicMaterial,
	MeshBasicNodeMaterial,
	MultiplyBlending,
	PlaneGeometry,
} from "three/webgpu";
import { float, materialColor, materialOpacity, mix, texture, vec3 } from "three/tsl";
import { DefaultItemLighting } from "~/item-definition/constant/DefaultItemLighting";
import { boardStencil } from "~/tile-rendering/constant/boardStencil";
import type { TileActorItem } from "~/tile-presentation/type/TileActorItem";
import type { ActorVisual } from "~/tile-rendering/type/ActorVisual";
import type { ScenePalette } from "~/tile-rendering/type/ScenePalette";
import type { DemandFrameLoop } from "~/tile-rendering/service/DemandFrameLoop";
import type { TextureStore } from "~/tile-rendering/type/TextureStore";
import { createArtworkLightingFx } from "~/tile-rendering/fx/createArtworkLightingFx";
import { createArtworkGlowFx } from "~/tile-rendering/fx/createArtworkGlowFx";
import { destroyActorVisualFx } from "~/tile-rendering/fx/destroyActorVisualFx";
import { updateActorVisualFx } from "~/tile-rendering/fx/updateActorVisualFx";
import { runVisualReadinessFx } from "~/tile-rendering/fx/runVisualReadinessFx";
import { updateActorArtworkLayoutFx } from "~/tile-rendering/fx/updateActorArtworkLayoutFx";

export namespace createActorVisualFx {
	export interface Props {
		readonly frames: DemandFrameLoop;
		readonly item: TileActorItem;
		readonly palette: ScenePalette;
		readonly size: number;
		readonly textures: TextureStore;
	}
}

/** All maps settle before one face becomes visible; retiring a face invalidates late decode results. */
export const createActorVisualFx = Effect.fn("createActorVisualFx")(function* ({
	frames,
	item,
	palette,
	size,
	textures,
}: createActorVisualFx.Props) {
	const context = yield* Effect.context<never>();
	const runSyncFn = Effect.runSyncWith(context),
		runPromiseFn = Effect.runPromiseWith(context);
	const lease = textures.acquireMaterialFn(item.material, {
		shadow:
			item.lighting?.shadow !== false ||
			(item.lighting?.occlusionColor ?? DefaultItemLighting.occlusionColor).toUpperCase() !==
				"#FFFFFF",
	});
	let released = false;
	const releaseTexturesFn = () => {
		if (!released) {
			released = true;
			lease.releaseFn();
		}
	};
	const container = new Group();
	container.name = `TileFace:${item.id}:${item.itemUid}`;
	const primary = new Mesh(
		new PlaneGeometry(1, 1).translate(0, 0.5, 0),
		new MeshBasicNodeMaterial({
			transparent: true,
			alphaTest: 0.01,
			toneMapped: false,
		}),
	);
	const primaryOcclusion = new Mesh(
		new PlaneGeometry(1, 1).translate(0, 0.5, 0),
		new MeshBasicNodeMaterial({
			transparent: true,
			blending: MultiplyBlending,
			stencilWrite: true,
			stencilWriteMask: 0,
			stencilFuncMask: boardStencil.contactOcclusion,
			stencilRef: boardStencil.contactOcclusion,
			stencilFunc: EqualStencilFunc,
			premultipliedAlpha: true,
			depthTest: false,
			depthWrite: false,
			toneMapped: false,
		}),
	);
	primaryOcclusion.renderOrder = -1;
	primaryOcclusion.visible = false;

	const badge = new Mesh(
		new PlaneGeometry(1, 1),
		new MeshBasicMaterial({
			fog: false,
			transparent: true,
			depthWrite: false,
			depthTest: false,
			toneMapped: false,
		}),
	);
	badge.visible = false;
	badge.layers.set(1);
	badge.renderOrder = 10000;
	container.add(primaryOcclusion, primary, badge);
	const primaryLighting = yield* createArtworkLightingFx(primary);
	const primaryGlow =
		(item.material.definition.glow?.intensity ?? 0) > 0
			? yield* createArtworkGlowFx(primary)
			: undefined;
	const visual: ActorVisual = {
		container,
		primary,
		primaryLighting,
		primaryOcclusion,
		primaryGlow,
		badge,
		readyListeners: new Set(),
		releaseTexturesFn,
		reportCriticalFailureFn: frames.reportCriticalFailureFn,
		item,
		size,
		opacity: 1,
		closed: false,
		textureGeneration: 0,
		textureState: "loading",
	};
	// Acquisition owns this face until the actor adopts it.
	yield* updateActorVisualFx({
		item,
		palette,
		size,
		visual,
	}).pipe(Effect.onError(() => destroyActorVisualFx(visual)));
	const generation = yield* runVisualReadinessFx({
		kind: "begin",
		visual,
	});
	void runPromiseFn(
		Effect.all(
			{
				albedo: lease.textureFx,
				bounds: lease.alphaBoundsFx ?? Effect.succeed(undefined),
				normal: lease.normalTextureFx ?? Effect.succeed(undefined),
				surface: lease.surfaceTextureFx ?? Effect.succeed(undefined),
				emissive: lease.emissiveTextureFx ?? Effect.succeed(undefined),
				bloom: lease.bloomTextureFx ?? Effect.succeed(undefined),
				glow: lease.glowTextureFx ?? Effect.succeed(undefined),
				glowBloom: lease.glowBloomTextureFx ?? Effect.succeed(undefined),
				shadow: lease.shadowTextureFx,
				occlusion: lease.occlusionTextureFx,
			},
			{
				concurrency: "unbounded",
			},
		),
	).then(
		(loaded) => {
			if (visual.closed || visual.textureGeneration !== generation) return;
			primary.material.map = loaded.albedo;
			primary.material.needsUpdate = true;
			visual.alphaBounds = loaded.bounds;
			runSyncFn(updateActorArtworkLayoutFx(visual));
			visual.primaryNormal = loaded.normal;
			visual.primarySurface = loaded.surface;
			visual.primaryEmissive = loaded.emissive;
			visual.primaryBloom = loaded.bloom;
			visual.primaryGlowTexture = loaded.glow;
			visual.primaryGlowBloom = loaded.glowBloom;
			visual.shadowMask = loaded.shadow;
			visual.occlusionMask = loaded.occlusion;
			if (loaded.occlusion !== undefined) {
				const mask = texture(loaded.occlusion.texture);
				primaryOcclusion.material.map = loaded.occlusion.texture;
				// Preserve the former display-space multiply while Three blends linear light.
				primaryOcclusion.material.colorNode = mix(
					vec3(1),
					materialColor.rgb,
					mask.a.mul(materialOpacity),
				).pow(2.2);
				primaryOcclusion.material.opacityNode = float(1);
				primaryOcclusion.material.needsUpdate = true;
			}
			runSyncFn(
				runVisualReadinessFx({
					kind: "complete",
					generation,
					visual,
				}),
			);
			runSyncFn(frames.invalidateFx);
		},
		(cause) => {
			if (visual.closed || visual.textureGeneration !== generation) return;
			runSyncFn(
				runVisualReadinessFx({
					kind: "fail",
					generation,
					visual,
				}),
			);
			releaseTexturesFn();
			frames.reportCriticalFailureFn(cause);
		},
	);
	return visual;
});
