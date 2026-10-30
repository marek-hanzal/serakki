import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { Container, FederatedPointerEvent, Graphics, RenderLayer } from "pixi.js";

import type { TileActorItem } from "~/tile-presentation/type/TileActorItem";
import type { ActorVisual } from "~/tile-rendering/type/ActorVisual";

export interface PixiTileActor {
	readonly instanceId: IdSchema.Type;
	readonly container: Container;
	readonly lifecycleLayer: Container;
	readonly hoverLayer: Container;
	readonly visualLayer: Container;
	readonly progressBar: Graphics;
	readonly visuals: Set<ActorVisual>;
	readonly foregroundLayer?: RenderLayer;
	readonly occlusionLayer?: RenderLayer;
	readonly glowLayer?: RenderLayer;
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
	dragOcclusion: number;
	dragOffsetX: number;
	dragOffsetY: number;
	onPointerDownFn: ((event: FederatedPointerEvent) => void) | null;
	onPointerEnterFn: ((event: FederatedPointerEvent) => void) | null;
	onPointerLeaveFn: ((event: FederatedPointerEvent) => void) | null;
}
