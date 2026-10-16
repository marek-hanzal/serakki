import type { EditorBoardModeSchema } from "~/editor-board/schema/EditorBoardModeSchema";
import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import { type Cause, Context, type Effect, type SubscriptionRef } from "effect";

import type { EditorBoardGame } from "~/editor-board/type/EditorBoardGame";
import type { GameEngineResource } from "~/playable-game/type/GameEngineResource";
import type { BoardCommandSchema } from "~/authoring-mcp/schema/BoardCommandSchema";
import type { GameSession } from "~/game-session/type/GameSession";
import type { BoardCommandBatchResultSchema } from "~/editor-board/schema/BoardCommandBatchResultSchema";

export namespace EditorBoardGameResource {
	export type Resource = GameEngineResource<EditorBoardGame>;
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
				readonly error: unknown;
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

/** Process-owned, serialized lifecycle for the revision-pinned editor game. */
export interface EditorBoardGameResource {
	readonly state: SubscriptionRef.SubscriptionRef<EditorBoardGameResource.State>;
	readonly manualMode: SubscriptionRef.SubscriptionRef<boolean>;
	readonly setModeFx: (mode: EditorBoardModeSchema.Type) => Effect.Effect<void, unknown, never>;
	readonly runCommandsFx: (
		project: ProjectPayloadSchema.Type,
		commands: BoardCommandSchema.Type["commands"],
		requestId?: string,
	) => Effect.Effect<BoardCommandBatchResultSchema.Type, unknown, never>;
	/** Registers the mounted Pixi scene for its exact game; teardown removes only that registration. */
	readonly registerSceneCaptureFn: (
		game: GameSession,
		captureFx: Effect.Effect<string, unknown, never>,
	) => () => void;
	/** Restarts only the exact routed game; stale or repeated requests cannot replace its successor. */
	readonly resetFx: (
		project: ProjectPayloadSchema.Type,
		expectedGame: EditorBoardGame,
	) => Effect.Effect<void, unknown, never>;
	/** Claims the routed project before synchronizing its latest loaded revision. */
	readonly syncFx: (project: ProjectPayloadSchema.Type) => Effect.Effect<void, unknown, never>;
	/** Synchronizes a committed revision only while its project still owns the route. */
	readonly publishFx: (project: ProjectPayloadSchema.Type) => Effect.Effect<void, unknown, never>;
	/** Advances a non-gameplay authoring revision without replacing its game session. */
	readonly advanceNoopFx: (
		project: ProjectPayloadSchema.Type,
		expectedPreviousRevision: number,
	) => Effect.Effect<void, unknown, never>;
	readonly releaseCurrentFx: Effect.Effect<void, unknown, never>;
	readonly shutdownFx: Effect.Effect<void, unknown, never>;
}

/** Required lifecycle capability; UI owner atoms only project this exact service. */
export const EditorBoardGameResource =
	Context.Service<EditorBoardGameResource>("EditorBoardGameResource");
