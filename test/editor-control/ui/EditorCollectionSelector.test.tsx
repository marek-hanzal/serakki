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
});
