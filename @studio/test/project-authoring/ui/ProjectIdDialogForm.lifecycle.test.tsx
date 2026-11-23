// @vitest-environment jsdom

import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";

import { ProjectIdDialogForm } from "~studio/project-authoring/ui/ProjectIdDialogForm";

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
const shortcut = vi.hoisted(() => ({
	saveFn: () => {},
}));
vi.mock("~studio/studio-control/ui/useStudioSaveShortcut", () => ({
	useStudioSaveShortcut: ({ saveFn }: { readonly saveFn: () => void }) => {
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
				createElement(ProjectIdDialogForm, {
					initialProjectId: "original",
					onCancelFn: cancelFn,
					onSubmitFn: submitFn,
					pending: false,
					...props,
				}),
			);
		});
	};
	const inputFn = () => {
		const input = document.querySelector<HTMLInputElement>('input[name="projectId"]');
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
		await act(async () => document.querySelector<HTMLFormElement>("form")?.requestSubmit());
	};
	await renderFn();
	return {
		container: document.body,
		root,
		renderFn,
		inputFn,
		editFn,
		clickSubmitFn,
		submitFn,
		cancelFn,
	};
};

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
