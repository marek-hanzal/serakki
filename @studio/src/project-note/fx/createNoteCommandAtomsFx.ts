import { match } from "ts-pattern";
import { Effect, Option } from "effect";
import * as AsyncResult from "effect/reactivity/AsyncResult";
import * as Atom from "effect/reactivity/Atom";
import type { RendererCommandRuntime } from "~/application-runtime/atom/RendererCommandRuntime";

import { ProjectRepository } from "~studio/project-authoring/service/ProjectRepository";
import { StudioProjectHost } from "~studio/project-authoring/service/StudioProjectHost";
import { StudioProjectAtom } from "~studio/authoring-session/atom/StudioProjectAtom";
import { StudioProjectReplacementEpochAtom } from "~studio/authoring-session/atom/StudioProjectReplacementEpochAtom";
import type { NoteSchema } from "~studio/project-note/schema/NoteSchema";

export namespace createNoteCommandAtomsFx {
	export type Command =
		| {
				readonly action: "load";
		  }
		| {
				readonly action: "create";
				readonly content: string;
				readonly itemUids: number[];
				readonly resourceUids: number[];
		  }
		| {
				readonly action: "update";
				readonly content: string;
				readonly itemUids: number[];
				readonly resourceUids: number[];
				readonly expectedUpdatedAtMs: number;
				readonly noteId: number;
		  }
		| {
				readonly action: "delete";
				readonly expectedUpdatedAtMs: number;
				readonly noteId: number;
		  };
}

/** Creates one mounted Atom-owned notes stream and command lifecycle per project. */
export const createNoteCommandAtomsFx = Effect.fn("createStudioNotesCommandAtomsFx")(
	(runtime: RendererCommandRuntime.Commands<ProjectRepository>) =>
		Effect.sync(() => {
			const streamFn = Atom.family((projectId: string) =>
				Atom.make<ReadonlyArray<NoteSchema.Type> | undefined>(undefined).pipe(
					Atom.withLabel(`StudioNotesStream:${projectId}`),
					Atom.setIdleTTL(0),
				),
			);
			// Background refresh has its own result so it cannot settle or erase a write.
			const refreshFn = Atom.family((projectId: string) =>
				runtime
					.fn(() =>
						Effect.gen(function* () {
							const repository = yield* ProjectRepository;
							const before = yield* Atom.get(streamFn(projectId));
							const notes = yield* repository.listNotesFx(projectId);
							// A read begun before an accepted write cannot overwrite its publication.
							yield* Atom.update(streamFn(projectId), (current) =>
								current === before ? notes : current,
							);
							return notes;
						}),
					)
					.pipe(Atom.withLabel(`StudioNotesRefresh:${projectId}`), Atom.setIdleTTL(0)),
			);
			const commandFn = Atom.family((projectId: string) => {
				const projectStream = streamFn(projectId);
				return runtime
					.fn(
						(
							input: Exclude<
								createNoteCommandAtomsFx.Command,
								{
									readonly action: "load";
								}
							>,
						) =>
							Effect.gen(function* () {
								const repository = yield* ProjectRepository;
								return yield* match(input)
									.with(
										{
											action: "create",
										},
										(input) => {
											return repository
												.createNoteFx({
													projectId,
													content: input.content,
													itemUids: input.itemUids,
													resourceUids: input.resourceUids,
												})
												.pipe(
													Effect.flatMap((created) =>
														Atom.update(projectStream, (notes) => [
															created,
															...(notes ?? []),
														]),
													),
												);
										},
									)
									.with(
										{
											action: "update",
										},
										(input) => {
											return repository
												.updateNoteFx({
													projectId,
													noteId: input.noteId,
													content: input.content,
													itemUids: input.itemUids,
													resourceUids: input.resourceUids,
													expectedUpdatedAtMs: input.expectedUpdatedAtMs,
												})
												.pipe(
													Effect.flatMap((updated) =>
														Atom.update(projectStream, (notes) => [
															updated,
															...(notes ?? []).filter(
																(note) =>
																	note.noteId !== updated.noteId,
															),
														]),
													),
												);
										},
									)
									.with(
										{
											action: "delete",
										},
										(input) => {
											return repository
												.deleteNoteFx({
													projectId,
													noteId: input.noteId,
													expectedUpdatedAtMs: input.expectedUpdatedAtMs,
												})
												.pipe(
													Effect.andThen(
														Atom.update(projectStream, (notes) =>
															(notes ?? []).filter(
																(note) =>
																	note.noteId !== input.noteId,
															),
														),
													),
												);
										},
									)
									.exhaustive();
							}),
					)
					.pipe(Atom.withLabel(`StudioNotesCommand:${projectId}`), Atom.setIdleTTL(0));
			});
			const lifecycleFn = Atom.family((projectId: string) =>
				runtime
					.atom((get) =>
						Effect.gen(function* () {
							const command = commandFn(projectId);
							const refresh = refreshFn(projectId);
							get.mount(streamFn(projectId));
							let active = false;
							let requested = true;
							get.addFinalizer(() => {
								active = false;
							});
							const drainFn = () => {
								if (
									!active ||
									!requested ||
									get.once(command).waiting ||
									get.once(refresh).waiting
								)
									return;
								requested = false;
								get.set(refresh, undefined);
							};
							const requestFn = () => {
								requested = true;
								drainFn();
							};
							// One queue survives individual consumers; a write always settles before its queued refresh.
							get.subscribe(command, drainFn, {
								immediate: true,
							});
							get.subscribe(refresh, drainFn, {
								immediate: true,
							});
							get.subscribe(
								Atom.map(
									StudioProjectAtom(projectId),
									(project) => project?.revision,
								),
								requestFn,
								{
									immediate: true,
								},
							);
							get.subscribe(StudioProjectReplacementEpochAtom(projectId), requestFn, {
								immediate: true,
							});
							const subscribeFx = Option.getOrUndefined(
								yield* Effect.serviceOption(StudioProjectHost),
							)?.subscribeProjectChangesFx;
							if (subscribeFx !== undefined)
								yield* subscribeFx((changedProjectId) => {
									if (changedProjectId === projectId) requestFn();
								}, projectId);
							// Subscribe before the first read so a mount-time invalidation cannot be lost.
							active = true;
							drainFn();
						}),
					)
					.pipe(Atom.withLabel(`StudioNotesLifecycle:${projectId}`), Atom.setIdleTTL(0)),
			);
			const loadFn = Atom.family((projectId: string) =>
				runtime
					.fn((_input: void, get) =>
						Effect.gen(function* () {
							get.set(commandFn(projectId), Atom.Reset);
							const lifecycle = lifecycleFn(projectId);
							const refresh = refreshFn(projectId);
							const state = get(lifecycle);
							if (!AsyncResult.isSuccess(state)) {
								if (AsyncResult.isFailure(state)) get.refresh(lifecycle);
								yield* get.result(lifecycle, {
									suspendOnWaiting: true,
								});
								// A recovered subscription seeds its read; join it instead of starting a second one.
								yield* get.result(refresh, {
									suspendOnWaiting: true,
								});
							} else yield* get.setResult(refresh, undefined);
						}),
					)
					.pipe(Atom.withLabel(`StudioNotesLoad:${projectId}`), Atom.setIdleTTL(0)),
			);
			return {
				commandFn,
				refreshFn,
				streamFn,
				lifecycleFn,
				loadFn,
			};
		}),
);
