// @vitest-environment jsdom

import { act } from "react";
import { expect, it, vi } from "vitest";

import { mountFocusFormFn } from "./ProjectForm.focus.test/fixture";

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

it("focuses the invalid destination after navigation mounts its field without replacing the draft", async () => {
	const f = await mountFocusFormFn();
	try {
		const form = f.readFn().form;
		await act(async () =>
			f.router.navigate({
				href: "/desktop/studio/project-one/project/form/introduction",
			}),
		);
		const frame = await f.failSaveFn();
		expect(f.router.state.location.pathname).toBe(
			"/desktop/studio/project-one/project/form/general",
		);
		await act(async () => frame(0));
		expect(document.activeElement).toBe(f.titleFn());
		expect(f.readFn().form).toBe(form);
		expect(form.state.values.title).toBe("");
	} finally {
		await f.unmountFn();
	}
});

it("focuses its own invalid field instead of an earlier unrelated form", async () => {
	const foreign = document.createElement("input");
	foreign.dataset.uiInvalid = "true";
	document.body.prepend(foreign);
	const f = await mountFocusFormFn();
	try {
		const frame = await f.failSaveFn();
		await act(async () => frame(0));
		expect(document.activeElement).toBe(f.titleFn());
		expect(f.replaceConfigFn).not.toHaveBeenCalled();
	} finally {
		await f.unmountFn();
		foreign.remove();
	}
});

it("keeps deferred validation focus beneath a newly opened confirmation", async () => {
	const f = await mountFocusFormFn();
	try {
		const frame = await f.failSaveFn();
		const foreground = await f.coverFormFn();
		expect(document.activeElement).toBe(foreground);
		await act(async () => frame(0));
		expect(document.activeElement).toBe(foreground);
		expect(f.readFn().form.state.values.title).toBe("");
		expect(f.replaceConfigFn).not.toHaveBeenCalled();
	} finally {
		await f.unmountFn();
	}
});

it("retires validation focus after editing even when the field remains invalid", async () => {
	const f = await mountFocusFormFn();
	try {
		const frame = await f.failSaveFn();
		await act(async () => f.readFn().form.setFieldValue("title", " "));
		const save = f.host.querySelector<HTMLButtonElement>('button[data-action="save changes"]');
		if (save === null) throw new Error("Save missing.");
		save.focus();
		await act(async () => frame(0));
		expect(document.activeElement).toBe(save);
		expect(f.readFn().form.state.values.title).toBe(" ");
	} finally {
		await f.unmountFn();
	}
});

it("does not replay an old frame into a remounted section of the same draft", async () => {
	const f = await mountFocusFormFn();
	try {
		const form = f.readFn().form;
		const title = f.titleFn();
		const frame = await f.failSaveFn();
		await act(async () =>
			f.router.navigate({
				href: "/desktop/studio/project-one/project/form/introduction",
			}),
		);
		await act(async () =>
			f.router.navigate({
				href: "/desktop/studio/project-one/project/form/general",
			}),
		);
		expect(f.readFn().form).toBe(form);
		expect(f.titleFn()).not.toBe(title);
		const save = f.host.querySelector<HTMLButtonElement>('button[data-action="save changes"]');
		if (save === null) throw new Error("Save missing.");
		save.focus();
		await act(async () => frame(0));
		expect(document.activeElement).toBe(save);
		expect(form.state.values.title).toBe("");
	} finally {
		await f.unmountFn();
	}
});

it("lets only the latest failed submission focus its field", async () => {
	const f = await mountFocusFormFn();
	try {
		const oldFrame = await f.failSaveFn();
		const currentFrame = await f.failSaveFn();
		expect(currentFrame).not.toBe(oldFrame);
		const save = f.host.querySelector<HTMLButtonElement>('button[data-action="save changes"]');
		if (save === null) throw new Error("Save missing.");
		save.focus();
		await act(async () => oldFrame(0));
		expect(document.activeElement).toBe(save);
		await act(async () => currentFrame(0));
		expect(document.activeElement).toBe(f.titleFn());
		expect(f.replaceConfigFn).not.toHaveBeenCalled();
	} finally {
		await f.unmountFn();
	}
});

it("does not use a late validation navigation completion to focus another section", async () => {
	const f = await mountFocusFormFn();
	const gate = Promise.withResolvers<void>();
	let arrived = false;
	let saving: Promise<boolean> | undefined;
	const commitFn = f.router.commitLocation.bind(f.router);
	const navigation = vi
		.spyOn(f.router, "commitLocation")
		.mockImplementationOnce(async (options) => {
			await commitFn(options);
			arrived = true;
			await gate.promise;
		});
	const foreign = document.createElement("input");
	foreign.dataset.uiInvalid = "true";
	document.body.append(foreign);
	try {
		await act(async () => {
			saving = f.readFn().saveFn();
		});
		await act(async () => vi.waitFor(() => expect(arrived).toBe(true)));
		await act(async () =>
			f.router.navigate({
				href: "/desktop/studio/project-one/project/form/introduction",
			}),
		);
		const input = f.host.querySelector<HTMLTextAreaElement>('textarea[name="introduction"]');
		if (input === null) throw new Error("Introduction missing.");
		input.focus();
		await act(async () => {
			gate.resolve();
			await saving;
		});
		await act(async () => {
			for (const frame of f.frames) frame(0);
		});
		expect(document.activeElement).toBe(input);
		expect(f.readFn().form.state.values.title).toBe("");
		expect(f.replaceConfigFn).not.toHaveBeenCalled();
	} finally {
		gate.resolve();
		await saving;
		navigation.mockRestore();
		await f.unmountFn();
		foreign.remove();
	}
});
