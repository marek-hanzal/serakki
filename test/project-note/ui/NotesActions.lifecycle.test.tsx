import { createFixtureFn } from "~test/item-authoring/ui/ItemListView.shortcuts.test/fixture";
// @vitest-environment jsdom
import { act } from "react";
import { afterEach, expect, it, vi } from "vitest";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { EditorUnsavedChanges } from "~/authoring-session/service/EditorUnsavedChanges";
import { useEditorProject } from "~/authoring-session/ui/useEditorProject";
import { useNotesController } from "~/project-note/ui/useNotesController";
import type { useProjectNotes } from "~/project-note/ui/useProjectNotes";
import type { NoteSchema } from "~/project-note/schema/NoteSchema";
let fixture: Awaited<ReturnType<typeof createFixtureFn>> | undefined;
let current: useNotesController.Output | undefined;
const readFn = () => {
	if (!current) throw Error("Missing Notes");
	return current;
};
const runFn = vi.fn<useProjectNotes.Output["runFn"]>(async () => undefined);
const note: NoteSchema.Type = {
	projectId: "view-a",
	noteId: "note-one",
	content: "Canonical",
	itemUids: [
		"water",
	],
	resourceUids: [],
	createdAtMs: 1,
	updatedAtMs: 1,
};
const Probe = () => {
	const project = useEditorProject();
	const notes = [
		{
			...note,
			projectId: project.projectId,
		},
		{
			...note,
			noteId: "note-two",
			content: "Second canonical",
			projectId: project.projectId,
		},
	];
	current = useNotesController({
		collection: {
			loaded: true,
			loading: false,
			pending: false,
			notes,
			runFn,
			readFn: async () => notes,
		},
		notes,
		requiredCurrentItemUid: "water",
		defaultItemUids: [
			"water",
		],
		defaultResourceUids: [],
	});
	return null;
};
const mountFn = async () => {
	fixture = await createFixtureFn({
		initialPath: "/desktop/studio/view-a/editor/items/water/detail/notes",
		detailViewFn: () => <Probe />,
	});
	return {
		...fixture,
		unsaved: RendererRuntime.runSync(EditorUnsavedChanges),
	};
};
afterEach(async () => {
	await fixture?.closeFn();
	fixture = undefined;
	current = undefined;
	runFn.mockReset().mockResolvedValue(undefined);
});

it("blocks retained Notes create during Exit, while the Exit-owned Save still persists the draft", async () => {
	const f = await mountFn();
	await act(async () => readFn().setNewContentFn("Composer draft"));
	const old = readFn();
	await act(async () => {
		f.exitFn();
		old.createFn();
		old.setNewContentFn("Stale overwrite");
	});
	expect(runFn).not.toHaveBeenCalled();
	expect(readFn().newContent).toBe("Composer draft");
	await act(async () => f.unsaved.decideFn("save"));
	await act(async () => vi.waitFor(() => expect(f.isPendingFn()).toBe(false)));
	expect(runFn).toHaveBeenCalledExactlyOnceWith({
		action: "create",
		content: "Composer draft",
		itemUids: [
			"water",
		],
		resourceUids: [],
	});
	expect(f.leaveFn).toHaveBeenCalledOnce();
});

it("keeps an edit draft intact when retained Save/Delete/Unlink/Cancel callbacks fire inside Exit", async () => {
	const f = await mountFn();
	await act(async () => readFn().startEditFn(note));
	await act(async () => readFn().setEditContentFn("Edit draft"));
	const old = readFn();
	await act(async () => {
		f.exitFn();
		old.saveEditFn();
		old.removeFn(note);
		old.unlinkFn(note, "water");
		old.unlinkResourceFn(note, "asset");
		old.cancelEditFn();
		old.setEditContentFn("Stale overwrite");
	});
	expect(runFn).not.toHaveBeenCalled();
	expect(readFn().editingNoteId).toBe(note.noteId);
	expect(readFn().editContent).toBe("Edit draft");
	await act(async () => f.unsaved.decideFn("cancel"));
	await act(async () => {
		old.saveEditFn();
		old.cancelEditFn();
	});
	expect(runFn).not.toHaveBeenCalled();
	expect(readFn().editContent).toBe("Edit draft");
	await act(async () => readFn().saveEditFn());
	expect(runFn).toHaveBeenCalledOnce();
	expect(readFn().editingNoteId).toBeUndefined();
});

it("retires Notes callbacks during Refresh without letting them alter the next draft", async () => {
	const f = await mountFn();
	await act(async () => readFn().setNewContentFn("Old draft"));
	const old = readFn();
	const gate = Promise.withResolvers<void>();
	f.awaitIdleFn.mockImplementation(async () => {
		await gate.promise;
		return {
			type: "success",
			value: undefined,
		};
	});
	try {
		await act(async () => {
			f.refreshFn();
			old.createFn();
			old.removeFn(note);
			old.startEditFn(note);
		});
		await vi.waitFor(() => expect(f.awaitIdleFn).toHaveBeenCalled());
		expect(runFn).not.toHaveBeenCalled();
		expect(readFn().newContent).toBe("Old draft");
	} finally {
		await act(async () => gate.resolve());
	}
	await act(async () => vi.waitFor(() => expect(f.isPendingFn()).toBe(false)));
	await act(async () => readFn().setNewContentFn("New draft"));
	await act(async () => {
		old.createFn();
		old.setNewContentFn("Retired draft");
		old.startEditFn(note);
	});
	expect(runFn).not.toHaveBeenCalled();
	expect(readFn().newContent).toBe("New draft");
	expect(readFn().editingNoteId).toBeUndefined();
	await act(async () => readFn().createFn());
	expect(runFn).toHaveBeenCalledOnce();
});

it("does not let edit A callbacks borrow the reopened edit B draft session", async () => {
	await mountFn();
	const second = {
		...note,
		noteId: "note-two",
		content: "Second canonical",
	};
	await act(async () => readFn().startEditFn(note));
	await act(async () => readFn().setEditContentFn("A draft"));
	const old = readFn();
	await act(async () => old.cancelEditFn());
	await act(async () => readFn().startEditFn(second));
	await act(async () => readFn().setEditContentFn("B draft"));
	await act(async () => {
		old.setEditContentFn("Stale A");
		old.saveEditFn();
		old.cancelEditFn();
	});
	expect(runFn).not.toHaveBeenCalled();
	expect(readFn().editingNoteId).toBe(second.noteId);
	expect(readFn().editContent).toBe("B draft");
});
