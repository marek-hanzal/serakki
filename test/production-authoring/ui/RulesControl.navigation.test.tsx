// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import type { ProductionDraft } from "~/production-authoring/type/ProductionDraft";

vi.mock("~/authoring-session/ui/useEditorProject", () => ({
	useEditorProject: () => ({
		config: {
			items: {},
		},
	}),
}));

vi.mock("~/item-authoring/ui/useFormValidationFocus", () => ({
	useFormValidationFocus: () => undefined,
}));
vi.mock("~/item-authoring/ui/useFormValidationIssues", () => ({
	useFormValidationIssues: () => [],
}));
vi.mock("~/translation/ui/useTranslator", () => ({
	useTranslator: () => ({
		textFn: (text: string) => text,
	}),
}));
vi.mock("~/translation/ui/Mx", () => ({
	Mx: ({ label }: { label: string }) => createElement("span", null, label),
}));
vi.mock("~/authoring-form/ui/useEditorItemOptionLabel", () => ({
	useEditorItemOptionLabel: () => (itemUid: string, fallback: string) => itemUid || fallback,
}));
vi.mock("~/production-authoring/ui/SelectorControl", () => ({
	SelectorControl: () => null,
}));

import { RulesControl } from "~/production-authoring/ui/RulesControl";
import { DraftDefaults } from "~/production-authoring/ui/DraftDefaults";

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

it("creates only allowed rule kinds and typed conditions from the collection menus", async () => {
	const container = document.createElement("div");
	document.body.append(container);
	const root = createRoot(container);
	const onChangeFn = vi.fn<(rules: ProductionDraft.Rule<"enable" | "disable">[]) => void>();
	const renderFn = async (rules: ProductionDraft.Rule<"enable" | "disable">[]) =>
		act(async () =>
			root.render(
				<RulesControl
					allowedTypes={[
						"enable",
						"disable",
					]}
					description={null}
					onChangeFn={onChangeFn}
					rules={rules}
				/>,
			),
		);
	const selectOptionFn = async (id: string) => {
		const option = document.querySelector<HTMLButtonElement>(
			`[data-ui="ActionMenuOption"][data-ui-id="${id}"]`,
		);
		if (option === null) throw new Error(`Missing ${id} menu option.`);
		await act(async () => option.click());
	};
	try {
		await renderFn([]);
		await act(async () =>
			container
				.querySelector<HTMLButtonElement>(
					'[data-ui="EditorRulesCollection"] [data-ui="EditorCollectionAdd"]',
				)
				?.click(),
		);
		expect(
			document.querySelector('[data-ui="ActionMenuOption"][data-ui-id="show"]'),
		).toBeNull();
		await selectOptionFn("disable");
		const rules = onChangeFn.mock.lastCall![0];
		expect(rules).toEqual([
			{
				type: "disable",
				when: [],
			},
		]);
		await renderFn(rules);
		await act(async () =>
			container
				.querySelector<HTMLButtonElement>(
					'[data-ui="EditorConditionsCollection"] [data-ui="EditorCollectionAdd"]',
				)
				?.click(),
		);
		await selectOptionFn("count");
		expect(onChangeFn.mock.lastCall![0]).toEqual([
			{
				type: "disable",
				when: [
					{
						type: "count",
						count: 1,
						query: {
							distance: "far",
							selector: {
								type: "item",
								itemUid: "",
							},
						},
					},
				],
			},
		]);
		const withCount = onChangeFn.mock.lastCall![0];
		await renderFn(withCount);
		await act(async () =>
			container
				.querySelector<HTMLButtonElement>(
					'[data-ui="EditorConditionsCollection"] [data-ui="EditorCollectionAdd"]',
				)
				?.click(),
		);
		await selectOptionFn("range");
		const withRange = onChangeFn.mock.lastCall![0];
		expect(withRange[0].when).toHaveLength(2);
		expect(withRange[0].when[0]).toBe(withCount[0].when[0]);
		const firstQuery = withRange[0].when[0].query;
		const secondQuery = withRange[0].when[1].query;
		expect(firstQuery).not.toBe(secondQuery);
		expect(firstQuery.selector).not.toBe(secondQuery.selector);
		expect(firstQuery.selector).not.toBe(DraftDefaults.conditionQuery.selector);
		expect(secondQuery.selector).not.toBe(DraftDefaults.conditionQuery.selector);
		await renderFn(withRange);
		const spaces = container.querySelector<HTMLButtonElement>(
			'[data-ui="EditorChoiceControlOption"][data-ui-value="spaces"]',
		);
		if (spaces === null) throw new Error("Missing rule search area.");
		await act(async () => spaces.click());
		const globalCondition = onChangeFn.mock.lastCall![0][0].when[1];
		expect(globalCondition.query).toEqual({
			...secondQuery,
			distance: "spaces",
		});
		expect(onChangeFn.mock.lastCall![0][0].when[0]).toBe(withRange[0].when[0]);
	} finally {
		await act(async () => root.unmount());
		container.remove();
	}
});

