import { Context, type Effect } from "effect";

import type { PixiTileActor } from "~/tile-rendering/type/PixiTileActor";

export namespace PresentationRuntime {
	export interface Target {
		readonly size: number;
		readonly x: number;
		readonly y: number;
	}
}

/** Owns live gameplay feedback requests, never canonical gameplay or pointer gestures. */
export interface PresentationRuntime {
	/** Finite state-change feedback only; hover and recurring actor feedback are independent. */
	readonly isSettledFx: Effect.Effect<boolean, never, never>;
	readonly arriveFromFx: (props: {
		readonly actor: PixiTileActor;
		readonly origin: PresentationRuntime.Target;
		readonly readTargetFn: () => PresentationRuntime.Target | null;
		readonly target: PresentationRuntime.Target;
		readonly onCompleteFn?: () => void;
	}) => Effect.Effect<void, never, never>;
	readonly appearFx: (props: {
		readonly actor: PixiTileActor;
		readonly delayMs?: number;
		readonly durationMs?: number;
		readonly onCompleteFn?: () => void;
	}) => Effect.Effect<void, never, never>;
	readonly disappearFx: (props: {
		readonly actor: PixiTileActor;
		readonly durationMs?: number;
		readonly onCompleteFn?: () => void;
	}) => Effect.Effect<void, never, never>;
	readonly crossfadeFx: (props: {
		readonly incoming: PixiTileActor;
		readonly outgoing: PixiTileActor;
		readonly onCompleteFn?: () => void;
	}) => Effect.Effect<void, never, never>;
	readonly crossfadeArtworkFx: (props: {
		readonly actor: PixiTileActor;
		readonly onCompleteFn: () => void;
	}) => Effect.Effect<void, never, never>;
	readonly travelFx: (props: {
		readonly actor: PixiTileActor;
		readonly onCompleteFn?: () => void;
		readonly readTargetFn: () => PresentationRuntime.Target | null;
		readonly target: PresentationRuntime.Target;
	}) => Effect.Effect<void, never, never>;
	readonly cancelActorFx: (actor: PixiTileActor) => Effect.Effect<void, never, never>;
	readonly isTravelingFx: (actor: PixiTileActor) => Effect.Effect<boolean, never, never>;
	readonly cancelAllFx: Effect.Effect<void, never, never>;
	readonly closeFx: Effect.Effect<void, never, never>;
}

export const PresentationRuntime = Context.Service<PresentationRuntime>("PresentationRuntime");
