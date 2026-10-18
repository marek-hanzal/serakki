// @vitest-environment jsdom

import { act } from "react";
import { afterEach, expect, it, vi } from "vitest";

// This fixture owns draft retention; actual-Shell shortcut admission has its own regression suite.
vi.mock("~/authoring-shell/ui/EditorShell", () => ({
	useEditorShellNavigation: () => ({
		enabled: false,
		canNavigateFn: () => false,
	}),
}));

vi.mock("~/project-note/atom/NoteCommandAtoms", async () => {
	const { EditorNotesTestCommandAtoms } = await import(
		"~test/project-note/support/EditorNotesFixture"
	);
	return {
		NoteCommandAtoms: EditorNotesTestCommandAtoms,
	};
});
vi.mock("~/authoring-session/ui/ResourceUrlSession", () => ({
	useResourceUrl: () => undefined,
}));
vi.mock("motion/react", async () => import("~test/ui/support/motionReactMock"));

import { mountNotesFn } from "./NotesOwnerPublication.test/fixture";

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
let fixture: Awaited<ReturnType<typeof mountNotesFn>> | undefined;
afterEach(async () => {
	await fixture?.cleanupFn();
	fixture = undefined;
});

const changeFn = async (field: HTMLTextAreaElement, content: string) =>
	act(async () => {
		Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value")!.set!.call(
			field,
			content,
		);
		field.dispatchEvent(
			new Event("input", {
				bubbles: true,
			}),
		);
	});

it.each([
	"item",
	"artwork",
	"image",
] as const)(
	"keeps the real %s Notes parent and both dirty drafts mounted after external owner deletion",
	async (scope) => {
		fixture = await mountNotesFn(scope);
		const mounted = fixture;
		await act(async () =>
			mounted.host.querySelector<HTMLButtonElement>('[data-ui="EditorNoteEdit"]')!.click(),
		);
		const editField = mounted.host.querySelector<HTMLTextAreaElement>(
			'[data-ui="EditorNote"] textarea',
		)!;
		const composerField = mounted.host.querySelector<HTMLTextAreaElement>(
			'[data-ui="EditorNotesComposer"] textarea',
		)!;
		await changeFn(editField, "Unsaved edit");
		await changeFn(composerField, "Unsaved composer");
		await mounted.deleteOwnerFn();
		expect(mounted.host.querySelector('[data-ui="EditorNote"] textarea')).toBe(editField);
		expect(mounted.host.querySelector('[data-ui="EditorNotesComposer"] textarea')).toBe(
			composerField,
		);
		expect(editField.value).toBe("Unsaved edit");
		expect(composerField.value).toBe("Unsaved composer");
		expect(mounted.host.querySelector('[data-ui="EditorDraftUnavailable"]')).not.toBeNull();
		expect(mounted.host.querySelector('[data-ui="EditorNoteUnavailable"]')).not.toBeNull();
		expect(mounted.owner.getSnapshotFn().hasDirtySession).toBe(true);
		await act(async () => {
			void mounted.router.navigate({
				to: "/desktop/studio/$projectId/editor/items/list",
				params: {
					projectId: "project-one",
				},
			});
		});
		expect(mounted.owner.getSnapshotFn()).toMatchObject({
			promptOpen: true,
			canSave: false,
		});
		expect(mounted.router.state.location.pathname).toBe(mounted.path);
		await act(async () => mounted.owner.decideFn("cancel"));
		expect(mounted.router.state.location.pathname).toBe(mounted.path);
		expect(editField.value).toBe("Unsaved edit");
		expect(composerField.value).toBe("Unsaved composer");
	},
);
