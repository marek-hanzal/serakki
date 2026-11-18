import type { GameViewSchema } from "~/game-view/schema/GameViewSchema";
import { Context, type Effect } from "effect";

import type { MainInteractionSurface } from "~/tile-interaction/type/MainInteractionSurface";
import type { ScenePalette } from "~/tile-rendering/type/ScenePalette";
import type { BoardLocationSchema } from "~/item-location/schema/BoardLocationSchema";
import type { ActorPose } from "~/game-scene/type/ActorPose";
import type { BufferGeometry, Mesh, MeshBasicNodeMaterial } from "three/webgpu";
import type { SurfaceLayout } from "~/game-scene/type/SurfaceLayout";
import type { SpaceGeometry } from "~/space/type/SpaceGeometry";

export interface MainSurface extends MainInteractionSurface {
	readonly ground: Mesh<BufferGeometry, MeshBasicNodeMaterial>;
	readonly readLayoutFn: () => SurfaceLayout;
	readonly readGeometryFn: () => SpaceGeometry.Prepared;
	readonly readBoardPoseFx: (
		location: BoardLocationSchema.Type,
	) => Effect.Effect<ActorPose | null, never, never>;
	readonly closeFx: Effect.Effect<void, never, never>;
	readonly redrawFx: Effect.Effect<void, never, never>;
	readonly setPaletteFx: (palette: ScenePalette) => Effect.Effect<void, never, never>;
	readonly setBoardFx: (board: GameViewSchema.Board) => Effect.Effect<void, never, never>;
}

export const MainSurface = Context.Service<MainSurface>("MainSurface");
