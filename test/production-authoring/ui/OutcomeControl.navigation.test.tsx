import { constantConditions } from "~test/condition/support/constantConditions";
// @vitest-environment jsdom

import {
	createMemoryHistory,
	createRootRoute,
	createRouter,
	RouterProvider,
} from "@tanstack/react-router";
import { act, createElement, useState } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { StudioShellNavigationContext } from "~/authoring-shell/ui/StudioShellNavigationContext";
import type { ProductionDraft } from "~/production-authoring/type/ProductionDraft";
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
import { OutcomeControl } from "~/production-authoring/ui/OutcomeControl";

// This collection owns nested selection; FormSession tests own accepted Item persistence.
Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

it("keeps a set's outcomes and route-selected nested editors through Condition edits and moves", async () => {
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
	const roll = value.roll[0];
	roll.outcome = [
		...roll.outcome,
		structuredClone(roll.outcome[0]),
	];
	value.roll = [
		roll,
		structuredClone(roll),
		structuredClone(roll),
	];
	const initial = [
		structuredClone(value),
		value,
	];
	const container = document.createElement("div");
	document.body.append(container);
	const root = createRoot(container);
	const onChangeFn = vi.fn();
	const route = createRootRoute({
		component: () => {
			const [table, setTableFn] = useState<ProductionDraft.OutcomeTable>(initial);
			return (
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
					<OutcomeControl
						value={table}
						onChangeFn={(next) => {
							onChangeFn(next);
							setTableFn(next ?? []);
						}}
					/>
				</LineAuthoringContext>
			);
		},
	});
	const router = createRouter({
		routeTree: route,
		history: createMemoryHistory({
			initialEntries: [
				"/",
			],
		}),
	});
	await router.load();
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
		const disable = container.querySelector<HTMLButtonElement>(
			'[data-ui="OutcomeConditionsControl"] [data-label="Disable"]',
		);
		expect(disable?.textContent).toBe("condition:set-disable");
		if (disable === null) throw new Error("Missing set Disable Condition.");
		await act(async () => disable.click());
		const next = onChangeFn.mock.lastCall?.[0][1];
		expect(next.enable).toBe(value.enable);
		expect(next.disable).toBe("condition:updated");
		expect(next.roll).toBe(value.roll);
		const collectionFn = (ui: string) => {
			const collection = container.querySelector<HTMLElement>(`[data-ui="${ui}"]`);
			if (collection === null) throw new Error(`Missing collection ${ui}.`);
			return collection;
		};
		const selectedFn = (ui: string) => collectionFn(ui).querySelector("output")?.textContent;
		const moveFn = async (ui: string) => {
			const up = collectionFn(ui).querySelector<HTMLButtonElement>(
				'[data-ui="StudioCollectionMoveUp"]',
			);
			if (up === null) throw new Error("Missing move control.");
			await act(async () => up.click());
		};
		expect(selectedFn("StudioRollsCollection")).toBe("2");
		expect(selectedFn("StudioOutcomesCollection")).toBe("1");
		await moveFn("StudioOutcomeSetsCollection");
		expect(onChangeFn.mock.lastCall?.[0][0]).toBe(next);
		expect(selectedFn("StudioRollsCollection")).toBe("2");
		expect(selectedFn("StudioOutcomesCollection")).toBe("1");
		await moveFn("StudioRollsCollection");
		expect(onChangeFn.mock.lastCall?.[0][0].roll[1]).toBe(next.roll[2]);
		expect(selectedFn("StudioRollsCollection")).toBe("1");
		expect(selectedFn("StudioOutcomesCollection")).toBe("1");
	} finally {
		await act(async () => root.unmount());
		container.remove();
	}
});
