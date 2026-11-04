import { Effect } from "effect";
import { Group, Mesh, MeshBasicMaterial, PlaneGeometry, Vector2 } from "three/webgpu";
import type { TileActorItem } from "~/tile-presentation/type/TileActorItem";
import type { TileActor } from "~/tile-rendering/type/TileActor";
import type { ScenePalette } from "~/tile-rendering/type/ScenePalette";
import { createActorVisualFx } from "~/tile-rendering/fx/createActorVisualFx";
import { readActorCursorFn } from "~/tile-rendering/fn/readActorCursorFn";
import type { DemandFrameLoop } from "~/tile-rendering/service/DemandFrameLoop";
import type { TextureStore } from "~/tile-rendering/type/TextureStore";

export namespace createTileActorFx {
	export interface Props {
		readonly frames: DemandFrameLoop;
		readonly item: TileActorItem;
		readonly palette: ScenePalette;
		readonly textures: TextureStore;
	}
}
let nextActorInstance = 0;

/** One native actor retains identity while logical faces load and crossfade. */
export const createTileActorFx = Effect.fn("createTileActorFx")(function* ({
	frames,
	item,
	palette,
	textures,
}: createTileActorFx.Props): Effect.fn.Return<TileActor> {
	const instanceId = `tile:${++nextActorInstance}`;
	const container = new Group();
	container.name = `TileActor:${item.id}:${instanceId}`;
	const lifecycleLayer = new Group(),
		hoverLayer = new Group(),
		visualLayer = new Group();
	const progressBar = new Mesh(
		new PlaneGeometry(1, 1),
		new MeshBasicMaterial({
			fog: false,
			transparent: true,
			depthWrite: false,
			depthTest: false,
			toneMapped: false,
		}),
	);
	progressBar.visible = false;
	progressBar.layers.set(1);
	progressBar.renderOrder = 10000;
	const currentVisual = yield* createActorVisualFx({
		frames,
		item,
		palette,
		size: 0,
		textures,
	});
	visualLayer.add(currentVisual.container);
	hoverLayer.add(visualLayer, progressBar);
	lifecycleLayer.add(hoverLayer);
	container.add(lifecycleLayer);
	return {
		instanceId,
		container,
		lifecycleLayer,
		hoverLayer,
		visualLayer,
		progressBar,
		visuals: new Set([
			currentVisual,
		]),
		currentVisual,
		pendingVisual: null,
		item,
		size: 0,
		grabOffset: new Vector2(),
		opacity: 1,
		assistanceOpacity: 1,
		feedbackOpacity: 1,
		closed: false,
		interactive: true,
		cursor: readActorCursorFn({
			phase: "idle",
			item,
		}),
		visualTransitionGeneration: 0,
		dragging: false,
		dragOcclusion: 0,
		dragOffsetX: 0,
		dragOffsetY: 0,
		onPointerDownFn: null,
	} satisfies TileActor;
});
