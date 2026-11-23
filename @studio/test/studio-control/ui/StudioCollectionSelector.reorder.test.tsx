// long-file: 285 lines; two StudioCollectionSelector reorder scenarios on one owner that share its form-panel and collection-edit harness.
// @vitest-environment jsdom
import {
	createMemoryHistory,
	createRootRoute,
	createRouter,
	RouterProvider,
} from "@tanstack/react-router";
import { StudioShellNavigationContext } from "~studio/authoring-shell/ui/StudioShellNavigationContext";
import { act, useState } from "react";
import { createRoot } from "react-dom/client";
import { expect, it } from "vitest";
import { editStudioCollectionFn } from "~studio/studio-control/fn/editStudioCollectionFn";
import { StudioFormPanels } from "~studio/studio-control/ui/StudioFormPanels";
import { StudioCollectionSelector } from "~studio/studio-control/ui/StudioCollectionSelector";

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

it("keeps the moved entry's nested edit visit when a submitted sibling error changes position", async () => {
	const rows = [
		{
			uid: "edited",
			nested: {
				weight: 7,
			},
		},
		{
			uid: "invalid",
			nested: {
				weight: 3,
			},
		},
	];
	let current = rows;
	const NestedEditor = ({ uid }: { readonly uid: string }) => {
		const [selected, selectFn] = useState(0);
		return (
			<button
				data-nested
				onClick={() => selectFn(1)}
			>
				{uid}:{selected}
			</button>
		);
	};
	const Fixture = () => {
		const [values, setValuesFn] = useState(rows);
		current = values;
		return (
			<StudioCollectionSelector
				label="Lines"
				count={values.length}
				itemLabelFn={(index) => values[index].uid}
				focusRequest={{
					index: values.findIndex(({ uid }) => uid === "invalid"),
					attempt: 1,
				}}
				onMoveFn={(from, to) =>
					setValuesFn((values) =>
						editStudioCollectionFn(values, {
							type: "move",
							from,
							to,
						}),
					)
				}
			>
				{(index) => <NestedEditor uid={values[index].uid} />}
			</StudioCollectionSelector>
		);
	};
	const host = document.createElement("div");
	document.body.append(host);
	const root = createRoot(host);
	const nestedFn = () => {
		const node = host.querySelector<HTMLButtonElement>("[data-nested]");
		if (node === null) throw new Error("Missing nested editor.");
		return node;
	};
	try {
		await act(async () => root.render(<Fixture />));
		expect(nestedFn().textContent).toBe("invalid:0");
		const input = host.querySelector<HTMLInputElement>("input");
		if (input === null) throw new Error("Missing collection selector.");
		await act(async () => input.click());
		const option = document.querySelector<HTMLButtonElement>(
			'[data-ui="StudioSearchComboboxOption"][data-index="0"]',
		);
		if (option === null) throw new Error("Missing edited entry.");
		await act(async () => option.click());
		await act(async () => nestedFn().click());
		const editedNode = nestedFn();
		expect(editedNode.textContent).toBe("edited:1");
		const down = host.querySelector<HTMLButtonElement>('[data-ui="StudioCollectionMoveDown"]');
		if (down === null) throw new Error("Missing move control.");
		await act(async () => down.click());
		expect(current[1]).toBe(rows[0]);
		expect(current[0]).toBe(rows[1]);
		expect(nestedFn()).toBe(editedNode);
		expect(nestedFn().textContent).toBe("edited:1");
		expect(input.value).toBe("edited");
		expect(down.disabled).toBe(true);
	} finally {
		await act(async () => root.unmount());
		host.remove();
	}
});

