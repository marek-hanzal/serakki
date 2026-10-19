import { act, useLayoutEffect, type ComponentProps } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, vi } from "vitest";

import { EditorSearchCombobox } from "~/editor-control/ui/EditorSearchCombobox";
import type { EditorSearchOption } from "~/editor-control/type/EditorSearchOption";
import { TranslationTestProvider } from "~test/support/TranslationTestProvider";

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
const roots: Array<ReturnType<typeof createRoot>> = [];
afterEach(async () => {
	await act(async () => {
		for (const root of roots.splice(0)) root.unmount();
	});
	vi.useRealTimers();
	document.body.replaceChildren();
});
export const options: readonly EditorSearchOption[] = [
	{
		id: "alpha",
		label: "Alpha",
		terms: [
			"alpha",
		],
	},
	{
		id: "beta",
		label: "Beta",
		terms: [
			"beta",
		],
	},
	{
		id: "gamma",
		label: "Gamma",
		terms: [
			"gamma",
		],
	},
];
type PickerProps = ComponentProps<typeof EditorSearchCombobox>;
export const mountFn = async (initial: Partial<PickerProps> = {}) => {
	const container = document.createElement("div");
	document.body.append(container);
	const root = createRoot(container);
	roots.push(root);
	const onChangeFn = vi.fn();
	const commits: string[] = [];
	let props: PickerProps = {
		label: "Item",
		emptyLabel: "No matches",
		options,
		value: "alpha",
		displaySelectedLabel: true,
		onChangeFn,
		renderPreviewFn: () => null,
		...initial,
	};
	const Probe = (props: PickerProps) => {
		useLayoutEffect(() => {
			const input = container.querySelector<HTMLInputElement>('input[type="search"]');
			if (input !== null) commits.push(input.value);
		});
		return <EditorSearchCombobox {...props} />;
	};
	const renderFn = (next: Partial<PickerProps> = {}) => {
		props = {
			...props,
			...next,
		};
		root.render(
			<TranslationTestProvider>
				<Probe {...props} />
			</TranslationTestProvider>,
		);
	};
	await act(async () => renderFn());
	const input = container.querySelector<HTMLInputElement>('input[type="search"]');
	if (input === null) throw new Error("Missing picker input.");
	return {
		input,
		commits,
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
		document.querySelectorAll<HTMLButtonElement>('[data-ui="EditorSearchComboboxOption"]'),
	);
