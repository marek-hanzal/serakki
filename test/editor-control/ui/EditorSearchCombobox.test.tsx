// @vitest-environment jsdom

import { TranslationTestProvider } from "~test/support/TranslationTestProvider";

import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, expect, it, vi } from "vitest";

import { EditorSearchCombobox } from "~/editor-control/ui/EditorSearchCombobox";

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

const roots: Array<ReturnType<typeof createRoot>> = [];

afterEach(async () => {
	await act(async () => {
		for (const root of roots.splice(0)) root.unmount();
	});
	vi.useRealTimers();
	document.body.replaceChildren();
});

const changeInput = async (input: HTMLInputElement, value: string) => {
	const valueSetter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
	if (valueSetter === undefined) throw new Error("Expected native input value setter.");
	await act(async () => {
		valueSetter.call(input, value);
		input.dispatchEvent(
			new Event("input", {
				bubbles: true,
			}),
		);
	});
};

it("rejects stale keyboard and pointer selection while the new query is pending", async () => {
	vi.useFakeTimers();
	const container = document.createElement("div");
	document.body.append(container);
	const root = createRoot(container);
	roots.push(root);
	const onChangeFn = vi.fn();
	const renderPreviewFn = () => null;
	await act(async () =>
		root.render(
			createElement(
				TranslationTestProvider,
				null,
				<EditorSearchCombobox
					label="Item"
					emptyLabel="No items"
					value="alpha"
					onChangeFn={onChangeFn}
					renderPreviewFn={renderPreviewFn}
					options={[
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
					]}
				/>,
			),
		),
	);
	const input = container.querySelector<HTMLInputElement>('input[type="search"]');
	if (input === null) throw new Error("Expected search input.");
	const optionsFn = () =>
		Array.from(
			document.querySelectorAll<HTMLButtonElement>('[data-ui="EditorSearchComboboxOption"]'),
		);
	const keyFn = async (key: string) => {
		await act(async () =>
			input.dispatchEvent(
				new KeyboardEvent("keydown", {
					key,
					bubbles: true,
					cancelable: true,
				}),
			),
		);
	};
	const advanceFn = async (duration: number) => {
		await act(async () => vi.advanceTimersByTime(duration));
	};
	await act(async () => input.click());
	await changeInput(input, "beta");
	await keyFn("Enter");
	await act(async () => optionsFn()[0]?.click());
	expect(onChangeFn).not.toHaveBeenCalled();
	await advanceFn(300);
	await keyFn("Enter");
	expect(onChangeFn).toHaveBeenCalledExactlyOnceWith("beta");
});
