import { RegistryContext, scheduleTask } from "@effect/atom-react";
import { Effect } from "effect";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, vi } from "vitest";

vi.mock("~/authoring-session/ui/useEditorProject", async () => {
	const { editorNotesTestProject } = await import(
		"~test/project-note/support/EditorNotesFixture"
	);
	return {
		useEditorProject: () => editorNotesTestProject,
	};
});

import { EditorUnsavedChangesOwnerAtom } from "~/authoring-session/atom/EditorUnsavedChangesOwnerAtom";
import { createEditorUnsavedChangesOwnerFx } from "~/authoring-session/fx/createEditorUnsavedChangesOwnerFx";
import type { NoteSchema } from "~/project-note/schema/NoteSchema";
import { useNotesController } from "~/project-note/ui/useNotesController";
import type { useProjectNotes } from "~/project-note/ui/useProjectNotes";

export const initialNote: NoteSchema.Type = {
	noteId: "note-one",
	projectId: "project-one",
	content: "Initial note",
	itemUids: [
		"water",
	],
	resourceUids: [
		"asset-water",
	],
	createdAtMs: 1,
	updatedAtMs: 1,
};

const cleanups: Array<() => Promise<void>> = [];
afterEach(async () => {
	for (const cleanupFn of cleanups.splice(0)) await cleanupFn();
	vi.unstubAllGlobals();
});

export const createFixtureFn = async (note: NoteSchema.Type = initialNote) => {
	vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
	const registry = AtomRegistry.make({
		scheduleTask,
	});
	const owner = Effect.runSync(createEditorUnsavedChangesOwnerFx());
	registry.set(EditorUnsavedChangesOwnerAtom, owner);
	const host = document.createElement("div");
	const root = createRoot(host);
	cleanups.push(async () => {
		await act(async () => root.unmount());
		registry.dispose();
	});
	const runFn = vi.fn<useProjectNotes.Output["runFn"]>(async () => undefined);
	const state = {
		notes: [
			note,
		],
		pending: false,
		scoped: true,
	};
	let controller: useNotesController.Output | undefined;
	const Harness = () => {
		controller = useNotesController({
			collection: {
				notes: state.notes,
				pending: state.pending,
				loaded: true,
				loading: false,
				runFn,
				readFn: async () => state.notes,
			},
			notes: state.scoped ? state.notes : [],
			defaultItemUids: [],
			defaultResourceUids: [],
		});
		return null;
	};
	const renderFn = () =>
		act(async () =>
			root.render(
				<RegistryContext.Provider value={registry}>
					<Harness />
				</RegistryContext.Provider>,
			),
		);
	const readFn = () => {
		if (controller === undefined) throw new Error("Missing Notes controller.");
		return controller;
	};
	await renderFn();
	await act(async () => readFn().startEditFn(note));
	return {
		state,
		owner,
		runFn,
		readFn,
		renderFn,
	};
};

// Routed action admission is covered by the lifecycle suite; this fixture owns draft/settlement behavior.
vi.mock("~/authoring-shell/ui/useEditorFormNavigation", () => ({
	useEditorFormNavigation: () => ({
		canActFn: () => true,
	}),
}));
