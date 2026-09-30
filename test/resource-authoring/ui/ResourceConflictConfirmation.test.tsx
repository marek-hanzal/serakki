// @vitest-environment jsdom
import { act, type ComponentProps } from "react";
import { afterEach, expect, it, vi } from "vitest";

import type { EditorTextControl } from "~/editor-control/ui/EditorValueControls";
import { mountResourceFn } from "./ResourceDraftPublication.test/fixture";

const controls = vi.hoisted(() => {
	const state: {
		title?: ComponentProps<typeof EditorTextControl>;
	} = {};
	return state;
});
vi.mock("~/editor-control/ui/EditorValueControls", () => ({
	EditorTextControl: (props: ComponentProps<typeof EditorTextControl>) => {
		controls.title = props;
		return (
			<input
				value={props.value}
				readOnly
			/>
		);
	},
}));

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
let fixture: Awaited<ReturnType<typeof mountResourceFn>> | undefined;
afterEach(async () => {
	await fixture?.cleanupFn();
	fixture = undefined;
	controls.title = undefined;
});

const buttonFn = (host: HTMLElement, label: string) => {
	const button = Array.from(host.querySelectorAll<HTMLButtonElement>("button")).find(
		(candidate) => candidate.textContent === label,
	);
	if (button === undefined) throw new Error(`Missing ${label} button.`);
	return button;
};

it.each([
	"Cancel",
	"Save",
] as const)("settles conflict %s while the real form body stays locked", async (decision) => {
	fixture = await mountResourceFn("music");
	const title = controls.title;
	if (title === undefined) throw new Error("Missing title control.");
	await act(async () => title.onChangeFn("Local title"));
	await fixture.publishFn("Agent title");
	const headerSave = buttonFn(fixture.host, "Save");
	await act(async () => headerSave.click());
	const modal = fixture.host.querySelector<HTMLElement>('[data-ui="EditorDraftConflictDialog"]');
	if (modal === null) throw new Error("Missing conflict decision.");
	expect(headerSave.disabled).toBe(true);
	expect(fixture.host.querySelector("input")?.closest("fieldset:disabled[inert]")).not.toBeNull();
	expect(modal.closest("fieldset:disabled[inert]")).toBeNull();
	const decisionButton = buttonFn(modal, decision);
	expect(decisionButton.matches(":disabled")).toBe(false);
	await act(async () => decisionButton.click());
	expect(fixture.host.querySelector('[data-ui="EditorDraftConflictDialog"]')).toBeNull();
	if (decision === "Cancel") {
		expect(fixture.writeFn).not.toHaveBeenCalled();
		expect(controls.title?.value).toBe("Local title");
		expect(fixture.owner.getSnapshotFn().hasDirtySession).toBe(true);
		expect(headerSave.disabled).toBe(false);
	} else {
		expect(fixture.writeFn).toHaveBeenCalledExactlyOnceWith(
			expect.objectContaining({
				expectedRevision: 2,
				title: "Local title",
			}),
		);
		expect(fixture.owner.getSnapshotFn().hasDirtySession).toBe(false);
	}
});
