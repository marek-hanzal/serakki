import type { ProductionDraft } from "~/production-authoring/type/ProductionDraft";
// @vitest-environment jsdom
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { OutcomeTableSchema } from "~/outcome/schema/OutcomeTableSchema";

vi.mock("~/item-authoring/ui/useFormSession", () => ({
	useFormSession: () => ({
		outcomeSetIndex: 1,
		outcomeRollIndex: 2,
		outcomeIndex: 1,
		ruleIndex: 1,
		whenIndex: 1,
	}),
}));
vi.mock("~/authoring-form/ui/EditorItemThumbnail", () => ({
	EditorItemThumbnail: () => null,
}));
vi.mock("~/authoring-form/ui/EditorItemSearchThumbnail", () => ({
	EditorItemSearchThumbnail: () => null,
}));
vi.mock("~/item-authoring/ui/useFormValidationFocus", () => ({
	useFormValidationFocus: () => undefined,
}));
vi.mock("~/item-authoring/ui/useFormValidationIssues", () => ({
	useFormValidationIssues: () => [],
}));
vi.mock("~/authoring-session/ui/useEditorProject", () => ({
	useEditorProject: () => ({
		config: {
			items: {},
			templates: [
				{
					uid: "default-template",
					title: "Default Template",
					width: 2,
					height: 2,
					board: [],
				},
			],
		},
	}),
}));
vi.mock("~/authoring-form/ui/useEditorItemOptionLabel", () => ({
	useEditorItemOptionLabel: () => (id: string, fallback: string) => id || fallback,
}));
vi.mock("~/authoring-form/ui/useEditorItemSearchOptions", () => ({
	useEditorItemSearchOptions: () => ({
		items: {},
		options: [],
	}),
}));
vi.mock("~/translation/ui/useTranslator", () => ({
	useTranslator: () => ({
		textFn: (text: string) => text,
	}),
}));
vi.mock("~/editor-control/ui/EditorSearchCombobox", () => ({
	EditorSearchCombobox: ({ label, value }: { label: string; value: string }) =>
		createElement(
			"output",
			{
				"data-label": label,
			},
			value,
		),
}));

import { OutcomeControl } from "~/production-authoring/ui/OutcomeControl";
import { RollSetControl } from "~/production-authoring/ui/RollSetControl";
import { DraftDefaults } from "~/production-authoring/ui/DraftDefaults";

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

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

