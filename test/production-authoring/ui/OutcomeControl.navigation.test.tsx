import { constantConditions } from "~test/condition/support/constantConditions";
// @vitest-environment jsdom

import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { OutcomeTableSchema } from "~/outcome/schema/OutcomeTableSchema";

vi.mock("~/authoring-form/ui/StudioItemThumbnail", () => ({
	StudioItemThumbnail: () => null,
}));
vi.mock("~/authoring-form/ui/StudioItemSearchThumbnail", () => ({
	StudioItemSearchThumbnail: () => null,
}));
vi.mock("~/item-authoring/ui/useFormValidationFocus", () => ({
	useFormValidationFocus: () => undefined,
}));
vi.mock("~/item-authoring/ui/useFormValidationIssues", () => ({
	useFormValidationIssues: () => [],
}));
vi.mock("~/authoring-session/ui/useStudioProject", () => ({
	useStudioProject: () => ({
		config: {
			items: {},
			itemById: new Map(),
			spaces: [
				{
					atmosphereUid: "atmosphere:default",
					uid: "default-space",
					title: "Default Space",
					width: 2,
					height: 2,
					board: [],
				},
			],
		},
	}),
}));
vi.mock("~/authoring-form/ui/useStudioItemOptionLabel", () => ({
	useStudioItemOptionLabel: () => (id: string, fallback: string) => id || fallback,
}));
vi.mock("~/authoring-form/ui/useStudioItemSearchOptions", () => ({
	useStudioItemSearchOptions: () => ({
		items: {},
		options: [],
	}),
}));

vi.mock("~/studio-control/ui/StudioSearchCombobox", () => ({
	StudioSearchCombobox: ({ label, value }: { label: string; value: string }) =>
		createElement(
			"output",
			{
				"data-label": label,
			},
			value,
		),
}));
vi.mock("~/condition/ui/ConditionControl", () => ({
	ConditionControl: ({
		label,
		value,
		onChangeFn,
	}: {
		label: string;
		value: string;
		onChangeFn: (uid: string) => void;
	}) =>
		createElement(
			"button",
			{
				"data-label": label,
				onClick: () => onChangeFn("condition:updated"),
			},
			value,
		),
}));

import { LineAuthoringContext } from "~/production-authoring/ui/LineAuthoringContext";
import { RollSetControl } from "~/production-authoring/ui/RollSetControl";

// This leaf owns the selected set update; FormSession tests own live draft subscriptions.
Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

it("edits a set's Condition without changing the selected set's outcomes", async () => {
	const value = OutcomeTableSchema.parse([
		{
			weight: 1,
			enable: "condition:set-enable",
			disable: "condition:set-disable",
			roll: [
				{
					type: "guaranteed",
					outcome: [
						{
							subject: "item" as const,
							itemUid: "ore",
							type: "item",
							quantity: {
								min: 1,
								max: 1,
							},
							placement: "drop",
							enable: "condition:leaf-enable",
							disable: "condition:leaf-disable",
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
				<LineAuthoringContext
					value={{
						definitions: {
							uid: "author",
							ruleSets: constantConditions.ruleSets,
							conditions: constantConditions.conditions,
						},
						values: value,
						validationIssues: [],
						submissionAttempts: 0,
						selection: {
							outcomeSetIndex: 1,
							outcomeRollIndex: 2,
							outcomeIndex: 1,
							ruleIndex: 1,
							whenIndex: 1,
						},
					}}
				>
					<RollSetControl
						index={0}
						showWeight={false}
						value={value}
						onChangeFn={onChangeFn}
					/>
				</LineAuthoringContext>,
			),
		);
		const disable = container.querySelector<HTMLButtonElement>(
			'[data-ui="OutcomeConditionsControl"] [data-label="Disable"]',
		);
		expect(disable?.textContent).toBe("condition:set-disable");
		if (disable === null) throw new Error("Missing set Disable Condition.");
		await act(async () => disable.click());
		const next = onChangeFn.mock.lastCall?.[0];
		expect(next.enable).toBe(value.enable);
		expect(next.disable).toBe("condition:updated");
		expect(next.roll).toBe(value.roll);
	} finally {
		await act(async () => root.unmount());
		container.remove();
	}
});
