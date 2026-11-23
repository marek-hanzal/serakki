// long-file: 306 lines; one ConditionFields duplication/indent scenario; the bulk is the hoisted module mocks that vi.mock requires in the test file and a literal nested Condition.
import type { z } from "zod";
// @vitest-environment jsdom
import { act, useState, type ComponentProps } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import type { StudioAddChoice } from "~studio/studio-control/ui/StudioAddChoice";
import { ConditionSchema } from "~/condition/schema/ConditionSchema";
import { readConditionNodesFn } from "~/condition/fn/readConditionNodesFn";

vi.mock("~studio/authoring-session/ui/useStudioProject", () => ({
	useStudioProject: () => ({
		config: {
			itemById: new Map(),
			spaces: [],
			atmospheres: [],
		},
	}),
}));
vi.mock("~studio/item-authoring/ui/useFormSession", () => {
	const session = {
		submission: {
			attempt: 0,
			issues: [],
		},
		conditionRuleKeys: new WeakMap(),
	};
	return {
		useFormSession: () => session,
	};
});
vi.mock("~studio/authoring-session/ui/useStudioUidCreation", () => {
	const pending = [
		3001,
		3002,
		3003,
		3004,
		3005,
		3006,
		3007,
		3008,
		3009,
		3010,
		3011,
		3012,
	];
	const issueFn = () => {
		const uid = pending.shift();
		if (uid === undefined)
			throw new Error("Condition editor exhausted its explicit fixture UIDs.");
		return uid;
	};
	return {
		useStudioUidCreation: () => ({
			createFn: (accept: (uid: number) => void) => accept(issueFn()),
			createManyFn: (count: number, accept: (uids: number[]) => void) =>
				accept(
					Array.from(
						{
							length: count,
						},
						issueFn,
					),
				),
		}),
	};
});
vi.mock("~studio/production-authoring/ui/QueryDistanceControl", () => ({
	QueryDistanceControl: () => null,
}));
vi.mock("~studio/production-authoring/ui/SelectorControl", () => ({
	SelectorControl: ({
		onChangeFn,
	}: {
		onChangeFn: (value: { type: "item"; itemUid: number }) => void;
	}) => (
		<button
			data-test="choose-item"
			onClick={() =>
				onChangeFn({
					type: "item",
					itemUid: 101,
				})
			}
		>
			Choose Item
		</button>
	),
}));
vi.mock("~studio/studio-control/ui/StudioChoiceControl", () => ({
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
vi.mock("~studio/studio-control/ui/StudioAddChoice", () => ({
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

import { ConditionFields } from "~studio/condition/ui/ConditionFields";

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

it("keeps exact Rule settings through duplication and successive nested indents in the admitted Condition", async () => {
	const container = document.createElement("div");
	document.body.append(container);
	const root = createRoot(container);
	let current: z.infer<typeof ConditionSchema> = {
		uid: 1001,
		title: "Apple requirement",
		root: {
			type: "group",
			uid: 1101,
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
				submittedIssues={[]}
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
					itemUid: 101,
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
					itemUid: 101,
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
