import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import type { ProjectCommitPayloadSchema } from "~/project-authoring/schema/ProjectCommitPayloadSchema";
import * as Atom from "effect/reactivity/Atom";
import { isMatching, P } from "ts-pattern";

export namespace StudioProjectAtom {
	export interface State {
		readonly project: ProjectPayloadSchema.Type | undefined;
		readonly pendingCommits: ReadonlyMap<number, ProjectCommitPayloadSchema.Type>;
	}

	export type Command =
		| {
				readonly project: ProjectPayloadSchema.Type;
				readonly initialize?: true;
				readonly commit?: never;
				readonly replacement?: never;
		  }
		| {
				readonly commit: ProjectCommitPayloadSchema.Type;
				readonly project?: never;
				readonly replacement?: never;
		  }
		| {
				readonly replacement: ProjectPayloadSchema.Type;
				readonly commit?: never;
				readonly project?: never;
		  };
}

/** Projects the newest committed repository result into mounted Studio surfaces. */
export const StudioProjectAtom = Atom.family((projectId: string) => {
	const stateAtom = Atom.make<StudioProjectAtom.State>({
		project: undefined,
		pendingCommits: new Map(),
	});
	const applyPendingCommitsFn = (
		initial: ProjectPayloadSchema.Type,
		pendingCommits: Map<number, ProjectCommitPayloadSchema.Type>,
	) => {
		let project = initial;
		for (const [previousRevision, commit] of pendingCommits) {
			if (commit.revision <= project.revision) pendingCommits.delete(previousRevision);
		}
		while (true) {
			const commit = pendingCommits.get(project.revision);
			if (commit === undefined) return project;
			pendingCommits.delete(commit.previousRevision);
			project = {
				...project,
				...commit,
				resources: project.resources,
			};
		}
	};
	return Atom.writable(
		(get) => get(stateAtom).project,
		(context, command: StudioProjectAtom.Command) => {
			const state = context.get(stateAtom);
			if (
				isMatching(
					{
						replacement: P.not(undefined),
					},
					command,
				)
			) {
				if (command.replacement.projectId !== projectId) return;
				context.set(stateAtom, {
					project: command.replacement,
					pendingCommits: new Map(),
				});
				return;
			}
			const pendingCommits = new Map(state.pendingCommits);
			if (
				isMatching(
					{
						project: P.not(undefined),
					},
					command,
				)
			) {
				if (command.project.projectId !== projectId) return;
				// Cached loader data may only seed an absent projection, never replay over a later publication.
				if (command.initialize === true && state.project !== undefined) return;
				if (
					state.project !== undefined &&
					state.project.revision > command.project.revision
				)
					return;
				context.set(stateAtom, {
					project: applyPendingCommitsFn(command.project, pendingCommits),
					pendingCommits,
				});
				return;
			}
			if (command.commit.projectId !== projectId) return;
			if (state.project !== undefined && command.commit.revision <= state.project.revision)
				return;
			pendingCommits.set(command.commit.previousRevision, command.commit);
			context.set(stateAtom, {
				project:
					state.project === undefined
						? undefined
						: applyPendingCommitsFn(state.project, pendingCommits),
				pendingCommits,
			});
		},
	).pipe(Atom.withLabel(`StudioProject:${projectId}`), Atom.setIdleTTL(0));
});
