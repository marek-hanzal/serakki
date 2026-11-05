import { Context, type Effect } from "effect";

import type { TileActor } from "~/tile-rendering/type/TileActor";
import type { AnimationDriver } from "~/tile-rendering/service/AnimationDriver";

export namespace ActorAnimator {
	export type Channel =
		| "assistance-opacity"
		| "artwork-opacity"
		| "drop-target"
		| "grab-offset"
		| "hover-scale"
		| "drag-occlusion"
		| "lifecycle-opacity"
		| "lifecycle-scale"
		| "swap-lift"
		| "pose";

	interface AnimationBase {
		readonly actor: TileActor;
		readonly curve?: AnimationDriver.Curve;
		readonly delayMs?: number;
		readonly durationMs: number;
		readonly onCancelFn?: () => void;
		readonly onCompleteFn?: () => void;
		readonly ownerKey?: string;
		readonly repeat?: number;
	}

	export interface Pose {
		readonly scale?: number;
		readonly x: number;
		readonly y: number;
		readonly z?: number;
	}

	export type Animation =
		| (AnimationBase & {
				readonly channel: "artwork-opacity";
		  })
		| (AnimationBase & {
				readonly channel: "drop-target";
				readonly toFactor: number;
		  })
		| (AnimationBase & {
				readonly channel: "hover-scale";
				readonly toScale: number;
		  })
		| (AnimationBase & {
				readonly channel: "drag-occlusion";
				readonly toFactor: number;
		  })
		| (AnimationBase & {
				readonly channel: "swap-lift";
				readonly toZ: number;
		  })
		| (AnimationBase & {
				readonly channel: "pose";
				readonly readPoseFn?: (progress: number) => Pose;
				readonly toScale?: number;
				readonly toX?: number;
				readonly toY?: number;
		  })
		| (AnimationBase & {
				readonly channel: "lifecycle-opacity" | "assistance-opacity";
				readonly toAlpha: number;
		  })
		| (AnimationBase & {
				readonly channel: "lifecycle-scale";
				readonly toScale: number;
		  });

	export type Write =
		| {
				readonly actor: TileActor;
				readonly channel: "drop-target";
				readonly factor: number;
		  }
		| {
				readonly actor: TileActor;
				readonly alpha: number;
				readonly channel: "lifecycle-opacity" | "assistance-opacity";
		  }
		| {
				readonly actor: TileActor;
				readonly channel: "lifecycle-scale";
				readonly scale: number;
		  }
		| {
				readonly actor: TileActor;
				readonly channel: "hover-scale";
				readonly scale: number;
		  }
		| {
				readonly actor: TileActor;
				readonly channel: "grab-offset";
				readonly pivotX: number;
				readonly pivotY: number;
		  }
		| {
				readonly actor: TileActor;
				readonly channel: "swap-lift";
				readonly z: number;
		  }
		| (Pose & {
				readonly actor: TileActor;
				readonly channel: "pose";
		  });
}

export interface ActorAnimator {
	readonly animateFx: (animation: ActorAnimator.Animation) => Effect.Effect<void, never, never>;
	readonly cancelActorFx: (actor: TileActor) => Effect.Effect<void, never, never>;
	readonly cancelChannelFx: (
		actor: TileActor,
		channel: ActorAnimator.Channel,
	) => Effect.Effect<void, never, never>;
	readonly cancelFx: (ownerKey: string) => Effect.Effect<void, never, never>;
	readonly isChannelActiveFx: (
		actor: TileActor,
		channel: ActorAnimator.Channel,
	) => Effect.Effect<boolean, never, never>;
	readonly setFx: (write: ActorAnimator.Write) => Effect.Effect<void, never, never>;
	readonly closeFx: Effect.Effect<void, never, never>;
}

export const ActorAnimator = Context.Service<ActorAnimator>("ActorAnimator");
