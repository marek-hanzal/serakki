import { match } from "ts-pattern";
import { Effect } from "effect";
import * as Atom from "effect/reactivity/Atom";
import type { RendererCommandRuntime } from "~/application-runtime/atom/RendererCommandRuntime";

import { ProjectRepository } from "~/project-authoring/service/ProjectRepository";
import type { NoteSchema } from "~/project-note/schema/NoteSchema";

export namespace createNoteCommandAtomsFx {
	export type Command =
		| {
				readonly action: "load";
		  }
		| {
				readonly action: "create";
				readonly content: string;
				readonly itemUids: string[];
				readonly resourceUids: string[];
		  }
		| {
				readonly action: "update";
				readonly content: string;
				readonly itemUids: string[];
				readonly resourceUids: string[];
				readonly expectedUpdatedAtMs: number;
				readonly noteId: string;
		  }
		| {
				readonly action: "delete";
				readonly expectedUpdatedAtMs: number;
				readonly noteId: string;
		  };
}

/** Creates one mounted Atom-owned notes stream and command lifecycle per project. */
export const createNoteCommandAtomsFx = Effect.fn("createEditorNotesCommandAtomsFx")(
	(runtime: RendererCommandRuntime.Commands<ProjectRepository>) =>
		Effect.sync(() => {
			const streamFn = Atom.family((projectId: string) =>
				Atom.make<ReadonlyArray<NoteSchema.Type> | undefined>(undefined).pipe(
					Atom.withLabel(`EditorNotesStream:${projectId}`),
					Atom.setIdleTTL(0),
				),
			);
			// Background refresh has its own result so it cannot settle or erase a write.
			const refreshFn = Atom.family((projectId: string) =>
				runtime
					.fn(() =>
						Effect.gen(function* () {
							const repository = yield* ProjectRepository;
							const notes = yield* repository.listNotesFx(projectId);
							yield* Atom.set(streamFn(projectId), notes);
							return notes;
						}),
					)
					.pipe(Atom.withLabel(`EditorNotesRefresh:${projectId}`), Atom.setIdleTTL(0)),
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
					.pipe(Atom.withLabel(`EditorNotesCommand:${projectId}`), Atom.setIdleTTL(0));
			});
			return {
				commandFn,
				refreshFn,
				streamFn,
			};
		}),
);
