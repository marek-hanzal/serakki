// @vitest-environment jsdom

import { act } from "react";
import { afterEach, expect, it, vi } from "vitest";

import { mountFocusFormFn } from "./Form.focus.test/fixture";

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
let fixture: Awaited<ReturnType<typeof mountFocusFormFn>> | undefined;
const mountFn = async (props?: { readonly invalidTitle?: boolean }) => {
	fixture = await mountFocusFormFn(props);
	return fixture;
};
afterEach(async () => {
	await act(async () => fixture?.closeFn());
	fixture = undefined;
	vi.restoreAllMocks();
	vi.unstubAllGlobals();
});
const pathFn = (section: string) => `/desktop/studio/view-a/editor/items/water/form/${section}`;
const saveFn = (host: HTMLElement) => {
	const save = host.querySelector<HTMLButtonElement>('[data-action="save changes"]');
	if (save === null) throw new Error("Missing Save.");
	return save;
};

it("keeps confirmation focus on the first pristine Identity return without creating a draft", async () => {
	const f = await mountFn({
		invalidTitle: false,
	});
	const form = f.readFn().form;
	const values = form.state.values;
	expect(document.activeElement).toBe(f.titleFn());
	await f.navigateFn(pathFn("artwork"));
	const foreground = await f.coverFormFn();
	await f.navigateFn(pathFn("identity"));
	expect(document.activeElement).toBe(foreground);
	expect(f.readFn().form).toBe(form);
	expect(form.state.values).toBe(values);
	expect(form.state.isDefaultValue).toBe(true);
	expect(form.state.submissionAttempts).toBe(0);
	await act(async () =>
		foreground.dispatchEvent(
			new KeyboardEvent("keydown", {
				key: "Escape",
				bubbles: true,
			}),
		),
	);
	expect(document.activeElement).not.toBe(f.titleFn());
	expect(f.frames).toHaveLength(0);
});

it("focuses uncovered Identity before first submit without replaying on draft edits", async () => {
	const f = await mountFn({
		invalidTitle: false,
	});
	const form = f.readFn().form;
	await act(async () => form.setFieldValue("title", "Unsubmitted draft"));
	await f.navigateFn(pathFn("artwork"));
	await f.navigateFn(pathFn("identity"));
	expect(document.activeElement).toBe(f.titleFn());
	const save = saveFn(f.host);
	await act(async () => {
		save.focus();
		form.setFieldValue("description", "Still editing before Save");
	});
	expect(document.activeElement).toBe(save);
	expect(f.titleFn().value).toBe("Unsubmitted draft");
	expect(form.state.submissionAttempts).toBe(0);
});

it("focuses the newly mounted invalid section without replacing the native draft", async () => {
	const f = await mountFn();
	const form = f.readFn().form;
	expect(document.activeElement).toBe(f.titleFn());
	await f.navigateFn(pathFn("artwork"));
	const frameFn = await f.failSaveFn();
	expect(f.router.state.location.pathname).toBe(pathFn("identity"));
	await act(async () => frameFn(0));
	expect(document.activeElement).toBe(f.titleFn());
	expect(f.readFn().form).toBe(form);
	expect(form.state.values.title).toBe("");
});

it("focuses its own invalid title instead of an earlier unrelated form", async () => {
	const foreign = document.createElement("input");
	foreign.dataset.uiInvalid = "true";
	document.body.prepend(foreign);
	try {
		const f = await mountFn();
		const frameFn = await f.failSaveFn();
		await act(async () => frameFn(0));
		expect(document.activeElement).toBe(f.titleFn());
	} finally {
		foreign.remove();
	}
});

it("keeps deferred validation focus below a newly opened confirmation", async () => {
	const f = await mountFn();
	const frameFn = await f.failSaveFn();
	const foreground = await f.coverFormFn();
	expect(document.activeElement).toBe(foreground);
	await act(async () => frameFn(0));
	expect(document.activeElement).toBe(foreground);
	expect(f.readFn().form.state.values.title).toBe("");
});

