import type { Container, FederatedPointerEvent, Graphics, RenderLayer } from "pixi.js";

import type { TileActorItem } from "~/tile-presentation/type/TileActorItem";
import type { ActorVisual } from "~/tile-rendering/type/ActorVisual";
import type { ArtworkEffectLayers } from "~/tile-rendering/type/ArtworkEffectLayers";

import type { ArtworkShadowLighting } from "~/tile-rendering/type/ArtworkShadowLighting";

export interface PixiTileActor {
	readonly instanceId: string;
	readonly container: Container;
	readonly lifecycleLayer: Container;
	readonly hoverLayer: Container;
	readonly visualLayer: Container;
	readonly progressBar: Graphics;
	readonly visuals: Set<ActorVisual>;
	readonly effectLayers?: ArtworkEffectLayers;
	readonly shadowLayer?: RenderLayer;
	readonly foregroundLayer?: RenderLayer;
	currentVisual: ActorVisual;
	pendingVisual: ActorVisual | null;
	item: TileActorItem;
	size: number;
	/** Applied progress geometry stays actor-owned while a replacement face is loading. */
	progressLayout?: {
		readonly x: number;
		readonly y: number;
		readonly width: number;
		readonly height: number;
		readonly fillWidth: number;
		readonly background: number;
		readonly foreground: number | undefined;
	} | null;
	visualTransitionGeneration: number;
	dragging: boolean;
	shadowLift: number;
	shadowLighting: ArtworkShadowLighting;
	dragOffsetX: number;
	dragOffsetY: number;
	onPointerDownFn: ((event: FederatedPointerEvent) => void) | null;
	onPointerEnterFn: ((event: FederatedPointerEvent) => void) | null;
	onPointerLeaveFn: ((event: FederatedPointerEvent) => void) | null;
}
