// @vitest-environment jsdom
import { act } from "react";
import { expect, it, vi } from "vitest";
import { mountProjectFormFn } from "./ProjectFormCommands.lifecycle.test/fixture";

it("focuses the requested avatar after validation without opening a picker or changing its draft", async () => {
	const f = await mountProjectFormFn({
		initialAvatarIndex: 2,
	});
	try {
		const slot = f.host.querySelector(
			'[data-ui="EditorProjectAvatarSelect"][data-avatar-slot="avatar-03"]',
		);
		expect(slot).not.toBeNull();
		expect(document.activeElement).toBe(slot);
		expect(f.readFn().controller.form.state.values.avatars["avatar-03"]).toBe("");
	} finally {
		await f.unmountFn();
	}
});

it("returns focus only after its request closes in the same editable project visit", async () => {
	const f = await mountProjectFormFn();
	try {
		const first = await f.openAvatarFn();
		await act(async () => first.onCloseFn());
		expect(first.canRestoreFocusFn?.() ?? true).toBe(true);
		const second = await f.openAvatarFn("avatar-02");
		expect(first.canRestoreFocusFn?.() ?? true).toBe(false);
		await act(async () => second.onCloseFn());
		expect(second.canRestoreFocusFn?.() ?? true).toBe(true);
		await act(async () =>
			f.replaceProjectFn({
				...f.project,
				revision: f.project.revision + 1,
			}),
		);
		expect(second.canRestoreFocusFn?.() ?? true).toBe(false);
		const fresh = await f.openAvatarFn();
		await act(async () => fresh.onCloseFn());
		expect(fresh.canRestoreFocusFn?.() ?? true).toBe(true);
		await act(async () =>
			f.router.navigate({
				href: "/desktop/studio/project-one/project/form/board",
			}),
		);
		expect(fresh.canRestoreFocusFn?.() ?? true).toBe(false);
	} finally {
		await f.unmountFn();
	}
});

it("consumes an accepted avatar choice before the native draft notifies a reentrant subscriber", async () => {
	const f = await mountProjectFormFn();
	const form = f.readFn().controller.form;
	const choice = await f.openAvatarFn();
	const setValueFn = vi.spyOn(form, "setFieldValue");
	let reentered = false;
	const subscription = form.store.subscribe((state) => {
		if (reentered || state.values.avatars["avatar-01"] !== "hero") return;
		reentered = true;
		choice.onSelectItemFn("hero");
	});
	try {
		await act(async () => choice.onSelectItemFn("hero"));
		expect(reentered).toBe(true);
		expect(setValueFn.mock.calls.filter(([name]) => name === "avatars.avatar-01")).toHaveLength(
			1,
		);
		expect(form.state.values.avatars["avatar-01"]).toBe("hero");
	} finally {
		subscription.unsubscribe();
		setValueFn.mockRestore();
		await f.unmountFn();
	}
});
