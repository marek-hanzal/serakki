import { readArtworkShadowLightingFn } from "~/tile-rendering/fn/readArtworkShadowLightingFn";
import { Container, Graphics, MeshPlane, Sprite, Text, Texture, UniformGroup } from "pixi.js";

import type { TileActorItem } from "~/tile-presentation/type/TileActorItem";
import type { PixiTileActor } from "~/tile-rendering/type/PixiTileActor";
import type { ActorVisual } from "~/tile-rendering/type/ActorVisual";

const lighting = readArtworkShadowLightingFn(720, {
	shadow: 0x211525,
	nightShadow: 0x163553,
});

export const item = {
	artworkScale: 0.8,
	id: "runtime:log",
	itemUid: "log",

	location: {
		scope: "board",
		space: 0,
		position: {
			x: 0,
			y: 0,
		},
	},
	ui: "simple",
	primaryAction: {
		kind: "none",
	},
	revision: "revision:log",
	running: false,

	sourceUrl: "resource:log",
} satisfies TileActorItem;

export const createItem = (id: string, x: number): TileActorItem => ({
	...item,
	id,
	itemUid: id,
	location: {
		...item.location,
		position: {
			x,
			y: 0,
		},
	},
	revision: `revision:${id}`,
});

export const createDragActor = (actorItem: TileActorItem): PixiTileActor => {
	const container = new Container();
	container.cursor = "grab";
	container.position.set(10, 20);
	const lifecycleLayer = new Container();
	const hoverLayer = new Container();
	lifecycleLayer.addChild(hoverLayer);
	container.addChild(lifecycleLayer);
	const visual = {
		composite: new Sprite(Texture.EMPTY),
		compositeShadow: new MeshPlane({
			texture: Texture.EMPTY,
		}),
		container: new Container(),
		item: actorItem,
		primary: new Sprite(Texture.EMPTY),
		primaryShadow: new MeshPlane({
			texture: Texture.EMPTY,
		}),
		primaryNightShadow: new MeshPlane({
			texture: Texture.EMPTY,
		}),
		compositeNightShadow: new MeshPlane({
			texture: Texture.EMPTY,
		}),
		shadowContainer: new Container(),
		shadowLift: 0,
		shadowLighting: lighting,
		badge: new Text({
			text: "",
		}),
		badgeBackground: new Graphics(),
		readyListeners: new Set(),
		releaseTexturesFn: () => {},
		reportCriticalFailureFn: () => {},
		size: 80,
		textureGeneration: 0,
		textureState: "ready",
		unitsFadeFilter: {
			destroy: () => {},
			// biome-ignore lint/nursery/noUnsafeTypeAssertion: A real Pixi Filter initializes a browser shader context, unavailable in this headless actor test; only destroy() is observed.
		} as ActorVisual["unitsFadeFilter"],
		unitsFadeUniforms: new UniformGroup({
			uColorFraction: {
				value: 1,
				type: "f32",
			},
		}),
	} satisfies ActorVisual;
	return {
		container,
		currentVisual: visual,
		dragging: false,
		shadowLift: 0,
		shadowLighting: lighting,
		dragOffsetX: 0,
		dragOffsetY: 0,
		instanceId: `test:${actorItem.id}`,
		item: actorItem,
		lifecycleLayer,
		hoverLayer,
		onPointerDownFn: null,
		onPointerEnterFn: null,
		onPointerLeaveFn: null,
		pendingVisual: null,
		progressBar: new Graphics(),
		size: 80,
		visualLayer: new Container(),
		visuals: new Set([
			visual,
		]),
		visualTransitionGeneration: 0,
	};
};
