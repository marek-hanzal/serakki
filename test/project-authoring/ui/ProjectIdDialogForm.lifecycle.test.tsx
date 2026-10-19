// @vitest-environment jsdom

import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";

import { ProjectRepositoryError } from "~/project-authoring/error/ProjectRepositoryError";
import { ProjectIdDialogForm } from "~/project-authoring/ui/ProjectIdDialogForm";
import { TranslationTestProvider } from "~test/support/TranslationTestProvider";

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
const shortcut = vi.hoisted(() => ({
	saveFn: () => {},
}));
vi.mock("~/editor-control/ui/useEditorSaveShortcut", () => ({
	useEditorSaveShortcut: ({ saveFn }: { readonly saveFn: () => void }) => {
		shortcut.saveFn = saveFn;
	},
}));
const roots: Array<ReturnType<typeof createRoot>> = [];
afterEach(async () => {
	await act(async () => {
		for (const root of roots.splice(0)) root.unmount();
	});
	vi.unstubAllGlobals();
	document.body.replaceChildren();
});

const renderDialog = async () => {
	const container = document.createElement("div");
	document.body.append(container);
	const root = createRoot(container);
	roots.push(root);
	const submitFn = vi.fn();
	const cancelFn = vi.fn();
	const renderFn = async (props: Partial<Parameters<typeof ProjectIdDialogForm>[0]> = {}) => {
		await act(async () => {
			root.render(
				createElement(
					TranslationTestProvider,
					undefined,
					createElement(ProjectIdDialogForm, {
						initialProjectId: "original",
						unchangedProjectId: "original",
						mode: "rename",
						onCancelFn: cancelFn,
						onSubmitFn: submitFn,
						pending: false,
						...props,
					}),
				),
			);
		});
	};
	const inputFn = () => {
		const input = container.querySelector<HTMLInputElement>('input[name="projectId"]');
		if (input === null) throw new Error("Project ID input missing.");
		return input;
	};
	const editFn = async (value: string) => {
		const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
		if (setter === undefined) throw new Error("Native input setter missing.");
		await act(async () => {
			setter.call(inputFn(), value);
			inputFn().dispatchEvent(
				new Event("input", {
					bubbles: true,
				}),
			);
		});
	};
	const clickSubmitFn = async () => {
		await act(async () => container.querySelector<HTMLFormElement>("form")?.requestSubmit());
	};
	await renderFn();
	return {
		container,
		root,
		renderFn,
		inputFn,
		editFn,
		clickSubmitFn,
		submitFn,
		cancelFn,
	};
};

it("retains a dialog draft through failure publication but retires it and queued Save on replacement", async () => {
	const dialog = await renderDialog();
	await dialog.editFn("my-draft");
	await dialog.clickSubmitFn();
	expect(dialog.submitFn).toHaveBeenCalledExactlyOnceWith("my-draft");
	await dialog.renderFn({
		error: new ProjectRepositoryError({
			operation: "replace-config",
			message: "Editor project ID my-draft is already open.",
		}),
		onSubmitFn: (id) => dialog.submitFn(id),
	});
	expect(dialog.inputFn().value).toBe("my-draft");
	expect(dialog.inputFn().dataset.uiInvalid).toBe("true");
	await act(async () => {
		const form = dialog.container.querySelector<HTMLFormElement>("form");
		form?.requestSubmit();
		form?.requestSubmit();
	});
	expect(dialog.submitFn).toHaveBeenCalledTimes(2);
	const oldSaveFn = shortcut.saveFn;
	await dialog.renderFn({
		initialProjectId: "successor",
		unchangedProjectId: "successor",
	});
	expect(dialog.inputFn().value).toBe("successor");
	expect(dialog.inputFn().dataset.uiInvalid).toBe("false");
	await dialog.editFn("successor-draft");
	await act(async () => oldSaveFn());
	expect(dialog.submitFn).toHaveBeenCalledTimes(2);
	await act(async () => shortcut.saveFn());
	expect(dialog.submitFn).toHaveBeenLastCalledWith("successor-draft");
	const departedSaveFn = shortcut.saveFn;
	await act(async () => dialog.root.render(null));
	await dialog.renderFn();
	await dialog.editFn("reopened");
	await act(async () => departedSaveFn());
	expect(dialog.submitFn).toHaveBeenCalledTimes(3);
});

it("revokes queued Save and Cancel while accepted work settles without replacing its draft", async () => {
	const dialog = await renderDialog();
	await dialog.editFn("accepted-id");
	const idleSaveFn = shortcut.saveFn;
	await dialog.clickSubmitFn();
	await dialog.renderFn({
		pending: true,
	});
	await act(async () => {
		idleSaveFn();
		dialog.inputFn().dispatchEvent(
			new KeyboardEvent("keydown", {
				key: "Escape",
				bubbles: true,
				cancelable: true,
			}),
		);
	});
	expect(dialog.submitFn).toHaveBeenCalledExactlyOnceWith("accepted-id");
	expect(dialog.cancelFn).not.toHaveBeenCalled();
	await dialog.renderFn({
		error: new Error("Retry is possible."),
	});
	expect(dialog.inputFn().value).toBe("accepted-id");
	await dialog.clickSubmitFn();
	expect(dialog.submitFn).toHaveBeenCalledTimes(2);
});

it("cancels deferred validation focus after editing, replacement and close even if a frame was dequeued", async () => {
	const frames: FrameRequestCallback[] = [];
	vi.stubGlobal(
		"requestAnimationFrame",
		vi.fn((callback: FrameRequestCallback) => frames.push(callback)),
	);
	const cancelFrameFn = vi.fn();
	vi.stubGlobal("cancelAnimationFrame", cancelFrameFn);
	const dialog = await renderDialog();
	const cancel = dialog.container.querySelector<HTMLButtonElement>(
		'button[data-action="cancel project identity change"]',
	);
	if (cancel === null) throw new Error("Cancel missing.");
	await dialog.clickSubmitFn();
	const oldFrame = frames.at(-1);
	if (oldFrame === undefined) throw new Error("Validation frame missing.");
	await dialog.editFn("valid-id");
	cancel.focus();
	await act(async () => oldFrame(0));
	expect(document.activeElement).toBe(cancel);
	await dialog.renderFn();
	await dialog.editFn("");
	await dialog.clickSubmitFn();
	const retiredFrame = frames.at(-1);
	if (retiredFrame === undefined) throw new Error("Retired frame missing.");
	await dialog.renderFn({
		initialProjectId: "replacement",
		unchangedProjectId: "replacement",
	});
	await dialog.clickSubmitFn();
	cancel.focus();
	await act(async () => retiredFrame(0));
	expect(document.activeElement).toBe(cancel);
	const currentFrame = frames.at(-1);
	if (currentFrame === undefined) throw new Error("Current frame missing.");
	await act(async () => currentFrame(0));
	expect(document.activeElement).toBe(dialog.inputFn());
	await act(async () => dialog.root.render(null));
	const outside = document.createElement("button");
	document.body.append(outside);
	outside.focus();
	await act(async () => currentFrame(0));
	expect(document.activeElement).toBe(outside);
	expect(cancelFrameFn).toHaveBeenCalled();
});
