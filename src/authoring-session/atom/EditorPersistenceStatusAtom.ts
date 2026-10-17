import { Effect } from "effect";
import * as Atom from "effect/reactivity/Atom";

import { RendererCommandRuntime } from "~/application-runtime/atom/RendererCommandRuntime";
import { ProjectRepository } from "~/project-authoring/service/ProjectRepository";

/** Polls only the repository's in-memory status while this exact project is mounted. */
export const EditorPersistenceStatusAtom = Atom.family((projectId: string) =>
	RendererCommandRuntime.atom(
		Effect.gen(function* () {
			const repository = yield* ProjectRepository;
			return yield* repository.readPersistenceStatusFx?.(projectId) ?? Effect.succeed(null);
		}),
	).pipe(Atom.withRefresh(1000), Atom.setIdleTTL(0)),
);
