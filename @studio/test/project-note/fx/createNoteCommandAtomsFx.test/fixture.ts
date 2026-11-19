import { Effect, Layer } from "effect";
import * as Atom from "effect/reactivity/Atom";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { afterEach, expect, vi } from "vitest";
import { createNoteCommandAtomsFx } from "~studio/project-note/fx/createNoteCommandAtomsFx";
import { ProjectRepository } from "~studio/project-authoring/service/ProjectRepository";

import { StudioProjectHost } from "~studio/project-authoring/service/StudioProjectHost";
import { UnavailableStudioProjectRepository } from "~test/support/createTestRendererRuntime";
import type { NoteSchema } from "~studio/project-note/schema/NoteSchema";

export const note: NoteSchema.Type = {
	projectId: "project-one",
	noteId: 20001,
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

export const createFixtureFn = async (hostOverride?: StudioProjectHost.Service) => {
	let notes: ReadonlyArray<NoteSchema.Type> = [
		note,
	];
	const listFn = vi.fn<ProjectRepository.Service["listNotesFx"]>(() => Effect.succeed(notes));
	const createFn = vi.fn<ProjectRepository.Service["createNoteFx"]>(() =>
		Effect.sync(() => {
			const created = {
				...note,
				noteId: 20003,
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
	const host: StudioProjectHost.Service = {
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
				...UnavailableStudioProjectRepository,
				listNotesFx: listFn,
				createNoteFx: createFn,
			}),
			Layer.succeed(StudioProjectHost, hostOverride ?? host),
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