it("adds independent outcome drafts without replacing existing outcomes", async () => {
	const initial = OutcomeTableSchema.parse([
		{
			weight: 1,
			rules: [],
			roll: [
				{
					type: "guaranteed",
					outcome: [
						{
							type: "item",
							itemUid: "ore",
							quantity: {
								min: 2,
								max: 3,
							},
							placement: "random",
							rules: [],
						},
					],
				},
			],
		},
	]);
	const container = document.createElement("div");
	document.body.append(container);
	const root = createRoot(container);
	const onChangeFn = vi.fn();
	const renderFn = async (value: ProductionDraft.OutcomeTable) =>
		act(async () =>
			root.render(
				<OutcomeControl
					value={value}
					onChangeFn={onChangeFn}
				/>,
			),
		);
	try {
		let current: ProductionDraft.OutcomeTable = initial;
		for (const [id, expectedType] of [
			[
				"space",
				"space",
			],
			[
				"space-previous",
				"space",
			],
			[
				"space-inventory",
				"space",
			],
			[
				"template",
				"template",
			],
			[
				"drop-local",
				"item",
			],
			[
				"drop-random",
				"item",
			],
		] as const) {
			await renderFn(current);
			const add = container.querySelector<HTMLButtonElement>(
				'[data-ui="EditorOutcomesCollection"] [data-ui="EditorCollectionAdd"]',
			);
			if (add === null) throw new Error("Missing outcome add button.");
			await act(async () => add.click());
			const option = document.querySelector<HTMLButtonElement>(
				`[data-ui="ActionMenuOption"][data-ui-id="${id}"]`,
			);
			if (option === null) throw new Error(`Missing ${id} outcome option.`);
			await act(async () => option.click());
			current = onChangeFn.mock.lastCall?.[0];
			expect(current[0].roll[0].outcome[0]).toEqual(initial[0].roll[0].outcome[0]);
			expect(current[0].roll[0].outcome.at(-1)?.type).toBe(expectedType);
		}
		expect(current[0].roll[0].outcome).toEqual([
			initial[0].roll[0].outcome[0],
			{
				type: "space",
				space: 0,
				rules: [],
			},
			{
				type: "space",
				space: "previous",
				rules: [],
			},
			{
				type: "space",
				space: {
					type: "inventory",
					templateUid: "default-template",
				},
				rules: [],
			},
			{
				type: "template",
				templateUid: "",
				rules: [],
			},
			{
				type: "item",
				itemUid: "",
				quantity: {
					min: 1,
					max: 1,
				},
				placement: "drop",
				rules: [],
			},
			{
				type: "item",
				itemUid: "",
				quantity: {
					min: 1,
					max: 1,
				},
				placement: "random",
				rules: [],
			},
		]);
		const local = current[0].roll[0].outcome[5];
		const random = current[0].roll[0].outcome[6];
		if (local.type !== "item" || random.type !== "item")
			throw new Error("Expected item drafts from both drop options.");
		expect(local.quantity).not.toBe(random.quantity);
		expect(local.rules).not.toBe(random.rules);
		expect(local.quantity).not.toBe(DraftDefaults.itemOutcome.quantity);
		expect(random.quantity).not.toBe(DraftDefaults.itemOutcome.quantity);
	} finally {
		await act(async () => root.unmount());
		container.remove();
	}
});

it("edits and clears the optional target space on a Template outcome", async () => {
	const initial = OutcomeTableSchema.parse([
		{
			weight: 1,
			rules: [],
			roll: [
				{
					type: "guaranteed",
					outcome: [
						{
							type: "template",
							templateUid: "default-template",
							space: 4,
							rules: [],
						},
					],
				},
			],
		},
	])[0];
	const container = document.createElement("div");
	document.body.append(container);
	const root = createRoot(container);
	const onChangeFn = vi.fn();
	const renderFn = async (value: typeof initial) =>
		act(async () =>
			root.render(
				<RollSetControl
					index={0}
					showWeight={false}
					initialRollIndex={0}
					initialOutcomeIndex={0}
					value={value}
					onChangeFn={onChangeFn}
				/>,
			),
		);
	try {
		await renderFn(initial);
		const spaceInput = Array.from(
			container.querySelectorAll<HTMLInputElement>('input[type="number"]'),
		).find((input) =>
			input.closest('[data-ui="EditorValueField"]')?.textContent?.startsWith("Target space"),
		);
		if (spaceInput === undefined) throw new Error("Missing Template target Space control.");
		expect(spaceInput.value).toBe("4");

		await changeInput(spaceInput, "9");
		const edited = onChangeFn.mock.lastCall?.[0];
		expect(edited.roll[0].outcome[0]).toEqual({
			type: "template",
			templateUid: "default-template",
			space: 9,
			rules: [],
		});

		await renderFn(edited);
		const clear = container.querySelector<HTMLButtonElement>('button[title="Clear"]');
		if (clear === null) throw new Error("Missing Template target Space clear button.");
		await act(async () => clear.click());
		const cleared = onChangeFn.mock.lastCall?.[0];
		expect(cleared.roll[0].outcome[0]).toEqual({
			type: "template",
			templateUid: "default-template",
			rules: [],
		});
	} finally {
		await act(async () => root.unmount());
		container.remove();
	}
});

