// @vitest-environment jsdom
import { HotkeysProvider } from "@tanstack/react-hotkeys";
import { act, useRef } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { useStudioSaveShortcut } from "~studio/studio-control/ui/useStudioSaveShortcut";
import { Overlay } from "~studio/studio-control/ui/Overlay";
import { useSectionShortcuts } from "~studio/studio-control/ui/useSectionShortcuts";

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

it("isolates modal keys from page shortcuts at the document root without blocking its native form save or Escape", async () => {
	const sectionFn = vi.fn();
	const saveFn = vi.fn();
	const closeFn = vi.fn();
	const Form = () => {
		const formRef = useRef<HTMLFormElement>(null);
		useStudioSaveShortcut({
			target: formRef,
			saveEnabled: true,
			saveFn,
		});
		return (
			<form ref={formRef}>
				<input defaultValue="Draft" />
				<button type="button">Cancel</button>
			</form>
		);
	};
	const Page = () => {
		useSectionShortcuts({
			options: [
				{
					shortcut: "v",
				},
			],
			onSelectFn: sectionFn,
		});
		return (
			<Overlay onCloseFn={closeFn}>
				<Form />
			</Overlay>
		);
	};
	// Start hydrates document; a nested div root stops before the native hotkey listener and hides this bug.
	const root = createRoot(document);
	try {
		await act(async () =>
			root.render(
				<html>
					<head />
					<body>
						<HotkeysProvider
							defaultOptions={{
								hotkey: {
									platform: "linux",
								},
							}}
						>
							<Page />
						</HotkeysProvider>
					</body>
				</html>,
			),
		);
		const input = document.querySelector("input");
		const cancel = document.querySelector("button");
		if (input === null || cancel === null) throw new Error("Missing modal controls.");
		cancel.focus();
		expect(document.activeElement).toBe(cancel);
		await act(async () =>
			cancel.dispatchEvent(
				new KeyboardEvent("keydown", {
					key: "v",
					code: "KeyV",
					bubbles: true,
					cancelable: true,
				}),
			),
		);
		expect(sectionFn).not.toHaveBeenCalled();
		input.focus();
		await act(async () =>
			input.dispatchEvent(
				new KeyboardEvent("keydown", {
					key: "s",
					code: "KeyS",
					ctrlKey: true,
					bubbles: true,
					cancelable: true,
				}),
			),
		);
		expect(saveFn).toHaveBeenCalledOnce();
		cancel.focus();
		await act(async () =>
			cancel.dispatchEvent(
				new KeyboardEvent("keydown", {
					key: "Escape",
					code: "Escape",
					bubbles: true,
					cancelable: true,
				}),
			),
		);
		expect(closeFn).toHaveBeenCalledOnce();
	} finally {
		await act(async () => root.unmount());
	}
});
