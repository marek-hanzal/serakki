// @vitest-environment jsdom
import { act, type ComponentProps } from "react";
import { afterEach, expect, it, vi } from "vitest";

import type { StudioTextControl } from "~studio/studio-control/ui/StudioTextControl";
import { mountResourceFn } from "./StudioResourceEdit.lifecycle.test/fixture";

const controls = vi.hoisted(() => {
	const state: {
		title?: ComponentProps<typeof StudioTextControl>;
	} = {};
	return state;
});
vi.mock("~studio/studio-control/ui/StudioTextControl", () => ({
	StudioTextControl: (props: ComponentProps<typeof StudioTextControl>) => {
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

it("keeps conflict Save usable outside the locked native form body", async () => {
	fixture = await mountResourceFn();
	const title = controls.title;
	if (title === undefined) throw new Error("Missing title control.");
	await act(async () => title.onChangeFn("Local title"));
	await fixture.publishFn("Agent title");
	const headerSave = buttonFn(fixture.host, "Save");
	await act(async () => headerSave.click());
	const modal = document.querySelector<HTMLElement>('[data-ui="StudioDraftConflictDialog"]');
	if (modal === null) throw new Error("Missing conflict decision.");
	expect(headerSave.disabled).toBe(true);
	expect(fixture.host.querySelector("input")?.closest("fieldset:disabled[inert]")).not.toBeNull();
	expect(modal.closest("fieldset:disabled[inert]")).toBeNull();
	const decisionButton = buttonFn(modal, "Save");
	expect(decisionButton.matches(":disabled")).toBe(false);
	await act(async () => decisionButton.click());
	expect(document.querySelector('[data-ui="StudioDraftConflictDialog"]')).toBeNull();
	expect(fixture.writeFn).toHaveBeenCalledExactlyOnceWith(
		expect.objectContaining({
			expectedRevision: 2,
			title: "Local title",
		}),
	);
	expect(fixture.owner.getSnapshotFn().hasDirtySession).toBe(false);
});

it("projects the accepted normalized title and a later publication while its return navigation waits", async () => {
	fixture = await mountResourceFn();
	const f = fixture;
	const navigation = Promise.withResolvers<void>();
	const commit = vi
		.spyOn(f.router, "commitLocation")
		.mockImplementation(() => navigation.promise);
	await act(async () => controls.title?.onChangeFn("  Accepted title  "));
	try {
		await act(async () => {
			buttonFn(f.host, "Save").click();
			await vi.waitFor(() => expect(commit).toHaveBeenCalledOnce());
		});
		expect(controls.title?.value).toBe("Accepted title");
		expect(f.owner.getSnapshotFn().hasDirtySession).toBe(false);
		await f.publishFn("Publication after accepted save");
		expect(controls.title?.value).toBe("Publication after accepted save");
		expect(f.owner.getSnapshotFn().hasDirtySession).toBe(false);
	} finally {
		navigation.resolve();
	}
});
