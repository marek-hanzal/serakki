// @vitest-environment jsdom
import { act, useState, type ComponentProps } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import type { StudioAddChoice } from "~/studio-control/ui/StudioAddChoice";
import { ConditionSchema } from "~/condition/schema/ConditionSchema";
import { readConditionNodesFn } from "~/condition/fn/readConditionNodesFn";

vi.mock("~/authoring-session/ui/useStudioProject", () => ({
	useStudioProject: () => ({
		config: {
			itemById: new Map(),
			spaces: [],
			atmospheres: [],
		},
	}),
}));
vi.mock("~/production-authoring/ui/useLineAuthoring", () => ({
	useLineAuthoring: () => ({
		submissionAttempts: 0,
	}),
}));
vi.mock("~/application-runtime/service/RendererRuntime", () => {
	let group = 0;
	return {
		RendererRuntime: {
			runSync: () => `group-${++group}`,
		},
	};
});
vi.mock("~/production-authoring/ui/QueryDistanceControl", () => ({
	QueryDistanceControl: () => null,
}));
vi.mock("~/production-authoring/ui/SelectorControl", () => ({
	SelectorControl: ({
		onChangeFn,
	}: {
		onChangeFn: (value: { type: "item"; itemUid: string }) => void;
	}) => (
		<button
			data-test="choose-item"
			onClick={() =>
				onChangeFn({
					type: "item",
					itemUid: "apple",
				})
			}
		>
			Choose Item
		</button>
	),
}));
vi.mock("~/studio-control/ui/StudioChoiceControl", () => ({
	StudioChoiceControl: ({
		label,
		onChangeFn,
	}: {
		label: string;
		onChangeFn: (value: string) => void;
	}) => (
		<button
			data-test-choice={label}
			onClick={() => onChangeFn("not")}
		>
			{label}
		</button>
	),
}));
vi.mock("~/studio-control/ui/StudioAddChoice", () => ({
	StudioAddChoice: (props: ComponentProps<typeof StudioAddChoice>) =>
		props.options.map((option) => (
			<button
				key={option.id}
				data-test-add={option.id}
				onClick={option.onSelectFn}
			>
				{option.label}
			</button>
		)),
}));

import { ConditionFields } from "~/condition/ui/ConditionFields";

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

it("keeps exact Rule settings through duplication and successive nested indents in the admitted Condition", async () => {
	const container = document.createElement("div");
	document.body.append(container);
	const root = createRoot(container);
	let current: ConditionSchema.Type = {
		uid: "condition",
		title: "Apple requirement",
		root: {
			type: "group",
			uid: "initial-group",
			title: "",
			operator: "and",
			children: [],
		},
	};
	const rulesFn = () =>
		readConditionNodesFn(current.root).flatMap(({ node }) =>
			node.type === "group"
				? []
				: [
						node,
					],
		);
	const Form = () => {
		const [value, setValue] = useState(current);
		current = value;
		return (
			<ConditionFields
				value={value}
				validationIssues={[]}
				onChangeFn={setValue}
			/>
		);
	};
	const clickFn = async (selector: string, row?: number) => {
		const scope =
			row === undefined
				? container
				: container.querySelectorAll('[data-ui-kind="rule"]')[row];
		const button = scope?.querySelector<HTMLButtonElement>(selector);
		if (!button) throw new Error(`Missing editor action: ${selector}`);
		await act(async () => button.click());
	};
	const setNumberFn = async (index: number, value: string) => {
		const input = container.querySelectorAll<HTMLInputElement>(
			'[data-ui="RuleFields"] input[type="number"]',
		)[index];
		const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
		if (!input || !setValue) throw new Error("Missing active count-bound editor.");
		await act(async () => {
			setValue.call(input, value);
			input.dispatchEvent(
				new Event("input", {
					bubbles: true,
				}),
			);
		});
	};
	try {
		await act(async () => root.render(<Form />));
		await clickFn('[data-test-add="exists"]');
		expect(current.root.type).toBe("range");
		await clickFn('[data-test="choose-item"]');
		expect(rulesFn()[0]).toMatchObject({
			type: "range",
			min: 1,
			query: {
				selector: {
					itemUid: "apple",
				},
			},
		});
		await clickFn('[data-test-add="count"]');
		await clickFn('[data-test="choose-item"]');
		await setNumberFn(0, "0");
		expect(rulesFn()[1]).toMatchObject({
			type: "range",
			min: 0,
			max: 0,
		});
		await clickFn('[data-test-add="range"]');
		await clickFn('[data-test="choose-item"]');
		const hint = container.querySelector<HTMLInputElement>('input[name="rule-hint"]');
		const setValue = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set;
		if (!hint || !setValue) throw new Error("Missing Rule hint editor.");
		await act(async () => {
			setValue.call(hint, "Enough apples");
			hint.dispatchEvent(
				new Event("input", {
					bubbles: true,
				}),
			);
		});
		await clickFn('[data-ui="RuleFields"] [data-test-choice="This requirement…"]');
		await clickFn('[data-action^="edit "]', 1);
		await setNumberFn(0, "2");
		await clickFn('[data-action^="edit "]', 2);
		await clickFn('[data-action="duplicate collection entry"]', 2);
		await clickFn('[data-action^="edit "]', 3);
		await setNumberFn(1, "4");
		await clickFn('[data-action^="edit "]', 2);
		await setNumberFn(1, "6");
		await clickFn('[data-action="indent condition row"]:enabled', 2);
		await clickFn('[data-action="indent condition row"]:enabled', 1);
		expect(current.root).toMatchObject({
			children: [
				{
					type: "range",
				},
				{
					type: "group",
					children: [
						{
							min: 2,
						},
						{
							max: 6,
						},
					],
				},
				{
					type: "range",
				},
			],
		});
		await clickFn('[data-action="indent condition row"]:enabled', 2);
		expect(
			container.querySelectorAll('[data-ui-kind="rule"]')[2]?.getAttribute("data-ui-depth"),
		).toBe("2");
		await clickFn(
			'[data-ui="ConditionConnector"][data-ui-depth="1"] [data-action="change and group operator"]',
		);
		expect(current.root).toMatchObject({
			children: [
				{},
				{
					operator: "or",
				},
				{},
			],
		});
		const nestedGroup = container.querySelectorAll('[data-ui-kind="group"]')[1];
		const negate = nestedGroup?.querySelector<HTMLButtonElement>(
			'[data-action="negate condition row"]',
		);
		if (negate === undefined || negate === null)
			throw new Error("Missing nested group negation.");
		await act(async () => negate.click());
		await clickFn('[data-action="outdent condition row"]:enabled', 2);
		expect(rulesFn()[2]?.not).toBe(false);
		await clickFn('[data-action="negate condition row"]', 2);
		const saved = readConditionNodesFn(ConditionSchema.parse(current).root).flatMap(
			({ node }) =>
				node.type === "group"
					? []
					: [
							node,
						],
		);
		expect(saved).toHaveLength(4);
		expect(saved[2]).toEqual({
			type: "range",
			min: 1,
			max: 6,
			query: {
				distance: "far",
				selector: {
					type: "item",
					itemUid: "apple",
				},
			},
			not: true,
			hint: "Enough apples",
		});
		expect(saved[3]).toEqual({
			...saved[2],
			max: 4,
		});
	} finally {
		await act(async () => root.unmount());
		container.remove();
	}
});
