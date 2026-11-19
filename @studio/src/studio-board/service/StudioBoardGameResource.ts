import type { StudioBoardLaunchSearchSchema } from "~studio/studio-board/schema/StudioBoardLaunchSearchSchema";
import type { StudioBoardModeSchema } from "~studio/studio-board/schema/StudioBoardModeSchema";
import type { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";
import { type Cause, Context, type Effect, type SubscriptionRef } from "effect";

import type { StudioBoardGame } from "~studio/studio-board/type/StudioBoardGame";
import type { GameEngineResource } from "~/playable-game/type/GameEngineResource";
import type { BoardCommandSchema } from "~studio/studio-command/schema/BoardCommandSchema";
import type { GameWorkerClient } from "~/game-worker/type/GameWorkerClient";
import type { BoardCommandBatchResultSchema } from "~studio/studio-command/schema/BoardCommandBatchResultSchema";

export namespace StudioBoardGameResource {
	export type Resource = GameEngineResource<StudioBoardGame>;
	export type State =
		| {
				readonly type: "idle";
		  }
		| {
				readonly type: "loading";
				readonly projectId: string;
				readonly projectRevision: number;
		  }
		| {
				readonly type: "ready";
				readonly resource: Resource;
		  }
		| {
				readonly type: "failed";
				readonly projectId: string;
				readonly projectRevision: number;
		  }
		| {
				readonly type: "fatal";
				readonly cause: Cause.Cause<unknown>;
				readonly projectId: string;
				readonly projectRevision: number;
		  };
}

/** Process-owned, serialized lifecycle for the revision-pinned Studio game. */
export interface StudioBoardGameResource {
	readonly state: SubscriptionRef.SubscriptionRef<StudioBoardGameResource.State>;
	readonly manualMode: SubscriptionRef.SubscriptionRef<boolean>;
	/** Changes playback only for the exact displayed Game. */
	readonly setModeFx: (
		mode: StudioBoardModeSchema.Type,
		expectedGame: StudioBoardGame,
	) => Effect.Effect<void, unknown, never>;
	/** Toolbar Tick pins the displayed Game; project-scoped MCP commands select current state. */
	readonly runCommandsFx: (
		project: ProjectPayloadSchema.Type,
		commands: BoardCommandSchema.Type["commands"],
		requestId?: string,
		expectedGame?: StudioBoardGame,
	) => Effect.Effect<BoardCommandBatchResultSchema.Type, unknown, never>;
	/** Registers mounted Board capture for its exact game; teardown removes only that registration. */
	readonly registerSceneCaptureFn: (
		game: Pick<GameWorkerClient, "sessionId">,
		captureFx: Effect.Effect<string, unknown, never>,
		waitForSpaceFx?: (space: number) => Effect.Effect<void, unknown, never>,
		canvas?: HTMLCanvasElement,
	) => () => void;
	/** Restarts only the exact routed game; stale or repeated requests cannot replace its successor. */
	readonly resetFx: (
		project: ProjectPayloadSchema.Type,
		expectedGame: StudioBoardGame,
	) => Effect.Effect<void, unknown, never>;
	/** Claims the routed project before synchronizing its latest loaded revision. */
	readonly syncFx: (
		project: ProjectPayloadSchema.Type,
		launch?: StudioBoardLaunchSearchSchema.Type,
	) => Effect.Effect<void, unknown, never>;
	/** Synchronizes a committed revision only while its project still owns the route. */
	readonly publishFx: (project: ProjectPayloadSchema.Type) => Effect.Effect<void, unknown, never>;
	readonly releaseCurrentFx: Effect.Effect<void, unknown, never>;
	readonly shutdownFx: Effect.Effect<void, unknown, never>;
}

/** Required lifecycle capability; UI owner atoms only project this exact service. */
export const StudioBoardGameResource =
	Context.Service<StudioBoardGameResource>("StudioBoardGameResource");
