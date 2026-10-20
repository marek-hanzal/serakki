// @vitest-environment jsdom
import { HotkeysProvider } from "@tanstack/react-hotkeys";
import { act, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";
import { EditorSectionShortcutNavigation } from "~/authoring-shell/ui/EditorSectionShortcutNavigation";
import { useEditorSaveShortcut } from "~/editor-control/ui/useEditorSaveShortcut";
import { Overlay } from "~/ui/ui/Overlay";
import { useSectionShortcuts } from "~/ui/ui/useSectionShortcuts";

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
const roots: Array<ReturnType<typeof createRoot>> = [];
const selectFn = vi.fn();
const saveFn = vi.fn();
const closeFn = vi.fn();
const options = [
	{
		label: "All",
		value: "all",
		shortcut: "a",
	},
	{
		label: "Assigned",
		value: "assigned",
		shortcut: "s",
	},
	{
		label: "Unused",
		value: "unused",
		shortcut: "u",
	},
] as const;

const Dialog = () => {
	const target = useRef<HTMLDivElement>(null);
	useEditorSaveShortcut({
		target,
		saveEnabled: true,
		saveFn,
	});
	return (
		<Overlay onCloseFn={closeFn}>
			<div ref={target}>
				<button type="button">Cancel</button>
				<button type="button">Save</button>
			</div>
		</Overlay>
	);
};

const Catalog = ({ modal = false }: { readonly modal?: boolean }) => {
	const [view, setViewFn] = useState("all");
	return (
		<>
			<input />

			<EditorSectionShortcutNavigation
				dataUi="CatalogChoice"
				options={options}
				value={view}
				onChangeFn={(next) => {
					selectFn(next);
					setViewFn(next);
				}}
			/>
			{modal ? <Dialog /> : null}
		</>
	);
};

const pressFn = async (
	key: string,
	target: EventTarget = document.body,
	init: KeyboardEventInit = {},
) => {
	await act(async () =>
		target.dispatchEvent(
			new KeyboardEvent("keydown", {
				key,
				bubbles: true,
				cancelable: true,
				...init,
			}),
		),
	);
};

afterEach(async () => {
	await act(async () => {
		for (const root of roots.splice(0)) root.unmount();
	});
	document.body.replaceChildren();
	vi.clearAllMocks();
});

it("switches the mounted catalog and rejects editing, repeated and composing input", async () => {
	const host = document.createElement("div");
	document.body.append(host);
	const root = createRoot(host);
	roots.push(root);
	await act(async () => root.render(<Catalog />));
	await pressFn("s");
	expect(selectFn).toHaveBeenCalledExactlyOnceWith("assigned");
	expect(host.querySelector('[data-ui-selected="true"]')?.textContent).toBe("Assigned");
	await pressFn("u", host.querySelector("input")!);
	for (const init of [
		{
			repeat: true,
		},
		{
			isComposing: true,
		},
	])
		await pressFn("u", document.body, init);
	expect(selectFn).toHaveBeenCalledTimes(1);
	await pressFn("u");
	expect(selectFn).toHaveBeenLastCalledWith("unused");
	await act(async () =>
		host.querySelector<HTMLButtonElement>('[data-ui="CatalogChoice"]')!.click(),
	);
	expect(selectFn).toHaveBeenLastCalledWith("all");
	await act(async () => root.render(<div>Other page</div>));
	selectFn.mockClear();
	await pressFn("s");
	expect(selectFn).not.toHaveBeenCalled();
});

it("blocks background modal commands while targeted Save and Escape remain usable", async () => {
	const host = document.createElement("div");
	document.body.append(host);
	const root = createRoot(host);
	roots.push(root);
	await act(async () =>
		root.render(
			<HotkeysProvider
				defaultOptions={{
					hotkey: {
						platform: "linux",
					},
				}}
			>
				<Catalog modal />
			</HotkeysProvider>,
		),
	);
	const buttons = host.querySelectorAll<HTMLButtonElement>('[data-ui="Overlay"] button');
	await pressFn("u", buttons[0]!);
	expect(selectFn).not.toHaveBeenCalled();
	await pressFn("s", buttons[0]!, {
		ctrlKey: true,
	});
	expect(saveFn).toHaveBeenCalledOnce();
	await pressFn("Escape", buttons[0]!);
	expect(closeFn).toHaveBeenCalledOnce();
	expect(selectFn).not.toHaveBeenCalled();
});

it("keeps unavailable choices unregistered and nested Shift keys separate from parent sections", async () => {
	const parentFn = vi.fn();
	const nestedFn = vi.fn();
	const Harness = ({ enabled }: { readonly enabled: boolean }) => {
		useSectionShortcuts({
			options: [
				{
					shortcut: "t",
				},
			],
			onSelectFn: parentFn,
		});
		useSectionShortcuts({
			enabled,
			options: [
				{
					shortcut: "t",
					shift: true,
				},
			],
			onSelectFn: nestedFn,
		});
		return null;
	};
	const host = document.createElement("div");
	document.body.append(host);
	const root = createRoot(host);
	roots.push(root);
	await act(async () => root.render(<Harness enabled />));
	await pressFn("T", document.body, {
		shiftKey: true,
	});
	expect(nestedFn).toHaveBeenCalledOnce();
	expect(parentFn).not.toHaveBeenCalled();
	await pressFn("t");
	expect(parentFn).toHaveBeenCalledOnce();
	expect(nestedFn).toHaveBeenCalledOnce();
	await act(async () => root.render(<Harness enabled={false} />));
	await pressFn("T", document.body, {
		shiftKey: true,
	});
	expect(nestedFn).toHaveBeenCalledOnce();
});
