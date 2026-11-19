import { act } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, vi } from "vitest";

import { StudioSearchCombobox } from "~studio/studio-control/ui/StudioSearchCombobox";
import type { StudioSearchOption } from "~studio/studio-control/type/StudioSearchOption";

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
const roots: Array<ReturnType<typeof createRoot>> = [];
afterEach(async () => {
	await act(async () => {
		for (const root of roots.splice(0)) root.unmount();
	});
	vi.useRealTimers();
	document.body.replaceChildren();
});
export const options: readonly StudioSearchOption<number>[] = [
	{
		id: 11,
		label: "Alpha",
		terms: [
			"alpha",
		],
	},
	{
		id: 12,
		label: "Beta",
		terms: [
			"beta",
		],
	},
	{
		id: 13,
		label: "Gamma",
		terms: [
			"gamma",
		],
	},
];
type PickerProps = Parameters<typeof StudioSearchCombobox<number>>[0];
export const mountFn = async (initial: Partial<PickerProps> = {}) => {
	const container = document.createElement("div");
	document.body.append(container);
	const root = createRoot(container);
	roots.push(root);
	const onChangeFn = vi.fn();
	let props: PickerProps = {
		label: "Item",
		emptyLabel: "No matches",
		options,
		value: 11,
		displaySelectedLabel: true,
		onChangeFn,
		onClearFn: () => onChangeFn(0),
		renderPreviewFn: () => null,
		...initial,
	};
	const renderFn = (next: Partial<PickerProps> = {}) => {
		props = {
			...props,
			...next,
		};
		root.render(<StudioSearchCombobox {...props} />);
	};
	await act(async () => renderFn());
	const input = container.querySelector<HTMLInputElement>('input[type="search"]');
	if (input === null) throw new Error("Missing picker input.");
	return {
		input,
		onChangeFn,
		renderFn,
		unmountFn: () => {
			root.unmount();
			roots.splice(roots.indexOf(root), 1);
		},
	};
};
export const typeFn = async (input: HTMLInputElement, value: string) => {
	const setValueFn = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
	if (setValueFn === undefined) throw new Error("Missing native input value setter.");
	await act(async () => {
		setValueFn.call(input, value);
		input.dispatchEvent(
			new Event("input", {
				bubbles: true,
			}),
		);
	});
};
export const keyFn = (input: HTMLInputElement, key: string) =>
	act(async () => {
		input.dispatchEvent(
			new KeyboardEvent("keydown", {
				key,
				bubbles: true,
				cancelable: true,
			}),
		);
	});
export const optionButtonsFn = () =>
	Array.from(
		document.querySelectorAll<HTMLButtonElement>('[data-ui="StudioSearchComboboxOption"]'),
	);
