import type { ManagedRuntime } from "effect";
import type { AtomRegistry } from "effect/reactivity/AtomRegistry";
import type { RendererLifecycle } from "~/application-runtime/service/RendererLifecycle";
import type { CheatAvailabilityPreferences } from "~/application-settings/service/CheatAvailabilityPreferences";
import type { EditorBoardGameResource } from "~/editor-board/service/EditorBoardGameResource";
import type { GameSaveStorage } from "~/game-persistence/service/GameSaveStorage";
import type { GameEngineResourceFx } from "~/installed-game/service/GameEngineResourceFx";
import type { ProjectRepository } from "~/project-authoring/service/ProjectRepository";

/** Route execution borrows services; it never selects or disposes the renderer host. */
export interface RootContext {
	readonly rendererRuntime: Pick<
		ManagedRuntime.ManagedRuntime<
			| AtomRegistry
			| RendererLifecycle
			| CheatAvailabilityPreferences
			| EditorBoardGameResource
			| GameSaveStorage
			| GameEngineResourceFx
			| ProjectRepository,
			never
		>,
		"runSync" | "runPromise" | "runPromiseExit"
	>;
}