it("edits a duplicated rule's conditions independently, including removing and replacing its last condition", async () => {
	const original: ProductionDraft.Rule<"runtime:adjust"> = {
		type: "runtime:adjust",
		adjustMs: 2400,
		when: [
			{
				type: "count",
				count: 1,
				query: {
					distance: "far",
					selector: {
						type: "item",
						itemUid: "oak",
					},
				},
			},
		],
	};
	const neighbor: ProductionDraft.Rule<"disable"> = {
		type: "disable",
		when: original.when,
	};
	const container = document.createElement("div");
	document.body.append(container);
	const root = createRoot(container);
	const onChangeFn =
		vi.fn<(rules: ProductionDraft.Rule<"runtime:adjust" | "disable">[]) => void>();
	const renderFn = async (rules: ProductionDraft.Rule<"runtime:adjust" | "disable">[]) =>
		act(async () =>
			root.render(
				<RulesControl
					allowedTypes={[
						"runtime:adjust",
						"disable",
					]}
					description={null}
					rules={rules}
					onChangeFn={onChangeFn}
				/>,
			),
		);
	const clickFn = async (selector: string) => {
		const button = document.querySelector<HTMLButtonElement>(selector);
		if (button === null) throw new Error(`Missing collection control: ${selector}`);
		await act(async () => button.click());
	};
	try {
		await renderFn([
			original,
			neighbor,
		]);
		await clickFn('[data-ui="EditorRulesCollection"] [data-ui="EditorCollectionDuplicate"]');
		const duplicated = onChangeFn.mock.lastCall![0];
		expect(duplicated).toEqual([
			original,
			original,
			neighbor,
		]);
		expect(duplicated[1]).not.toBe(original);
		expect(duplicated[1].when[0].query).not.toBe(original.when[0].query);
		await renderFn(duplicated);

		const input = container.querySelector<HTMLInputElement>(
			'[data-ui="EditorConditionsCollection"] input[type="number"]',
		);
		const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
		if (input === null || setValue === undefined)
			throw new Error("Missing condition count input.");
		await act(async () => {
			setValue.call(input, "2");
			input.dispatchEvent(
				new Event("input", {
					bubbles: true,
				}),
			);
		});
		const changed = onChangeFn.mock.lastCall![0];
		expect(changed[1]).toMatchObject({
			type: "runtime:adjust",
			adjustMs: 2400,
			when: [
				{
					type: "count",
					count: 2,
				},
			],
		});
		expect(changed[0]).toBe(original);
		expect(changed[2]).toBe(neighbor);
		expect(original.when[0]).toMatchObject({
			count: 1,
		});
		await renderFn(changed);

		await clickFn('[data-ui="EditorConditionsCollection"] [data-ui="EditorCollectionRemove"]');
		const empty = onChangeFn.mock.lastCall![0];
		expect(empty[1]).toMatchObject({
			type: "runtime:adjust",
			adjustMs: 2400,
			when: [],
		});
		await renderFn(empty);
		await clickFn('[data-ui="EditorConditionsCollection"] [data-ui="EditorCollectionAdd"]');
		await clickFn('[data-ui="ActionMenuOption"][data-ui-id="exists"]');
		const refilled = onChangeFn.mock.lastCall![0];
		expect(refilled[1].when).toHaveLength(1);
		expect(refilled[1].when[0].type).toBe("exists");
		await renderFn(refilled);

		await clickFn('[data-ui="EditorRulesCollection"] [data-ui="EditorCollectionRemove"]');
		expect(onChangeFn.mock.lastCall![0]).toEqual([
			original,
			neighbor,
		]);
	} finally {
		await act(async () => root.unmount());
		container.remove();
	}
});
