import type { TileActor } from "~/tile-rendering/type/TileActor";
import type { Effect } from "effect";
import type { Group } from "three/webgpu";

import type { GameViewSchema } from "~/game-view/schema/GameViewSchema";
import type { GameWorkerProtocolSchema } from "~/game-worker/schema/GameWorkerProtocolSchema";
import type { TileActorItem } from "~/tile-presentation/type/TileActorItem";
import type { ActorPose } from "~/game-scene/type/ActorPose";
import type { SurfaceLayout } from "~/game-scene/type/SurfaceLayout";

export namespace MainInteractionSurface {
	export interface DropTarget {
		readonly kind: "slot";
		readonly layout: SurfaceLayout;
		readonly x: number;
		readonly y: number;
	}

	export interface TargetFacts {
		readonly commandTarget: GameWorkerProtocolSchema.InteractionDestination | null;
		readonly occupant: TileActorItem | null;
		readonly stableKey: string;
		readonly target: DropTarget | null;
	}
}

export interface MainInteractionSurface {
	readonly readHitActorFx: (pointer: {
		readonly x: number;
		readonly y: number;
	}) => Effect.Effect<TileActor | null>;
	readonly transientActorLayer: Group;
	readonly readActorPoseFx: (item: TileActorItem) => Effect.Effect<ActorPose | null>;
	readonly readTargetFactsFx: (
		x: number,
		y: number,
		/** Only the current synchronous pick; null is a completed miss, undefined requests a pick. */
		hitActor?: TileActor | null,
	) => Effect.Effect<MainInteractionSurface.TargetFacts, never, never>;
	readonly renderDropFeedbackFx: (
		target: MainInteractionSurface.DropTarget | null,
		kind: GameViewSchema.InteractionPreview["kind"] | null,
	) => Effect.Effect<void, never, never>;
	readonly renderHoverFeedbackFx: (
		target: MainInteractionSurface.DropTarget | null,
	) => Effect.Effect<void>;
}
