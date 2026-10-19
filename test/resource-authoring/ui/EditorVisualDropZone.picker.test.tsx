// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { EditorVisualDropZone } from "~/resource-authoring/ui/EditorVisualDropZone";

vi.mock("~/translation/ui/useTranslator", () => ({
	useTranslator: () => ({
		textFn: (label: string) => label,
	}),
}));
Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

it("rejects a picked file delivered to a reused input after its owning edit callback retires", async () => {
	const host = document.createElement("div");
	document.body.append(host);
	const root = createRoot(host);
	const firstFn = vi.fn();
	const nextFn = vi.fn();
	const renderFn = (onFileFn: (file: File | undefined) => void) =>
		act(async () =>
			root.render(
				<EditorVisualDropZone
					dataUi="Picker"
					currentUrl="/preview.avif"
					onFileFn={onFileFn}
				/>,
			),
		);
	const selectFn = async (input: HTMLInputElement) => {
		Object.defineProperty(input, "files", {
			configurable: true,
			value: [
				new File([], "late.png", {
					type: "image/png",
				}),
			],
		});
		await act(async () =>
			input.dispatchEvent(
				new Event("change", {
					bubbles: true,
				}),
			),
		);
	};
	try {
		await renderFn(firstFn);
		const input = host.querySelector("input");
		const button = host.querySelector("button");
		if (!input || !button) throw Error("Missing picker.");
		await act(async () => button.click());
		await renderFn(nextFn);
		expect(host.querySelector("input")).toBe(input);
		await selectFn(input);
		expect(firstFn).not.toHaveBeenCalled();
		expect(nextFn).not.toHaveBeenCalled();
		await act(async () => button.click());
		await selectFn(input);
		expect(nextFn).toHaveBeenCalledOnce();
	} finally {
		await act(async () => root.unmount());
		host.remove();
	}
});