it.each([
	"guaranteed",
	"chance",
] as const)("opens the exact drop in a %s roll on first form render", async (type) => {
	const drop = (itemUid: string) => ({
		itemUid,
		type: "item" as const,
		quantity: {
			min: 1,
			max: 1,
		},
		placement: "drop",
		rules: [
			{
				type: "enable",
				when: [
					{
						type: "exists",
						query: {
							distance: "far",
							selector: {
								type: "item",
								itemUid: "other",
							},
						},
					},
				],
			},
			{
				type: "enable",
				when: [
					"other",
					"permit",
				].map((itemUid) => ({
					type: "exists",
					query: {
						distance: "far",
						selector: {
							type: "item",
							itemUid,
						},
					},
				})),
			},
		],
	});
	const targetOutcomes = [
		drop("meat"),
		drop("bones"),
	];
	const roll =
		type === "chance"
			? {
					type,
					chance: 0.5,
					outcome: targetOutcomes,
				}
			: {
					type,
					outcome: targetOutcomes,
				};
	const value = OutcomeTableSchema.parse(
		Array.from(
			{
				length: 2,
			},
			() => ({
				weight: 1,
				rules: [],
				roll: [
					roll,
					roll,
					roll,
				],
			}),
		),
	);
	const container = document.createElement("div");
	document.body.append(container);
	const root = createRoot(container);
	try {
		await act(async () =>
			root.render(
				<OutcomeControl
					value={value}
					onChangeFn={() => {}}
				/>,
			),
		);
		expect(container.querySelector('[data-label="Outcome sets"]')?.textContent).toBe("1");
		expect(container.querySelector('[data-label="Outcome set 2 rolls"]')?.textContent).toBe(
			"2",
		);
		expect(container.querySelector('[data-label="Outcomes"]')?.textContent).toBe("1");
		expect(container.querySelector('[data-label="Item"]')?.textContent).toBe("bones");
		expect(container.querySelector('[data-label="Rules"]')?.textContent).toBe("1");
		expect(container.querySelector('[data-label="Rule 2 conditions"]')?.textContent).toBe("1");
		expect(container.querySelector('[data-label="Selected item"]')?.textContent).toBe("permit");
	} finally {
		await act(async () => root.unmount());
		container.remove();
	}
});

it("focuses and edits a set rule without changing the selected set's drops", async () => {
	const condition = (itemUid: string) => ({
		type: "exists",
		query: {
			distance: "far",
			selector: {
				type: "item",
				itemUid,
			},
		},
	});
	const value = OutcomeTableSchema.parse([
		{
			weight: 1,
			rules: [
				{
					type: "enable",
					when: [
						condition("other"),
					],
				},
				{
					type: "disable",
					when: [
						condition("other"),
						condition("permit"),
					],
				},
			],
			roll: [
				{
					type: "guaranteed",
					outcome: [
						{
							itemUid: "ore",
							type: "item",
							quantity: {
								min: 1,
								max: 1,
							},
							placement: "drop",
							rules: [],
						},
					],
				},
			],
		},
	])[0];
	const container = document.createElement("div");
	document.body.append(container);
	const root = createRoot(container);
	const onChangeFn = vi.fn();
	try {
		await act(async () =>
			root.render(
				<RollSetControl
					index={0}
					showWeight={false}
					value={value}
					initialRuleIndex={1}
					initialWhenIndex={1}
					onChangeFn={onChangeFn}
				/>,
			),
		);
		const rules = container.querySelector('[data-ui="EditorRulesCollection"]');
		expect(rules?.querySelector('[data-label="Set rules"]')?.textContent).toBe("1");
		expect(rules?.querySelector('[data-label="Rule 2 conditions"]')?.textContent).toBe("1");
		expect(rules?.querySelector('[data-label="Selected item"]')?.textContent).toBe("permit");
		await act(async () =>
			rules?.querySelector<HTMLButtonElement>('[data-ui="EditorCollectionRemove"]')?.click(),
		);
		const next = onChangeFn.mock.lastCall?.[0];
		expect(next.rules).toEqual([
			value.rules[0],
		]);
		expect(next.roll).toBe(value.roll);
	} finally {
		await act(async () => root.unmount());
		container.remove();
	}
});

