// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { mountProjectFormFn } from "./ProjectFormCommands.lifecycle.test/fixture";
import { Overlay } from "~/ui/ui/Overlay";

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

it("consumes a covered initial focus request without replay after closing or project publication", async () => {
	const origin = document.createElement("button");
	const host = document.createElement("div");
	document.body.append(origin, host);
	origin.focus();
	const root = createRoot(host);
	await act(async () =>
		root.render(
			<Overlay
				layer="confirmation"
				onCloseFn={vi.fn()}
			>
				<button data-action="foreground focus">Foreground</button>
			</Overlay>,
		),
	);
	const foreground = host.querySelector("button");
	const f = await mountProjectFormFn({
		initialAvatarIndex: 2,
	});
	try {
		expect(document.activeElement).toBe(foreground);
		const form = f.readFn().controller.form;
		await act(async () => form.setFieldValue("title", "Retained draft"));
		const values = form.state.values;
		await act(async () => root.render(null));
		expect(document.activeElement).toBe(origin);
		await act(async () =>
			f.replaceProjectFn({
				...f.project,
				revision: f.project.revision + 1,
			}),
		);
		expect(document.activeElement).toBe(origin);
		expect(f.readFn().controller.form).toBe(form);
		expect(form.state.values).toBe(values);
		await f.changeInitialAvatarIndexFn(3);
		expect(document.activeElement).toBe(
			f.host.querySelector(
				'[data-avatar-slot="avatar-04"][data-ui="EditorProjectAvatarSelect"]',
			),
		);
		expect(form.state.values).toBe(values);
		expect(f.replaceConfigFn).not.toHaveBeenCalled();
	} finally {
		await f.unmountFn();
		await act(async () => root.unmount());
		host.remove();
		origin.remove();
	}
});

it("does not pull focus away from its live avatar picker when the requested index changes", async () => {
	const f = await mountProjectFormFn();
	const foreground = document.createElement("input");
	document.body.append(foreground);
	try {
		const picker = await f.openAvatarFn();
		const values = f.readFn().controller.form.state.values;
		// Picker rendering is stubbed here; its real owner still holds the exact open request.
		foreground.focus();
		await f.changeInitialAvatarIndexFn(2);
		expect(document.activeElement).toBe(foreground);
		await act(async () => picker.onCloseFn());
		expect(document.activeElement).toBe(foreground);
		expect(f.readFn().controller.form.state.values).toBe(values);
	} finally {
		await f.unmountFn();
		foreground.remove();
	}
});

it("does not focus an avatar while an accepted Save settles", async () => {
	const f = await mountProjectFormFn();
	const gate = Promise.withResolvers<void>();
	const commitFn = f.replaceConfigFn.getMockImplementation();
	if (commitFn === undefined) throw new Error("Missing write.");
	f.replaceConfigFn.mockImplementationOnce(async (request) => {
		await gate.promise;
		return commitFn(request);
	});
	const foreground = document.createElement("button");
	document.body.append(foreground);
	let saving: Promise<boolean> | undefined;
	try {
		await act(async () => f.readFn().controller.form.setFieldValue("title", "Accepted draft"));
		await act(async () => {
			saving = f.readFn().controller.saveFn();
		});
		expect(f.replaceConfigFn).toHaveBeenCalledOnce();
		expect(f.readFn().controller.isSaving).toBe(true);
		foreground.focus();
		await f.changeInitialAvatarIndexFn(2);
		expect(document.activeElement).toBe(foreground);
		await act(async () => {
			gate.resolve();
			expect(await saving).toBe(true);
		});
		expect(f.replaceConfigFn).toHaveBeenCalledOnce();
		expect(f.router.state.location.pathname).toBe(
			"/desktop/studio/project-one/project/detail/images",
		);
	} finally {
		await act(async () => {
			gate.resolve();
			await saving;
		});
		await f.unmountFn();
		foreground.remove();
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
