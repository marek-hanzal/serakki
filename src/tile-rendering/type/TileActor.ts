import type { Group, Mesh, MeshBasicMaterial, PlaneGeometry, Vector2 } from "three/webgpu";
import type { IdSchema } from "~/game-value/schema/IdSchema";
import type { TileActorItem } from "~/tile-presentation/type/TileActorItem";
import type { ActorVisual } from "~/tile-rendering/type/ActorVisual";

/** Retained physical actor. Opacity channels are presentation state, independent of gameplay. */
export interface TileActor {
	readonly instanceId: IdSchema.Type;
	readonly container: Group;
	readonly lifecycleLayer: Group;
	readonly hoverLayer: Group;
	readonly visualLayer: Group;
	readonly progressBar: Mesh<PlaneGeometry, MeshBasicMaterial>;
	readonly visuals: Set<ActorVisual>;
	readonly grabOffset: Vector2;
	currentVisual: ActorVisual;
	pendingVisual: ActorVisual | null;
	item: TileActorItem;
	size: number;
	opacity: number;
	assistanceOpacity: number;
	feedbackOpacity: number;
	closed: boolean;
	interactive: boolean;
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
	onPointerDownFn:
		| ((
				event: PointerEvent,
				pointer: {
					readonly x: number;
					readonly y: number;
				},
		  ) => void)
		| null;
}
