import { createTestArtworkMaterial } from "~test/tile-rendering/support/createTestArtworkMaterial";
import { Effect } from "effect";
import {
	Group,
	Mesh,
	MeshBasicMaterial,
	MeshBasicNodeMaterial,
	PlaneGeometry,
	Vector2,
} from "three/webgpu";
import type { TileActorItem } from "~/tile-presentation/type/TileActorItem";
import type { TileActor } from "~/tile-rendering/type/TileActor";
import type { ActorVisual } from "~/tile-rendering/type/ActorVisual";
const ActorIds = {
	log: 10068,
};

const Uids = {
	log: 1035,
};

const SurfaceIds = {
	home: 9001,
};

const MaterialUids = {
	resourceLogMaterial: 301,
	resourceLogArtwork: 302,
};

export const item = {
	artworkScale: 0.8,
	id: ActorIds.log,
	itemUid: Uids.log,
	location: {
		space: SurfaceIds.home,
		position: {
			x: 0,
			y: 0,
		},
	},
	shortcutAvailable: false,
	running: false,
	material: createTestArtworkMaterial({
		materialUid: MaterialUids.resourceLogMaterial,
		artworkUid: MaterialUids.resourceLogArtwork,
		albedo: "resource:log",
	}),
} satisfies TileActorItem;
export const createItem = (id: number, x: number): TileActorItem => ({
	...item,
	id,
	itemUid: item.itemUid,
	location: {
		...item.location,
		position: {
			x,
			y: 0,
		},
	},
});

export const createDragActor = (actorItem: TileActorItem): TileActor => {
	const container = new Group();
	container.position.set(10, 20, 0);
	const lifecycleLayer = new Group(),
		hoverLayer = new Group(),
		visualLayer = new Group();
	const primary = new Mesh(new PlaneGeometry(1, 1), new MeshBasicNodeMaterial());
	const visual: ActorVisual = {
		primaryLighting: {
			updateFx: () => Effect.void,
			closeFx: Effect.void,
		},
		container: new Group(),
		item: actorItem,
		primary,
		opticalOcclusion: new Mesh(primary.geometry, new MeshBasicMaterial()),
		primaryOcclusion: new Mesh(new PlaneGeometry(1, 1), new MeshBasicNodeMaterial()),
		readyListeners: new Set(),
		releaseTexturesFn: () => {},
		setAdvancedMaterialsFx: () => Effect.void,
		advancedMapsPending: false,
		reportCriticalFailureFn: () => {},
		size: 80,
		opacity: 1,
		closed: false,
		textureGeneration: 0,
		textureState: "ready",
	};
	visual.container.add(primary, visual.primaryOcclusion, visual.opticalOcclusion);
	visualLayer.add(visual.container);
	hoverLayer.add(visualLayer);
	lifecycleLayer.add(hoverLayer);
	container.add(lifecycleLayer);
	return {
		container,
		currentVisual: visual,
		dragging: false,
		dragOcclusion: 0,
		instanceId: `test:${actorItem.id}`,
		item: actorItem,
		lifecycleLayer,
		hoverLayer,
		visualLayer,
		onPointerDownFn: null,
		pendingVisual: null,
		progressBar: new Mesh(new PlaneGeometry(1, 1), new MeshBasicMaterial()),
		size: 80,
		visuals: new Set([
			visual,
		]),
		visualTransitionGeneration: 0,
		opacity: 1,
		assistanceOpacity: 1,
		feedbackOpacity: 1,
		grabOffset: new Vector2(),
		interactive: true,
		closed: false,
	};
};
