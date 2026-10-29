import { Effect } from "effect";
import { Container, Graphics, type RenderLayer } from "pixi.js";

import type { TileActorItem } from "~/tile-presentation/type/TileActorItem";
import type { PixiTileActor } from "~/tile-rendering/type/PixiTileActor";
import type { PixiScenePalette } from "~/tile-rendering/type/PixiScenePalette";
import { createActorVisualFx } from "~/tile-rendering/fx/createActorVisualFx";
import { readActorCursorFn } from "~/tile-rendering/fn/readActorCursorFn";
import type { DemandFrameLoop } from "~/tile-rendering/service/DemandFrameLoop";
import type { TextureStore } from "~/tile-rendering/type/TextureStore";
import type { ArtworkEffectLayers } from "~/tile-rendering/type/ArtworkEffectLayers";

import type { ArtworkShadowLighting } from "~/tile-rendering/type/ArtworkShadowLighting";

export namespace createTileActorFx {
	export interface Props {
		readonly frames: DemandFrameLoop;
		readonly item: TileActorItem;
		readonly palette: PixiScenePalette;
		readonly lighting: ArtworkShadowLighting;
		readonly textures: TextureStore;
		readonly effectLayers?: ArtworkEffectLayers;
		readonly shadowLayer?: RenderLayer;
		readonly foregroundLayer?: RenderLayer;
	}
}

let nextActorInstance = 0;

/** Creates one retained native Pixi actor; async textures are generation guarded. */
export const createTileActorFx = Effect.fn("createTileActorFx")(
	({
		frames,
		item,
		palette,
		lighting,
		textures,
		effectLayers,
		shadowLayer,
		foregroundLayer,
	}: createTileActorFx.Props) =>
		Effect.gen(function* (): Effect.fn.Return<PixiTileActor> {
			nextActorInstance += 1;
			const instanceId = `pixi-tile:${nextActorInstance}`;
			const container = new Container({
				eventMode: "static",
				label: `TileActor:${item.id}:${instanceId}`,
			});
			container.cursor = readActorCursorFn({
				phase: "idle",
				item: item,
			});
			const lifecycleLayer = new Container({
				eventMode: "none",
				label: `TileActorLifecycle:${item.id}:${instanceId}`,
			});
			const hoverLayer = new Container({
				eventMode: "none",
				label: `TileActorHover:${item.id}:${instanceId}`,
			});
			const visualLayer = new Container({
				eventMode: "none",
				label: `TileActorVisualLayer:${item.id}:${instanceId}`,
			});
			const progressBar = new Graphics({
				eventMode: "none",
				label: `TileActorProgress:${item.id}:${instanceId}`,
			});
			progressBar.visible = false;
			const currentVisual = yield* createActorVisualFx({
				frames,
				item,
				palette,
				lighting,
				size: 0,
				textures,
				effectLayers,
				shadowLayer,
				foregroundLayer,
			});
			const visuals = new Set([
				currentVisual,
			]);
			visualLayer.addChild(currentVisual.container);
			hoverLayer.addChild(visualLayer, progressBar);
			lifecycleLayer.addChild(hoverLayer);
			container.addChild(lifecycleLayer);
			foregroundLayer?.attach(progressBar);

			return {
				instanceId,
				container,
				lifecycleLayer,
				hoverLayer,
				visualLayer,
				progressBar,
				visuals,
				effectLayers,
				shadowLayer,
				foregroundLayer,
				currentVisual,
				pendingVisual: null,
				item,
				size: 0,
				visualTransitionGeneration: 0,
				dragging: false,
				shadowLift: 0,
				shadowLighting: lighting,
				dragOffsetX: 0,
				dragOffsetY: 0,
				onPointerDownFn: null,
				onPointerEnterFn: null,
				onPointerLeaveFn: null,
			} satisfies PixiTileActor;
		}),
);
