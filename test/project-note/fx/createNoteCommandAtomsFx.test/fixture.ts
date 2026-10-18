import { Effect, Layer } from "effect";
import * as Atom from "effect/reactivity/Atom";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { afterEach, expect, vi } from "vitest";
import { createNoteCommandAtomsFx } from "~/project-note/fx/createNoteCommandAtomsFx";
import { ProjectRepository } from "~/project-authoring/service/ProjectRepository";
import type { ProjectRepositoryService } from "~/project-authoring/service/ProjectRepository";
import { EditorProjectHost } from "~/project-authoring/service/EditorProjectHost";
import { UnavailableEditorProjectRepository } from "~test/support/createTestRendererRuntime";
import type { NoteSchema } from "~/project-note/schema/NoteSchema";

export const note: NoteSchema.Type = {
	projectId: "project-one",
	noteId: "note-one",
	content: "Original",
	itemUids: [],
	resourceUids: [],
	createdAtMs: 1,
	updatedAtMs: 1,
};

const registries: AtomRegistry.AtomRegistry[] = [];
afterEach(() => {
	for (const registry of registries.splice(0)) registry.dispose();
});

export const createFixtureFn = async (hostOverride?: EditorProjectHost.Service) => {
	let notes: ReadonlyArray<NoteSchema.Type> = [
		note,
	];
	const listFn = vi.fn<ProjectRepositoryService["listNotesFx"]>(() => Effect.succeed(notes));
	const createFn = vi.fn<ProjectRepositoryService["createNoteFx"]>(() =>
		Effect.sync(() => {
			const created = {
				...note,
				noteId: "created",
				content: "Accepted",
				updatedAtMs: 2,
			};
			notes = [
				created,
				...notes,
			];
			return created;
		}),
	);
	const listeners = new Set<(projectId: string) => void>();
	const subscriptions: Array<string | undefined> = [];
	const host: EditorProjectHost.Service = {
		subscribeProjectChangesFx: (listenerFn, projectId) =>
			Effect.acquireRelease(
				Effect.sync(() => {
					subscriptions.push(projectId);
					listeners.add(listenerFn);
				}),
				() => Effect.sync(() => listeners.delete(listenerFn)),
			).pipe(Effect.asVoid),
	};
	const runtime = Atom.runtime(
		Layer.mergeAll(
			Layer.succeed(ProjectRepository, {
				...UnavailableEditorProjectRepository,
				listNotesFx: listFn,
				createNoteFx: createFn,
			}),
			Layer.succeed(EditorProjectHost, hostOverride ?? host),
		),
	);
	const atoms = Effect.runSync(createNoteCommandAtomsFx(runtime));
	const registry = AtomRegistry.make();
	registries.push(registry);
	const lifecycle = atoms.lifecycleFn(note.projectId);
	const refresh = atoms.refreshFn(note.projectId);
	const command = atoms.commandFn(note.projectId);
	const stream = atoms.streamFn(note.projectId);
	const releaseFn = registry.mount(lifecycle);
	await vi.waitFor(() => expect(registry.get(stream)).toBeDefined());
	return {
		registry,
		atoms,
		lifecycle,
		refresh,
		command,
		stream,
		listFn,
		createFn,
		listeners,
		subscriptions,
		releaseFn,
		publishFn: (next: ReadonlyArray<NoteSchema.Type>) => {
			notes = next;
		},
		emitFn: (projectId = note.projectId) => {
			for (const listenerFn of listeners) listenerFn(projectId);
		},
	};
};