it("keeps the edited input when another row crosses or leaves it, and retires a removed editor", async () => {
	let current = [
		"edited",
		"sibling",
		"last",
	];
	const NestedEditor = ({ value }: { readonly value: string }) => {
		const [draft, setDraftFn] = useState(0);
		return (
			<button
				data-action="edit nested draft"
				data-nested
				onClick={() => setDraftFn(1)}
			>
				{value}:{draft}
			</button>
		);
	};
	const Fixture = () => {
		const [values, setValuesFn] = useState(current);
		current = values;
		return (
			<StudioFormPanels title="Line">
				<StudioCollectionSelector
					label="Inputs"
					panel={{
						title: "Inputs",
						entryTitle: "Input",
						createLabel: "Create input",
						openLabel: "View inputs",
						openAction: "open inputs",
					}}
					count={values.length}
					itemLabelFn={(index) => values[index]}
					onDuplicateFn={(index) =>
						setValuesFn([
							...values.slice(0, index + 1),
							values[index],
							...values.slice(index + 1),
						])
					}
					onRemoveFn={(index) =>
						setValuesFn(values.filter((_value, row) => row !== index))
					}
					onMoveFn={(from, to) =>
						setValuesFn(
							editStudioCollectionFn(values, {
								type: "move",
								from,
								to,
							}),
						)
					}
				>
					{(index) => <NestedEditor value={values[index]} />}
				</StudioCollectionSelector>
			</StudioFormPanels>
		);
	};
	const router = createRouter({
		routeTree: createRootRoute({
			component: Fixture,
		}),
		history: createMemoryHistory({
			initialEntries: [
				"/",
			],
		}),
	});
	await router.load();
	const host = document.createElement("div");
	document.body.append(host);
	const root = createRoot(host);
	const buttonFn = (selector: string) => {
		const button = host.querySelector<HTMLButtonElement>(
			selector === "[data-nested]"
				? '[data-ui="StudioCollectionEntryFrame"][data-ui-present="true"] [data-nested]'
				: selector,
		);
		if (button === null) throw new Error(`Missing ${selector}`);
		return button;
	};
	const rowActionFn = (index: number, action: string) =>
		buttonFn(
			`[data-ui="StudioCollectionPanelOption"][data-ui-present="true"][data-ui-index="${index}"] [data-ui="${action}"]`,
		);
	const rowFn = (index: number) => {
		const row = host.querySelector<HTMLFieldSetElement>(
			`[data-ui="StudioCollectionPanelOption"][data-ui-present="true"][data-ui-index="${index}"]`,
		);
		if (row === null) throw new Error(`Missing row ${index}`);
		return row;
	};
	try {
		await act(async () =>
			root.render(
				<StudioShellNavigationContext
					value={{
						enabled: true,
						canNavigateFn: () => true,
					}}
				>
					<RouterProvider router={router} />
				</StudioShellNavigationContext>,
			),
		);
		await act(async () => buttonFn('[data-action="open inputs"]').click());
		await act(async () => buttonFn('[data-action="edit edited"]').click());
		await act(async () => buttonFn("[data-nested]").click());
		const editedNode = buttonFn("[data-nested]");
		const editedRow = rowFn(0);
		const siblingRow = rowFn(1);
		const lastRow = rowFn(2);
		expect(editedNode.textContent).toBe("edited:1");
		await act(async () => rowActionFn(1, "StudioCollectionMoveUp").click());
		expect(current).toEqual([
			"sibling",
			"edited",
			"last",
		]);
		expect(buttonFn("[data-nested]")).toBe(editedNode);
		expect(editedNode.textContent).toBe("edited:1");
		expect(rowFn(0)).toBe(siblingRow);
		expect(rowFn(1)).toBe(editedRow);
		const removedRowAction = rowActionFn(0, "StudioCollectionRemove");
		await act(async () => rowActionFn(0, "StudioCollectionRemove").click());
		expect(current).toEqual([
			"edited",
			"last",
		]);
		expect(buttonFn("[data-nested]")).toBe(editedNode);
		expect(rowFn(0)).toBe(editedRow);
		expect(rowFn(1)).toBe(lastRow);
		expect(siblingRow.isConnected).toBe(true);
		expect(siblingRow.disabled).toBe(true);
		await act(async () => removedRowAction.click());
		expect(current).toEqual([
			"edited",
			"last",
		]);
		await act(async () => rowActionFn(1, "StudioCollectionDuplicate").click());
		expect(current).toEqual([
			"edited",
			"last",
			"last",
		]);
		expect(editedNode.closest("fieldset")?.disabled).toBe(true);
		expect(rowFn(1)).toBe(lastRow);
		expect(rowFn(2)).not.toBe(lastRow);
		await act(async () => editedNode.click());
		expect(buttonFn("[data-nested]").textContent).toBe("last:0");
		const duplicateEditor = buttonFn("[data-nested]");
		await act(async () => rowActionFn(2, "StudioCollectionRemove").click());
		expect(current).toEqual([
			"edited",
			"last",
		]);
		expect(buttonFn("[data-nested]")).not.toBe(duplicateEditor);
		expect(duplicateEditor.closest("fieldset")?.disabled).toBe(true);
		expect(buttonFn("[data-nested]").textContent).toBe("last:0");
		await act(async () => rowActionFn(1, "StudioCollectionRemove").click());
		await act(async () => buttonFn('[data-action="edit edited"]').click());
		const lastEditor = buttonFn("[data-nested]");
		await act(async () => rowActionFn(0, "StudioCollectionRemove").click());
		expect(current).toEqual([]);
		expect(lastEditor.isConnected).toBe(true);
		expect(lastEditor.closest("fieldset")?.disabled).toBe(true);
		expect(
			host.querySelector('[data-ui="StudioCollectionEntryFrame"][data-ui-present="true"]'),
		).toBeNull();
		await act(async () => lastEditor.click());
		expect(current).toEqual([]);
	} finally {
		await act(async () => root.unmount());
		host.remove();
	}
});