it("adds independent roll drafts without sharing outcome arrays", async () => {
	const initial = OutcomeTableSchema.parse([
		{
			weight: 1,
			rules: [],
			roll: [
				{
					type: "guaranteed",
					outcome: [
						{
							type: "item",
							itemUid: "ore",
							quantity: {
								min: 1,
								max: 1,
							},
							placement: "drop",
							rules: [],
						},
					],
				},
			],
		},
	])[0];
	const container = document.createElement("div");
	document.body.append(container);
	const root = createRoot(container);
	const onChangeFn = vi.fn<(value: ProductionDraft.RollSet) => void>();
	const renderFn = async (value: ProductionDraft.RollSet) =>
		act(async () =>
			root.render(
				<RollSetControl
					index={0}
					showWeight={false}
					value={value}
					onChangeFn={onChangeFn}
				/>,
			),
		);
	try {
		let current: ProductionDraft.RollSet = initial;
		for (const id of [
			"chance",
			"guaranteed",
			"chance",
		]) {
			await renderFn(current);
			const add = container.querySelector<HTMLButtonElement>(
				'[data-ui="EditorRollsCollection"] [data-ui="EditorCollectionAdd"]',
			);
			if (add === null) throw new Error("Missing roll add button.");
			await act(async () => add.click());
			const option = document.querySelector<HTMLButtonElement>(
				`[data-ui="ActionMenuOption"][data-ui-id="${id}"]`,
			);
			if (option === null) throw new Error(`Missing ${id} roll option.`);
			await act(async () => option.click());
			current = onChangeFn.mock.lastCall![0];
			expect(current.roll.at(-1)?.type).toBe(id);
			expect(current.roll[0]).toEqual(initial.roll[0]);
		}
		expect(current.roll[1]).toEqual({
			type: "chance",
			chance: 0.5,
			outcome: [],
		});
		expect(current.roll[2]).toEqual({
			type: "guaranteed",
			outcome: [],
		});
		expect(current.roll[3]).toEqual(current.roll[1]);
		expect(current.roll[3]).not.toBe(current.roll[1]);
		expect(current.roll[3].outcome).not.toBe(current.roll[1].outcome);
		expect(current.roll[1].outcome).not.toBe(current.roll[2].outcome);
		expect(current.roll[1].outcome).not.toBe(DraftDefaults.rolls.chance.outcome);
		expect(current.roll[2].outcome).not.toBe(DraftDefaults.rolls.guaranteed.outcome);
	} finally {
		await act(async () => root.unmount());
		container.remove();
	}
});

it("removes the optional outcome table when its last set is deleted", async () => {
	const value = OutcomeTableSchema.parse([
		{
			rules: [],
			roll: [
				{
					type: "guaranteed",
					outcome: [
						{
							type: "space",
							space: 4,
							rules: [],
						},
					],
				},
			],
		},
	]);
	const container = document.createElement("div");
	document.body.append(container);
	const root = createRoot(container);
	const onChangeFn = vi.fn();
	try {
		await act(async () =>
			root.render(
				<OutcomeControl
					value={value}
					onChangeFn={onChangeFn}
				/>,
			),
		);
		const remove = container.querySelector<HTMLButtonElement>(
			'[data-ui="EditorOutcomeSetsCollection"] [data-ui="EditorCollectionRemove"]',
		);
		if (remove === null) throw new Error("Missing outcome set removal control.");
		await act(async () => remove.click());
		expect(onChangeFn).toHaveBeenCalledExactlyOnceWith(undefined);
		expect(value).toHaveLength(1);
	} finally {
		await act(async () => root.unmount());
		container.remove();
	}
});
