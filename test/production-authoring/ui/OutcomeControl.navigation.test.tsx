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
vi.mock("~/authoring-session/ui/useStudioProject", () => ({
	useStudioProject: () => ({
		config: {
			atmospheres: [],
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
import { StudioFormPanels } from "~/studio-control/ui/StudioFormPanels";

// This collection owns nested selection; FormSession tests own accepted Item persistence.
Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

it("keeps a set's outcomes and route-selected nested editors through Condition edits and moves", async () => {
	const parsed = OutcomeTableSchema.parse({
		type: "roll-set",
		sets: [
			{
				type: "roll",
				weight: 1,
				enable: "condition:set-enable",
				disable: "condition:set-disable",
				roll: [
					{
						chance: 1,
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
		],
	});
	if (parsed.type !== "roll-set") throw new Error("Expected weighted outcomes.");
	const value = parsed.sets[0];
	if (value.type !== "roll") throw new Error("Expected a Roll alternative.");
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
	const initial: ProductionDraft.OutcomeTable = {
		type: "roll-set",
		sets: [
			structuredClone(value),
			value,
		],
	};
	const container = document.createElement("div");
	document.body.append(container);
	const root = createRoot(container);
	const onChangeFn = vi.fn();
	let invalidateFn: (() => void) | undefined;
	const route = createRootRoute({
		component: () => {
			const [table, setTableFn] = useState<ProductionDraft.OutcomeTable | undefined>(initial);
			const [attempt, setAttemptFn] = useState(0);
			invalidateFn = () => setAttemptFn((current) => current + 1);
			return (
				<LineAuthoringContext
					value={{
						definitions: {
							uid: "author",
							conditions: constantConditions.conditions,
						},
						values: table ?? {},
						validationIssues:
							attempt === 0
								? []
								: [
										{
											path: [
												"sets",
												0,
												"roll",
												1,
												"chance",
											],
											message: "Chance must be between 0 and 100%.",
										},
									],
						submissionAttempts: attempt,
						selection: {
							outcomeSetIndex: 1,
							outcomeRollIndex: 2,
							outcomeIndex: 1,
							ruleIndex: 1,
							whenIndex: 1,
						},
					}}
				>
					<StudioFormPanels title="Line">
						<OutcomeControl
							value={table}
							onChangeFn={(next) => {
								onChangeFn(next);
								setTableFn(next);
							}}
						/>
					</StudioFormPanels>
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
		const next = onChangeFn.mock.lastCall?.[0].sets[1];
		expect(next.enable).toBe(value.enable);
		expect(next.disable).toBe("condition:updated");
		expect(next.roll).toBe(value.roll);
		const selectedRowFn = (depth: number) =>
			container.querySelector<HTMLElement>(
				`[data-ui="StudioFormPanel"][data-ui-depth="${depth}"] [data-ui="StudioCollectionPanelOption"][data-ui-selected="true"][data-ui-present="true"]`,
			);
		const selectedFn = (depth: number) => selectedRowFn(depth)?.dataset.uiIndex;
		const moveFn = async (depth: number, queuedChange?: HTMLButtonElement) => {
			const up =
				selectedRowFn(depth)?.querySelector<HTMLButtonElement>(
					'[data-ui="StudioCollectionMoveUp"]',
				) ?? null;
			if (up === null) throw new Error("Missing move control.");
			await act(async () => {
				up.click();
				queuedChange?.click();
			});
		};
		expect(selectedFn(3)).toBe("2");
		expect(selectedFn(5)).toBe("1");
		await moveFn(1, disable);
		expect(onChangeFn.mock.lastCall?.[0].sets[0]).toBe(next);
		expect(onChangeFn.mock.lastCall?.[0].sets[1]).toBe(initial.sets[0]);
		expect(selectedFn(3)).toBe("2");
		expect(selectedFn(5)).toBe("1");
		const leafDisable = container.querySelector<HTMLButtonElement>(
			'[data-ui="StudioOutcomeFields"] [data-label="Disable"]',
		);
		if (leafDisable === null) throw new Error("Missing leaf Disable Condition.");
		await moveFn(3, leafDisable);
		expect(onChangeFn.mock.lastCall?.[0].sets[0].roll[1]).toBe(next.roll[2]);
		expect(selectedFn(3)).toBe("1");
		expect(selectedFn(5)).toBe("1");
		await act(async () => leafDisable.click());
		expect(onChangeFn.mock.lastCall?.[0].sets[0].roll[1].outcome[1].disable).toBe(
			"condition:updated",
		);
		expect(onChangeFn.mock.lastCall?.[0].sets[0].roll[1].outcome[0]).toBe(
			next.roll[2].outcome[0],
		);
		for (let attempt = 0; attempt < 2; attempt++) {
			const home = container.querySelector<HTMLButtonElement>(
				'[data-ui="StudioFormDetailPanel"] [data-action="return to line"]',
			);
			if (home === null) throw new Error("Missing root breadcrumb");
			await act(async () => home.click());
			await act(async () => {
				await new Promise((resolve) => setTimeout(resolve, 350));
			});
			expect(container.querySelector('[data-ui="StudioOutcomeSetFields"]')).toBeNull();
			await act(async () => invalidateFn?.());
			expect(container.querySelector('[data-ui="StudioOutcomeSetFields"]')).not.toBeNull();
			expect(selectedFn(3)).toBe("1");
			expect(container.textContent).toContain("Chance must be between 0 and 100%.");
		}
	} finally {
		await act(async () => root.unmount());
		container.remove();
	}
});
