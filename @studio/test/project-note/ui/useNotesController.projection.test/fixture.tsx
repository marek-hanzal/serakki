import { RegistryContext, scheduleTask } from "@effect/atom-react";
import { Effect } from "effect";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, vi } from "vitest";

vi.mock("~studio/authoring-session/ui/useStudioProject", async () => {
	const { studioNotesTestProject } = await import(
		"~test/project-note/support/StudioNotesFixture"
	);
	return {
		useStudioProject: () => studioNotesTestProject,
	};
});

import { StudioUnsavedChangesOwnerAtom } from "~studio/authoring-session/atom/StudioUnsavedChangesOwnerAtom";
import { createStudioUnsavedChangesOwnerFx } from "~studio/authoring-session/fx/createStudioUnsavedChangesOwnerFx";
import type { NoteSchema } from "~studio/project-note/schema/NoteSchema";
import { useNotesController } from "~studio/project-note/ui/useNotesController";
import type { useProjectNotes } from "~studio/project-note/ui/useProjectNotes";
import { StudioEntryProvider } from "~studio/studio-entry/ui/StudioEntryProvider";

export const initialNote: NoteSchema.Type = {
	noteId: 20001,
	projectId: "project-one",
	content: "Initial note",
	itemUids: [
		101,
	],
	resourceUids: [
		402,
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
	const owner = Effect.runSync(createStudioUnsavedChangesOwnerFx());
	registry.set(StudioUnsavedChangesOwnerAtom, owner);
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
					<StudioEntryProvider value="/desktop/studio/$projectId">
						<Harness />
					</StudioEntryProvider>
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
vi.mock("~studio/authoring-shell/ui/useStudioFormNavigation", () => ({
	useStudioFormNavigation: () => ({
		canActFn: () => true,
	}),
}));
