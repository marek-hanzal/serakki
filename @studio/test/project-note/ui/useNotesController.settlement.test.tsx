// @vitest-environment jsdom

import { RegistryContext, scheduleTask } from "@effect/atom-react";
import { Effect } from "effect";
import * as AtomRegistry from "effect/reactivity/AtomRegistry";
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";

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
import { useNotesController } from "~studio/project-note/ui/useNotesController";
import type { useProjectNotes } from "~studio/project-note/ui/useProjectNotes";
import type { NoteSchema } from "~studio/project-note/schema/NoteSchema";
import { StudioEntryProvider } from "~studio/studio-entry/ui/StudioEntryProvider";

const cleanups: Array<() => Promise<void>> = [];
afterEach(async () => {
	for (const cleanupFn of cleanups.splice(0)) await cleanupFn();
	vi.unstubAllGlobals();
});

it.each([
	"create",
	"edit",
] as const)(
	"does not let an old Notes %s completion clear a draft opened after hard discard",
	async (mode) => {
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
		const note: NoteSchema.Type = {
			noteId: 20001,
			projectId: "project-one",
			content: "Canonical",
			itemUids: [],
			resourceUids: [],
			createdAtMs: 1,
			updatedAtMs: 1,
		};
		let releaseFn: () => void = () => undefined;
		const runFn = vi.fn(
			() =>
				new Promise<void>((resolveFn) => {
					releaseFn = resolveFn;
				}),
		);
		let pending = false;
		let controller: useNotesController.Output | undefined;
		const Harness = () => {
			const collection: useProjectNotes.Output = {
				loaded: true,
				loading: false,
				pending,
				notes: [
					note,
				],
				runFn,
				readFn: async () => [
					note,
				],
			};
			controller = useNotesController({
				collection,
				notes: collection.notes,
				defaultItemUids: [],
				defaultResourceUids: [],
			});
			return null;
		};
		const readControllerFn = () => {
			if (controller === undefined) throw new Error("Missing Notes controller.");
			return controller;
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
		const editFn = async (content: string) => {
			if (mode === "edit") await act(async () => readControllerFn().startEditFn(note));
			await act(async () => {
				if (mode === "edit") readControllerFn().setEditContentFn(content);
				else readControllerFn().setNewContentFn(content);
			});
		};
		await renderFn();
		await editFn("Old pending draft");
		await act(async () => {
			if (mode === "edit") readControllerFn().saveEditFn();
			else readControllerFn().createFn();
		});
		expect(runFn).toHaveBeenCalledTimes(1);
		pending = true;
		await renderFn();
		await act(async () => owner.discardAllFn());
		expect(owner.getSnapshotFn().hasDirtySession).toBe(false);
		// Hard replacement resets pending command UI; the retired write can still settle later.
		pending = false;
		await renderFn();
		await editFn("New retained draft");
		await act(async () => releaseFn());
		expect(
			mode === "edit" ? readControllerFn().editContent : readControllerFn().newContent,
		).toBe("New retained draft");
		expect(owner.getSnapshotFn().hasDirtySession).toBe(true);
		if (mode === "edit") expect(readControllerFn().editingNoteId).toBe(note.noteId);
	},
);

// Routed action admission is covered by the lifecycle suite; this fixture owns draft/settlement behavior.
vi.mock("~studio/authoring-shell/ui/useStudioFormNavigation", () => ({
	useStudioFormNavigation: () => ({
		canActFn: () => true,
	}),
}));
