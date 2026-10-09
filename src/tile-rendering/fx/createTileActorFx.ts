import { Effect } from "effect";
import { Container, Graphics } from "pixi.js";

import type { TileActorItem } from "~/tile-presentation/type/TileActorItem";
import type { PixiTileActor } from "~/tile-rendering/type/PixiTileActor";
import type { PixiScenePalette } from "~/tile-rendering/type/PixiScenePalette";
import { createActorVisualFx } from "~/tile-rendering/fx/createActorVisualFx";
import { readActorCursorFn } from "~/tile-rendering/fn/readActorCursorFn";
import type { DemandFrameLoop } from "~/tile-rendering/service/DemandFrameLoop";
import type { TextureStore } from "~/tile-rendering/fx/createTextureStoreFx";
import type { ArtworkEffectLayers } from "~/tile-rendering/type/ArtworkEffectLayers";

export namespace createTileActorFx {
	export interface Props {
		readonly frames: DemandFrameLoop;
		readonly item: TileActorItem;
		readonly palette: PixiScenePalette;
		readonly textures: TextureStore;
		readonly effectLayers?: ArtworkEffectLayers;
	}
}

let nextActorInstance = 0;

/** Creates one retained native Pixi actor; async textures are generation guarded. */
export const createTileActorFx = Effect.fn("createTileActorFx")(
	({ frames, item, palette, textures, effectLayers }: createTileActorFx.Props) =>
		Effect.gen(function* (): Effect.fn.Return<PixiTileActor> {
			nextActorInstance += 1;
			const instanceId = `pixi-tile:${nextActorInstance}`;
			const container = new Container({
				eventMode: "static",
				label: `TileActor:${item.id}:${instanceId}`,
			});
			container.cursor = readActorCursorFn({
				phase: "idle",
				running: item.running,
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
				size: 0,
				textures,
				effectLayers,
			});
			const visuals = new Set([
				currentVisual,
			]);
			visualLayer.addChild(currentVisual.container);
			hoverLayer.addChild(visualLayer, progressBar);
			lifecycleLayer.addChild(hoverLayer);
			container.addChild(lifecycleLayer);

			return {
				instanceId,
				container,
				lifecycleLayer,
				hoverLayer,
				visualLayer,
				progressBar,
				visuals,
				effectLayers,
				currentVisual,
				pendingVisual: null,
				item,
				size: 0,
				visualTransitionGeneration: 0,
				dragging: false,
				dragOffsetX: 0,
				dragOffsetY: 0,
				onPointerDownFn: null,
				onPointerEnterFn: null,
				onPointerLeaveFn: null,
			} satisfies PixiTileActor;
		}),
);