it("keeps a confirmation focused while validation navigation mounts the invalid section", async () => {
	const f = await mountFn();
	await f.navigateFn(pathFn("artwork"));
	const gate = Promise.withResolvers<void>();
	const entered = Promise.withResolvers<void>();
	let saving: Promise<boolean> | undefined;
	const commitFn = f.router.commitLocation.bind(f.router);
	vi.spyOn(f.router, "commitLocation").mockImplementationOnce(async (options) => {
		entered.resolve();
		await gate.promise;
		await commitFn(options);
	});
	try {
		await act(async () => {
			saving = f.readFn().saveFn();
		});
		await entered.promise;
		const foreground = await f.coverFormFn();
		expect(document.activeElement).toBe(foreground);
		await act(async () => {
			gate.resolve();
			await saving;
		});
		expect(f.router.state.location.pathname).toBe(pathFn("identity"));
		expect(f.readFn().form.state.values.title).toBe("");
		expect(document.activeElement).toBe(foreground);
		await act(async () => {
			for (const frameFn of f.frames) frameFn(0);
		});
		expect(document.activeElement).toBe(foreground);
	} finally {
		gate.resolve();
		await saving;
	}
});

it("retires focus after an edit even when the same field remains invalid", async () => {
	const f = await mountFn();
	const frameFn = await f.failSaveFn();
	await act(async () => f.readFn().form.setFieldValue("title", " "));
	const save = saveFn(f.host);
	await act(async () => save.focus());
	await act(async () => frameFn(0));
	expect(document.activeElement).toBe(save);
	expect(f.readFn().form.state.values.title).toBe(" ");
});

it("does not replay a frame into a remounted section of the same Form", async () => {
	const f = await mountFn();
	const form = f.readFn().form;
	const title = f.titleFn();
	const frameFn = await f.failSaveFn();
	await f.navigateFn(pathFn("artwork"));
	await f.navigateFn(pathFn("identity"));
	await act(async () => f.readFn().form.validate("change"));
	expect(f.readFn().form).toBe(form);
	expect(f.titleFn()).not.toBe(title);
	expect(f.titleFn().dataset.uiInvalid).toBe("true");
	const save = saveFn(f.host);
	await act(async () => save.focus());
	await act(async () => frameFn(0));
	expect(document.activeElement).toBe(save);
});

it("allows only the latest failed submission to focus its field", async () => {
	const f = await mountFn();
	const oldFrameFn = await f.failSaveFn();
	const frameFn = await f.failSaveFn();
	expect(frameFn).not.toBe(oldFrameFn);
	const save = saveFn(f.host);
	await act(async () => save.focus());
	await act(async () => oldFrameFn(0));
	expect(document.activeElement).toBe(save);
	await act(async () => frameFn(0));
	expect(document.activeElement).toBe(f.titleFn());
});

it("does not focus a successor section when an older validation navigation finishes late", async () => {
	const f = await mountFn();
	await f.navigateFn(pathFn("artwork"));
	const gate = Promise.withResolvers<void>();
	let arrived = false;
	let saving: Promise<boolean> | undefined;
	const commitFn = f.router.commitLocation.bind(f.router);
	vi.spyOn(f.router, "commitLocation").mockImplementationOnce(async (options) => {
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
		await vi.waitFor(() => expect(arrived).toBe(true));
		await f.navigateFn(pathFn("artwork"));
		const target = f.host.querySelector<HTMLTextAreaElement>('textarea[name="keywords"]');
		if (target === null) throw new Error("Successor field missing.");
		await act(async () => target.focus());
		await act(async () => {
			gate.resolve();
			await saving;
		});
		await act(async () => {
			for (const frameFn of f.frames) frameFn(0);
		});
		expect(document.activeElement).toBe(target);
		expect(f.readFn().form.state.values.title).toBe("");
	} finally {
		gate.resolve();
		await saving;
		foreign.remove();
	}
});
