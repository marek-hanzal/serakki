import type { CommittedTransitionSchema } from "~/game-runtime/schema/CommittedTransitionSchema";
import { Context, type Effect } from "effect";
import type { Container } from "pixi.js";

import type { MainInteractionSurface } from "~/tile-interaction/type/MainInteractionSurface";
import type { PixiScenePalette } from "~/tile-rendering/type/PixiScenePalette";
import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
import type { ActorPose } from "~/game-scene/type/ActorPose";
import type { ArtworkEffectLayers } from "~/tile-rendering/type/ArtworkEffectLayers";

export interface MainSurface extends MainInteractionSurface {
	readonly boardPresentationLayer: Container;
	readonly effectLayers: ArtworkEffectLayers;
	readonly readBoardPoseFx: (
		location: BoardLocationSchema.Type,
	) => Effect.Effect<ActorPose | null, never, never>;
	readonly closeFx: Effect.Effect<void, never, never>;
	readonly redrawFx: Effect.Effect<void, never, never>;
	readonly setPaletteFx: (palette: PixiScenePalette) => Effect.Effect<void, never, never>;
	readonly setTransitionFx: (
		transition: CommittedTransitionSchema.Type,
	) => Effect.Effect<void, never, never>;
}

export const MainSurface = Context.Service<MainSurface>("MainSurface");
