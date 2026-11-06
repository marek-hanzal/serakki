import type { Effect } from "effect";
import type { TileActor } from "~/tile-rendering/type/TileActor";

export interface MainDragController {
	readonly refreshAssistanceFx: Effect.Effect<void, never, never>;
	readonly prepareActorAssistanceFx: (actor: TileActor) => Effect.Effect<void, never, never>;
	readonly attachActorFx: (actor: TileActor) => Effect.Effect<void, never, never>;
	readonly cancelInteractionFx: Effect.Effect<void, never, never>;
	readonly clearHoverFx: (actor: TileActor) => Effect.Effect<void, never, never>;
	readonly detachActorFx: (
		actor: TileActor,
		preservePose?: boolean,
	) => Effect.Effect<void, never, never>;
	readonly settleOriginGhostFx: (actor: TileActor) => Effect.Effect<void, never, never>;
	/** Coalesces canonical/layout invalidation onto the current drag frame slot. */
	readonly requestRefreshFx: Effect.Effect<void, never, never>;
	/** Rechecks the stationary pointer after a committed actor finishes traveling. */
	readonly refreshHoverFx: Effect.Effect<void, never, never>;
	/** Rechecks a DOM-owned pointer release that Three.js did not receive during camera pan. */
	readonly refreshHoverAtFx: (pointer: {
		readonly x: number;
		readonly y: number;
	}) => Effect.Effect<void, never, never>;
	/** Reprojects a held pointer after a camera change without promoting a pressed gesture. */
	readonly refreshPointerFx: (pointer: {
		readonly pointerId?: number;
		readonly x: number;
		readonly y: number;
	}) => Effect.Effect<void, never, never>;
	readonly setInteractionBlockedFx: (blocked: boolean) => Effect.Effect<void, never, never>;
	readonly closeFx: Effect.Effect<void, never, never>;
}
