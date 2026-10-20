import type { Effect } from "effect";
import type { Container } from "pixi.js";

import type { readDropItemPreviewFx } from "~/item-interaction/fx/readDropItemPreviewFx";
import type { DropItemCommand } from "~/item-interaction/type/DropItemCommand";
import type { TileActorItem } from "~/tile-presentation/type/TileActorItem";
import type { SurfaceLayout } from "~/game-scene/type/SurfaceLayout";

export namespace MainInteractionSurface {
	export interface DropTarget {
		readonly kind: "slot";
		readonly layout: SurfaceLayout;
		readonly x: number;
		readonly y: number;
	}

	export interface TargetFacts {
		readonly commandTarget: DropItemCommand["target"];
		readonly occupant: TileActorItem | null;
		readonly stableKey: string;
		readonly target: DropTarget | null;
	}
}

export interface MainInteractionSurface {
	readonly transientActorLayer: Container;
	readonly readActorPoseFx: (item: TileActorItem) => Effect.Effect<
		{
			readonly layer: Container;
			readonly size: number;
			readonly x: number;
			readonly y: number;
		} | null,
		never,
		never
	>;
	readonly readTargetFactsFx: (
		x: number,
		y: number,
	) => Effect.Effect<MainInteractionSurface.TargetFacts, never, never>;
	readonly renderDropFeedbackFx: (
		target: MainInteractionSurface.DropTarget | null,
		kind: readDropItemPreviewFx.Result["kind"] | null,
	) => Effect.Effect<void, never, never>;
}
