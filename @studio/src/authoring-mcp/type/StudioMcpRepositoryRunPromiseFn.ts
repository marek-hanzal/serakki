import type { Effect } from "effect";
import type { ProjectRepository } from "~studio/project-authoring/service/ProjectRepository";

/** Runs a tool callback with the listener repository; only a passed signal makes it cancellable. */
export type StudioMcpRepositoryRunPromiseFn = <Value, Error>(
	effect: Effect.Effect<Value, Error, ProjectRepository>,
	signal?: AbortSignal,
) => Promise<Value>;
