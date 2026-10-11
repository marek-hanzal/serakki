// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";

import type { ProductionDraft } from "~/production-authoring/type/ProductionDraft";
import { ItemOutcomeSchema } from "~/outcome/schema/ItemOutcomeSchema";

vi.mock("~/item-authoring/ui/useFormValidationIssues", () => ({
	useFormValidationIssues: () => [],
}));
vi.mock("~/translation/ui/useTranslator", () => ({
	useTranslator: () => ({
		textFn: (key: string) => key,
	}),
}));
vi.mock("~/translation/ui/Mx", () => ({
	Mx: () => null,
}));
vi.mock("~/authoring-session/ui/useEditorProject", () => ({
	useEditorProject: () => ({
		config: {
			templates: [],
		},
	}),
}));
vi.mock("~/authoring-form/ui/EditorItemAutocompleteField", () => ({
	EditorItemReferenceControl: () => null,
}));
vi.mock("~/production-authoring/ui/QuantityControl", () => ({
	QuantityControl: () => null,
}));
vi.mock("~/production-authoring/ui/RulesControl", () => ({
	RulesControl: () => null,
}));

import { OutcomeFields } from "~/production-authoring/ui/OutcomeFields";

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

it("retains partial origin edits until both coordinates validate and removes the origin with its target space", async () => {
	const initial: ProductionDraft.Outcome<ItemOutcomeSchema.Type> = {
		type: "item",
		itemUid: "ore",
		placement: "drop",
		space: 4,
		quantity: {
			min: 1,
			max: 1,
		},
		rules: [],
	};
	let current: ProductionDraft.Outcome = initial;
	const container = document.createElement("div");
	document.body.append(container);
	const root = createRoot(container);
	const renderFn = async () =>
		act(async () =>
			root.render(
				<OutcomeFields
					value={current}
					onChangeFn={(value) => {
						current = value;
					}}
				/>,
			),
		);
	const readInputFn = (label: string) => {
		const input = Array.from(container.querySelectorAll<HTMLInputElement>("input")).find(
			(input) =>
				input.closest('[data-ui="EditorValueField"]')?.textContent?.startsWith(label),
		);
		if (input === undefined) throw new Error(`Missing ${label} input.`);
		return input;
	};
	const changeFn = async (label: string, value: string) => {
		const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
		if (setter === undefined) throw new Error("Missing native input value setter.");
		await act(async () => {
			const input = readInputFn(label);
			setter.call(input, value);
			input.dispatchEvent(
				new Event("input", {
					bubbles: true,
				}),
			);
		});
		await renderFn();
	};
	try {
		await renderFn();
		await changeFn("Drop origin X", "2");
		expect(current).toMatchObject({
			position: {
				x: 2,
				y: Number.NaN,
			},
		});
		expect(ItemOutcomeSchema.safeParse(current).success).toBe(false);
		await changeFn("Drop origin Y", "3");
		expect(ItemOutcomeSchema.parse(current)).toEqual({
			...initial,
			position: {
				x: 2,
				y: 3,
			},
		});

		await changeFn("Drop origin X", "");
		expect(current).toMatchObject({
			position: {
				x: Number.NaN,
				y: 3,
			},
		});
		expect(ItemOutcomeSchema.safeParse(current).success).toBe(false);
		await changeFn("Drop origin Y", "");
		expect(current).toEqual(initial);

		await changeFn("Drop origin X", "0");
		await changeFn("Drop origin Y", "0");
		await changeFn("Target space", "");
		const { space: _space, ...withoutTarget } = initial;
		expect(current).toEqual(withoutTarget);
		expect(ItemOutcomeSchema.parse(current)).toEqual(withoutTarget);
	} finally {
		await act(async () => root.unmount());
		container.remove();
	}
});
