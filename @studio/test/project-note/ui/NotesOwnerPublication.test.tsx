// @vitest-environment jsdom

import { act } from "react";
import { afterEach, expect, it, vi } from "vitest";

vi.mock("~studio/project-note/atom/NoteCommandAtoms", async () => {
	const { StudioNotesTestCommandAtoms } = await import(
		"~test/project-note/support/StudioNotesFixture"
	);
	return {
		NoteCommandAtoms: StudioNotesTestCommandAtoms,
	};
});
vi.mock("~studio/authoring-session/ui/useResourceUrl", () => ({
	useResourceUrl: () => undefined,
}));
vi.mock("motion/react", async () => import("~test/project-note/support/motionReactMock"));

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
			mounted.host.querySelector<HTMLButtonElement>('[data-ui="StudioNoteEdit"]')!.click(),
		);
		const editField = mounted.host.querySelector<HTMLTextAreaElement>(
			'[data-ui="StudioNoteEditCard"] textarea',
		)!;
		const composerField = mounted.host.querySelector<HTMLTextAreaElement>(
			'[data-ui="StudioNotesComposer"] textarea',
		)!;
		await changeFn(editField, "Unsaved edit");
		await changeFn(composerField, "Unsaved composer");
		await mounted.deleteOwnerFn();
		expect(mounted.host.querySelector('[data-ui="StudioNoteEditCard"] textarea')).toBe(
			editField,
		);
		expect(mounted.host.querySelector('[data-ui="StudioNotesComposer"] textarea')).toBe(
			composerField,
		);
		expect(editField.value).toBe("Unsaved edit");
		expect(composerField.value).toBe("Unsaved composer");
		expect(mounted.host.querySelector('[data-ui="StudioDraftUnavailable"]')).not.toBeNull();
		expect(mounted.host.querySelector('[data-ui="StudioNoteUnavailable"]')).not.toBeNull();
		expect(mounted.owner.getSnapshotFn().hasDirtySession).toBe(true);
		await act(async () => {
			void mounted.router.navigate({
				to: "/studio/$projectId/items/list",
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
