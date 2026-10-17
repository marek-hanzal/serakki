import { Effect, Fiber, Option } from "effect";
import * as Atom from "effect/reactivity/Atom";
import * as AsyncResult from "effect/reactivity/AsyncResult";

import { SerakkiBuild } from "~/application-build/constant/SerakkiBuild";
import { RendererCommandRuntime } from "~/application-runtime/atom/RendererCommandRuntime";
import type { ProjectCandidateSchema } from "~/project-authoring/schema/ProjectCandidateSchema";
import { ProjectRepository } from "~/project-authoring/service/ProjectRepository";

export namespace ProjectCatalogAtom {
	export interface Snapshot {
		readonly projects: ReadonlyArray<ProjectCandidateSchema.Type>;
		readonly acknowledgedRemovals: object;
	}

	export type Input =
		| {
				readonly action: "refresh";
		  }
		| {
				readonly action: "delete-project";
				readonly projectId: string;
		  }
		| {
				readonly action: "dismiss-invalid-project";
				readonly root: string;
		  };
}

const emptyRemovals: {
	readonly identity: object;
	readonly deletedProjectIds: ReadonlySet<string>;
	readonly dismissedProjectRoots: ReadonlySet<string>;
} = {
	identity: {},
	deletedProjectIds: new Set(),
	dismissedProjectRoots: new Set(),
};
const RemovalIntentsAtom = Atom.make(emptyRemovals).pipe(Atom.keepAlive);
const ReadRequestAtom = Atom.make<object>({}).pipe(Atom.keepAlive);

const ReadAtom = RendererCommandRuntime.atom((get) => {
	get(ReadRequestAtom);
	const removals = get.once(RemovalIntentsAtom);
	return Effect.gen(function* () {
		const projects =
			SerakkiBuild.mode === "mini"
				? []
				: yield* Effect.flatMap(
						ProjectRepository,
						(repository) => repository.listProjectsFx,
					);
		return {
			projects,
			acknowledgedRemovals: removals.identity,
		} satisfies ProjectCatalogAtom.Snapshot;
	}).pipe(
		Effect.onExit(() => Effect.yieldNow),
		// The child owns its yield; a synchronous registry read cannot flush admission away.
		Effect.forkChild({
			startImmediately: true,
		}),
		Effect.flatMap(Fiber.join),
	);
}).pipe(Atom.keepAlive);

/**
 * Only a published native read can acknowledge its captured removal intents.
 * Retired reads cannot clear newer intent; failed reloads retain the last list and tombstones.
 */
export const ProjectCatalogRemovalsAtom = Atom.make((get) => {
	const removals = get(RemovalIntentsAtom);
	const snapshot = Option.getOrUndefined(AsyncResult.value(get(ReadAtom)));
	return snapshot?.acknowledgedRemovals === removals.identity ? emptyRemovals : removals;
}).pipe(Atom.keepAlive);

/** Shared repository projection; route entry and accepted mutations explicitly request a fresh read. */
export const ProjectCatalogAtom = Atom.writable(
	(get) => get(ReadAtom),
	(context, input: ProjectCatalogAtom.Input) => {
		if (input.action === "refresh") {
			context.set(ReadRequestAtom, {});
			return;
		}
		const removals = context.get(ProjectCatalogRemovalsAtom);
		context.set(RemovalIntentsAtom, {
			identity: {},
			deletedProjectIds:
				input.action === "delete-project"
					? new Set(removals.deletedProjectIds).add(input.projectId)
					: removals.deletedProjectIds,
			dismissedProjectRoots:
				input.action === "dismiss-invalid-project"
					? new Set(removals.dismissedProjectRoots).add(input.root)
					: removals.dismissedProjectRoots,
		});
	},
).pipe(Atom.keepAlive);
