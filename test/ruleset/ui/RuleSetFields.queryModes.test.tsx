// @vitest-environment jsdom
import { act, useState, type ComponentProps } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import type { StudioCollectionSelector } from "~/studio-control/ui/StudioCollectionSelector";
import { RuleSetSchema } from "~/ruleset/schema/RuleSetSchema";

vi.mock("~/authoring-session/ui/useStudioProject", () => ({
	useStudioProject: () => ({
		config: {
			itemById: new Map(),
			spaces: [],
			atmospheres: [],
		},
	}),
}));
vi.mock("~/item-authoring/ui/useFormValidationFocus", () => ({
	useFormValidationFocus: () => undefined,
}));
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
vi.mock("~/studio-control/ui/StudioCollectionSelector", () => ({
	StudioCollectionSelector: (props: ComponentProps<typeof StudioCollectionSelector>) => {
		const [selected, setSelected] = useState(0);
		return (
			<section>
				{Array.from(
					{
						length: props.count,
					},
					(_, index) => (
						<button
							key={index}
							data-test-select={index}
							onClick={() => setSelected(index)}
						>
							Select Rule {index + 1}
						</button>
					),
				)}
				{props.addOptions?.map((option) => (
					<button
						key={option.id}
						data-test-add={option.id}
						onClick={() => {
							option.onSelectFn();
							setSelected(props.count);
						}}
					>
						{option.label}
					</button>
				))}
				{props.count > 0 ? (
					<>
						<button
							data-test="duplicate-rule"
							onClick={() => {
								props.onDuplicateFn?.(selected);
								setSelected(selected + 1);
							}}
						>
							Duplicate
						</button>
						{props.children(selected)}
					</>
				) : null}
			</section>
		);
	},
}));

import { RuleSetFields } from "~/ruleset/ui/RuleSetFields";

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

it("keeps Exists/Count/Range authoring and active Range intent while emitting only canonical bounds", async () => {
	const container = document.createElement("div");
	document.body.append(container);
	const root = createRoot(container);
	let current: RuleSetSchema.Type = {
		uid: "group",
		title: "Group",
		not: false,
		rules: [],
	};
	const Form = () => {
		const [value, setValue] = useState(current);
		current = value;
		return (
			<RuleSetFields
				value={value}
				validationIssues={[]}
				onChangeFn={setValue}
			/>
		);
	};
	const clickFn = async (selector: string) => {
		const button = container.querySelector<HTMLButtonElement>(selector);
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
		await clickFn('[data-test="choose-item"]');
		expect(current.rules[0]).toMatchObject({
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
		expect(current.rules[1]).toMatchObject({
			type: "range",
			min: 0,
			max: 0,
		});
		await clickFn('[data-test-add="range"]');
		await clickFn('[data-test="choose-item"]');
		const hint = container.querySelector<HTMLInputElement>('input[name="rule-hint-true"]');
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
		await clickFn('[data-test-select="1"]');
		await setNumberFn(0, "2");
		await clickFn('[data-test-select="2"]');
		await clickFn('[data-test="duplicate-rule"]');
		await setNumberFn(1, "4");
		await clickFn('[data-test-select="2"]');
		await setNumberFn(1, "6");
		const saved = RuleSetSchema.parse(current);
		expect(saved.rules).toHaveLength(4);
		expect(saved.rules[2]).toEqual({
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
			hintTrue: "Enough apples",
		});
		expect(saved.rules[3]).toEqual({
			...saved.rules[2],
			max: 4,
		});
	} finally {
		await act(async () => root.unmount());
		container.remove();
	}
});
