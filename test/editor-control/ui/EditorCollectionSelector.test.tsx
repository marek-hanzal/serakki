// @vitest-environment jsdom

import { act, useState } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, describe, expect, it, vi } from "vitest";

import { EditorCollectionSelector } from "~/editor-control/ui/EditorCollectionSelector";
import { TranslationTestProvider } from "~test/support/TranslationTestProvider";

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

const roots: Array<ReturnType<typeof createRoot>> = [];

afterEach(async () => {
	await act(async () => {
		for (const root of roots.splice(0)) root.unmount();
	});
	document.body.replaceChildren();
	vi.useRealTimers();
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

describe("EditorCollectionSelector", () => {
	it("allows selecting another entry after validation focuses an invalid entry", async () => {
		vi.useFakeTimers();
		const container = document.createElement("div");
		document.body.append(container);
		const root = createRoot(container);
		roots.push(root);
		const renderFn = (index?: number, attempt = 1) =>
			act(async () => {
				root.render(
					<TranslationTestProvider>
						<EditorCollectionSelector
							count={2}
							itemLabelFn={(index) =>
								[
									"First",
									"Second",
								][index]
							}
							label="Entries"
							focusRequest={
								index === undefined
									? undefined
									: {
											index,
											attempt,
										}
							}
						>
							{(index) => <output>{index}</output>}
						</EditorCollectionSelector>
					</TranslationTestProvider>,
				);
			});
		await renderFn();
		await renderFn(1);
		expect(container.querySelector("output")?.textContent).toBe("1");
		const input = container.querySelector<HTMLInputElement>('input[type="search"]');
		if (input === null) throw new Error("Expected collection search input.");
		await act(async () => input.click());
		await act(async () => vi.advanceTimersByTime(250));
		const firstOption = document.querySelector<HTMLButtonElement>(
			'[data-ui="EditorSearchComboboxOption"]',
		);
		if (firstOption === null) throw new Error("Expected first collection option.");
		await act(async () => firstOption.click());
		expect(input.value).toBe("First");
		expect(container.querySelector("output")?.textContent).toBe("0");
		await renderFn(1);
		expect(container.querySelector("output")?.textContent).toBe("0");
		await renderFn(1, 2);
		expect(container.querySelector("output")?.textContent).toBe("1");
	});

	it("keeps selection on the intended entry after synchronous collection mutations", async () => {
		const container = document.createElement("div");
		document.body.append(container);
		const root = createRoot(container);
		roots.push(root);
		const Harness = () => {
			const [items, setItems] = useState([
				"First",
				"Second",
			]);
			return (
				<EditorCollectionSelector
					count={items.length}
					itemLabelFn={(index) => items[index]}
					label="Entries"
					onAddFn={() =>
						setItems([
							...items,
							"Appended",
						])
					}
					onRemoveFn={(index) =>
						setItems(items.filter((_, candidate) => candidate !== index))
					}
					onDuplicateFn={(index) =>
						setItems([
							...items.slice(0, index + 1),
							`${items[index]} copy`,
							...items.slice(index + 1),
						])
					}
				>
					{(index) => <output data-ui="SelectedEntry">{items[index]}</output>}
				</EditorCollectionSelector>
			);
		};
		await act(async () =>
			root.render(
				<TranslationTestProvider>
					<Harness />
				</TranslationTestProvider>,
			),
		);

		const duplicate = container.querySelector<HTMLButtonElement>(
			'[data-ui="EditorCollectionDuplicate"]',
		);
		expect(duplicate?.disabled).toBe(false);
		await act(async () => duplicate?.click());
		expect(container.querySelector('[data-ui="SelectedEntry"]')?.textContent).toBe(
			"First copy",
		);
		await act(async () =>
			container
				.querySelector<HTMLButtonElement>('[data-ui="EditorCollectionRemove"]')
				?.click(),
		);
		expect(container.querySelector('[data-ui="SelectedEntry"]')?.textContent).toBe("First");
		await act(async () =>
			container.querySelector<HTMLButtonElement>('[data-ui="EditorCollectionAdd"]')?.click(),
		);
		expect(container.querySelector('[data-ui="SelectedEntry"]')?.textContent).toBe("Appended");
	});

	it("keeps an invalid empty collection visible, marked, and ready to add", async () => {
		const container = document.createElement("div");
		document.body.append(container);
		const root = createRoot(container);
		roots.push(root);
		const addFn = vi.fn();
		const removeFn = vi.fn();
		await act(async () => {
			root.render(
				<TranslationTestProvider>
					<EditorCollectionSelector
						count={0}
						error="Add at least one line."
						itemLabelFn={() => "Line"}
						label="Production lines"
						onAddFn={addFn}
						onRemoveFn={removeFn}
					>
						{() => null}
					</EditorCollectionSelector>
				</TranslationTestProvider>,
			);
		});

		const input = container.querySelector<HTMLInputElement>('input[type="search"]');
		const add = container.querySelector<HTMLButtonElement>('[data-ui="EditorCollectionAdd"]');
		const remove = container.querySelector<HTMLButtonElement>(
			'[data-ui="EditorCollectionRemove"]',
		);
		expect(input?.disabled).toBe(true);
		expect(input?.dataset.uiInvalid).toBe("true");
		expect(container.textContent).toContain("Add at least one line.");
		expect(add?.disabled).toBe(false);
		expect(remove?.disabled).toBe(true);

		await act(async () => add?.click());
		expect(addFn).toHaveBeenCalledOnce();
		expect(removeFn).not.toHaveBeenCalled();
	});

	it("keeps an explicitly locked remove control visible and disabled", async () => {
		const container = document.createElement("div");
		document.body.append(container);
		const root = createRoot(container);
		roots.push(root);
		const removeFn = vi.fn();
		await act(async () => {
			root.render(
				<TranslationTestProvider>
					<EditorCollectionSelector
						count={1}
						itemLabelFn={() => "Required item"}
						label="Required items"
						onRemoveFn={removeFn}
						removeDisabled
					>
						{() => null}
					</EditorCollectionSelector>
				</TranslationTestProvider>,
			);
		});

		const remove = container.querySelector<HTMLButtonElement>(
			'[data-ui="EditorCollectionRemove"]',
		);
		expect(remove).not.toBeNull();
		expect(remove?.disabled).toBe(true);
		await act(async () => remove?.click());
		expect(removeFn).not.toHaveBeenCalled();
	});

	it("keeps technical identities searchable without displaying them", async () => {
		const container = document.createElement("div");
		document.body.append(container);
		const root = createRoot(container);
		roots.push(root);
		await act(async () => {
			root.render(
				<TranslationTestProvider>
					<EditorCollectionSelector
						count={1}
						itemLabelFn={() => "Output set 1 — Spoiled Rum Barrel"}
						itemSearchTermsFn={() => [
							"spoiled-rum-barrel",
						]}
						label="Output sets"
					>
						{() => null}
					</EditorCollectionSelector>
				</TranslationTestProvider>,
			);
		});

		const input = container.querySelector<HTMLInputElement>('input[type="search"]');
		if (input === null) throw new Error("Expected collection search input.");
		expect(input.value).toBe("Output set 1 — Spoiled Rum Barrel");

		await act(async () => input.click());
		await changeInput(input, "spoiled-rum-barrel");
		const option = document.querySelector('[data-ui="EditorSearchComboboxOption"]');
		expect(option?.textContent).toBe("Output set 1 — Spoiled Rum Barrel");
	});
	it("keeps one selected entry while searching related terms and switching entries", async () => {
		vi.useFakeTimers();
		const container = document.createElement("div");
		document.body.append(container);
		const root = createRoot(container);
		roots.push(root);
		await act(async () => {
			root.render(
				<TranslationTestProvider>
					<EditorCollectionSelector
						count={2}
						itemLabelFn={(index) =>
							[
								"Workshop",
								"Foundry",
							][index]
						}
						itemRelatedSearchTermsFn={(index) =>
							index === 1
								? [
										"Copper",
									]
								: []
						}
						label="Production lines"
					>
						{(index) => <div data-ui="SelectedLine">{index}</div>}
					</EditorCollectionSelector>
				</TranslationTestProvider>,
			);
		});
		const input = container.querySelector<HTMLInputElement>('input[type="search"]');
		if (input === null) throw new Error("Expected collection search input.");
		expect(input.value).toBe("Workshop");
		expect(container.querySelector('[data-ui="SelectedLine"]')?.textContent).toBe("0");
		await act(async () => input.click());
		await changeInput(input, "copper");
		await act(async () => vi.advanceTimersByTime(250));
		const option = document.querySelector<HTMLElement>(
			'[data-ui="EditorSearchComboboxOption"]',
		);
		if (option === null) throw new Error("Expected related-item search result.");
		await act(async () => option.click());
		expect(container.querySelector('[data-ui="SelectedLine"]')?.textContent).toBe("1");
		expect(container.querySelectorAll('[data-ui="SelectedLine"]')).toHaveLength(1);

		await act(async () => input.click());
		await act(async () => vi.advanceTimersByTime(250));
		const options = document.querySelectorAll<HTMLElement>(
			'[data-ui="EditorSearchComboboxOption"]',
		);
		expect(options).toHaveLength(2);
		await act(async () => options[0].click());
		expect(container.querySelector('[data-ui="SelectedLine"]')?.textContent).toBe("0");
		expect(container.querySelectorAll('[data-ui="SelectedLine"]')).toHaveLength(1);
	});
});
