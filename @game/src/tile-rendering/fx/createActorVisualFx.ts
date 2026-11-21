// long-file: 279 lines; one actor face: its meshes, node materials, texture leases, glow, lighting and readiness share one face lifetime that late decode results must not outlive.
import { Effect } from "effect";
import {
	EqualStencilFunc,
	CustomBlending,
	AddEquation,
	ZeroFactor,
	OneMinusSrcAlphaFactor,
	MeshBasicMaterial,
	Group,
	Mesh,
	MeshBasicNodeMaterial,
	MultiplyBlending,
	PlaneGeometry,
} from "three/webgpu";
import { float, materialColor, materialOpacity, mix, texture, vec3 } from "three/tsl";
import { DefaultItemLighting } from "~/item-definition/constant/DefaultItemLighting";
import { boardStencil } from "~/tile-rendering/constant/boardStencil";
import type { TileActorItem } from "~/tile-presentation/type/TileActorItem";
import type { ActorVisual } from "~/tile-rendering/type/ActorVisual";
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
		readonly advancedMaterials?: boolean;
		readonly frames: DemandFrameLoop;
		readonly item: TileActorItem;
		readonly size: number;
		readonly textures: TextureStore.Materials;
	}
}

/** All maps settle before one face becomes visible; retiring a face invalidates late decode results. */
export const createActorVisualFx = Effect.fn("createActorVisualFx")(function* ({
	advancedMaterials = true,
	frames,
	item,
	size,
	textures,
}: createActorVisualFx.Props) {
	const context = yield* Effect.context<never>();
	const runSyncFn = Effect.runSyncWith(context),
		runPromiseFn = Effect.runPromiseWith(context);
	const lease = textures.acquireMaterialFn(item.material, {
		advancedMaterials: false,
		shadow:
			item.lighting?.shadow !== false ||
			(item.lighting?.occlusionColor ?? DefaultItemLighting.occlusionColor).toUpperCase() !==
				"#FFFFFF",
	});
	let released = false;
	let advancedLease: TextureStore.AdvancedLease | undefined;
	const releaseTexturesFn = () => {
		if (!released) {
			released = true;
			advancedLease?.releaseFn();
			advancedLease = undefined;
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
	// Erase earlier optical energy without painting over the atmosphere-lit face.
	const opticalOcclusion = new Mesh(
		primary.geometry,
		new MeshBasicMaterial({
			transparent: true,
			alphaTest: 0.01,
			depthTest: false,
			depthWrite: false,
			blending: CustomBlending,
			blendEquation: AddEquation,
			blendSrc: ZeroFactor,
			blendDst: OneMinusSrcAlphaFactor,
			blendSrcAlpha: ZeroFactor,
			blendDstAlpha: OneMinusSrcAlphaFactor,
			toneMapped: false,
		}),
	);
	opticalOcclusion.name = "MaterialOpticalOcclusion";
	opticalOcclusion.layers.set(1);
	opticalOcclusion.visible = false;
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

	container.add(primaryOcclusion, primary, opticalOcclusion);
	const primaryLighting = yield* createArtworkLightingFx(primary);
	const primaryGlow =
		(item.material.definition.glow?.intensity ?? 0) > 0
			? yield* createArtworkGlowFx(primary)
			: undefined;
	const visual: ActorVisual = {
		container,
		primary,
		primaryLighting,
		opticalOcclusion,
		primaryOcclusion,
		primaryGlow,
		advancedMapsPending: false,
		readyListeners: new Set(),
		releaseTexturesFn,
		setAdvancedMaterialsFx: (enabled) => setAdvancedMaterialsFx(enabled),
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
		size,
		visual,
	}).pipe(Effect.onError(() => destroyActorVisualFx(visual)));
	yield* runVisualReadinessFx({
		kind: "begin",
		visual,
	});
	const generation = visual.textureGeneration;
	let baseReady = false;
	const publishReadyFx = Effect.gen(function* () {
		if (baseReady && !visual.advancedMapsPending && visual.textureState === "loading") {
			yield* runVisualReadinessFx({
				kind: "complete",
				generation,
				visual,
			});
		}
		if (visual.textureState === "ready") yield* frames.invalidateFx;
	});
	const failFx = Effect.fnUntraced(function* (cause: unknown) {
		yield* runVisualReadinessFx({
			kind: "fail",
			generation,
			visual,
		});
		releaseTexturesFn();
		frames.reportCriticalFailureFn(cause);
	});
	const setAdvancedMaterialsFx = Effect.fnUntraced(function* (enabled: boolean) {
		if (released || visual.closed || enabled === (advancedLease !== undefined)) return;
		if (!enabled) {
			visual.primaryNormal = undefined;
			visual.primaryTransmission = undefined;
			visual.primarySurface = undefined;
			advancedLease?.releaseFn();
			advancedLease = undefined;
			visual.advancedMapsPending = false;
			yield* publishReadyFx;
			return;
		}
		const acquired = textures.acquireAdvancedMaterialFn(item.material);
		advancedLease = acquired;
		const { normalTextureFx, transmissionTextureFx, surfaceTextureFx } = acquired;
		if (
			normalTextureFx === undefined &&
			transmissionTextureFx === undefined &&
			surfaceTextureFx === undefined
		)
			return;
		visual.advancedMapsPending = true;
		// A live setting change retires only this batch, leaving the visible face and base maps intact.
		void runPromiseFn(
			Effect.all(
				{
					normal: normalTextureFx ?? Effect.succeed(undefined),
					transmission: transmissionTextureFx ?? Effect.succeed(undefined),
					surface: surfaceTextureFx ?? Effect.succeed(undefined),
				},
				{
					concurrency: "unbounded",
				},
			),
		).then(
			({ normal, transmission, surface }) => {
				if (advancedLease !== acquired) return;
				visual.advancedMapsPending = false;
				visual.primaryNormal = normal;
				visual.primaryTransmission = transmission;
				visual.primarySurface = surface;
				runSyncFn(publishReadyFx);
			},
			(cause) => {
				if (advancedLease !== acquired) return;
				visual.advancedMapsPending = false;
				if (visual.textureState === "loading") {
					runSyncFn(failFx(cause));
					return;
				}
				acquired.releaseFn();
				advancedLease = undefined;
				frames.reportCriticalFailureFn(cause);
			},
		);
	});
	yield* setAdvancedMaterialsFx(advancedMaterials);
	void runPromiseFn(
		Effect.all(
			{
				albedo: lease.textureFx,
				bounds: lease.alphaBoundsFx ?? Effect.succeed(undefined),
				emissive: lease.emissiveTextureFx ?? Effect.succeed(undefined),
				bloom: lease.bloomTextureFx ?? Effect.succeed(undefined),
				glow: lease.glowTextureFx ?? Effect.succeed(undefined),
				glowBloom: lease.glowBloomTextureFx ?? Effect.succeed(undefined),
				mask: lease.maskTextureFx,
			},
			{
				concurrency: "unbounded",
			},
		),
	).then(
		(loaded) => {
			if (released || visual.closed || visual.textureGeneration !== generation) return;
			primary.material.map = loaded.albedo;
			primary.material.needsUpdate = true;
			visual.alphaBounds = loaded.bounds;
			runSyncFn(updateActorArtworkLayoutFx(visual));
			visual.primaryEmissive = loaded.emissive;
			visual.primaryBloom = loaded.bloom;
			visual.primaryGlowTexture = loaded.glow;
			visual.primaryGlowBloom = loaded.glowBloom;
			visual.shadowMask = loaded.mask;
			visual.occlusionMask = loaded.mask;
			if (loaded.mask !== undefined) {
				const mask = texture(loaded.mask.texture);
				// materialColor must remain the AO tint: a map would multiply it by packed data RGB.
				// Preserve the former display-space multiply while Three blends linear light.
				primaryOcclusion.material.colorNode = mix(
					vec3(1),
					materialColor.rgb,
					mask.g.mul(materialOpacity),
				).pow(2.2);
				primaryOcclusion.material.opacityNode = float(1);
				primaryOcclusion.material.needsUpdate = true;
			}
			baseReady = true;
			runSyncFn(publishReadyFx);
		},
		(cause) => {
			if (released || visual.closed || visual.textureGeneration !== generation) return;
			runSyncFn(failFx(cause));
		},
	);
	return visual;
});
