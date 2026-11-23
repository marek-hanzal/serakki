// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useStudioDiscardShortcut } from "~studio/studio-control/ui/useStudioDiscardShortcut";

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
const roots: Array<ReturnType<typeof createRoot>> = [];
afterEach(async () => {
	await act(async () => {
		for (const root of roots.splice(0)) root.unmount();
	});
	document.body.replaceChildren();
});

const Probe = ({
	discardEnabled = true,
	discardFn,
}: {
	readonly discardEnabled?: boolean;
	readonly discardFn: () => void | Promise<unknown>;
}) => {
	useStudioDiscardShortcut({
		discardEnabled,
		discardFn,
	});
	return (
		<>
			<textarea />
			<button type="button">Outside text</button>
		</>
	);
};

const pressKey = (target: EventTarget, key: string, init: KeyboardEventInit = {}) => {
	const event = new KeyboardEvent("keydown", {
		key,
		bubbles: true,
		cancelable: true,
		...init,
	});
	target.dispatchEvent(event);
	return event;
};
const pressEscape = (target: EventTarget, init: KeyboardEventInit = {}) =>
	pressKey(target, "Escape", init);

describe("Studio Discard shortcut", () => {
	it("uses plain d to discard while preserving typing and modified shortcuts", async () => {
		const container = document.createElement("div");
		document.body.append(container);
		const root = createRoot(container);
		roots.push(root);
		const discardFn = vi.fn();
		await act(async () => root.render(<Probe discardFn={discardFn} />));
		const button = container.querySelector("button")!;
		const textarea = container.querySelector("textarea")!;
		await act(async () => {
			pressKey(textarea, "d");
			pressKey(button, "d", {
				ctrlKey: true,
			});
			pressKey(button, "d", {
				shiftKey: true,
			});
		});
		const dialog = document.createElement("div");
		dialog.dataset.ui = "StudioUnsavedChangesDialog";
		document.body.append(dialog);
		await act(async () => {
			pressKey(button, "d");
		});
		dialog.remove();
		const overlay = document.createElement("div");
		overlay.dataset.ui = "Overlay";
		document.body.append(overlay);
		await act(async () => {
			pressKey(button, "d");
		});
		overlay.remove();
		expect(discardFn).not.toHaveBeenCalled();
		const conflictingFn = vi.fn();
		button.addEventListener("keydown", conflictingFn);
		let event: KeyboardEvent;
		await act(async () => {
			event = pressKey(button, "d");
		});
		expect(event!.defaultPrevented).toBe(true);
		expect(discardFn).toHaveBeenCalledOnce();
		expect(conflictingFn).not.toHaveBeenCalled();
	});

	it("does not start a second discard while the first is pending", async () => {
		const container = document.createElement("div");
		document.body.append(container);
		const root = createRoot(container);
		roots.push(root);
		let finishFn: () => void = () => undefined;
		const discardFn = vi.fn(
			() =>
				new Promise<void>((resolve) => {
					finishFn = resolve;
				}),
		);
		await act(async () => root.render(<Probe discardFn={discardFn} />));
		await act(async () => {
			pressEscape(window);
			pressEscape(window);
		});
		expect(discardFn).toHaveBeenCalledOnce();
		await act(async () => finishFn());
		await act(async () => {
			pressEscape(window);
		});
		expect(discardFn).toHaveBeenCalledTimes(2);
		await act(async () => finishFn());
	});
});
