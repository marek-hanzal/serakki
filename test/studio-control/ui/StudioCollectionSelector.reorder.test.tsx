// @vitest-environment jsdom
import { act, useState } from "react";
import { createRoot } from "react-dom/client";
import { expect, it } from "vitest";
import { editStudioCollectionFn } from "~/studio-control/fn/editStudioCollectionFn";
import { StudioCollectionSelector } from "~/studio-control/ui/StudioCollectionSelector";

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
