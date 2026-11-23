// long-file: 316 lines; one OutcomeControl nested-selection scenario; the bulk is the module mocks, the Item-rooted form session and a literal roll-set plan driven through edits, moves and a failed-Save submission on route invalidation.
import { timeConditions } from "~test/condition/support/timeConditions";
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
import { StudioShellNavigationContext } from "~studio/authoring-shell/ui/StudioShellNavigationContext";
import type { ProductionDraft } from "~studio/production-authoring/type/ProductionDraft";
import { OutcomePlanSchema } from "~/outcome/schema/OutcomePlanSchema";

const form = vi.hoisted(
	(): {
		session: unknown;
	} => ({
		session: undefined,
	}),
);
vi.mock("~studio/item-authoring/ui/useFormSession", () => ({
	useFormSession: () => form.session,
}));
vi.mock("~studio/authoring-form/ui/StudioItemThumbnail", () => ({
	StudioItemThumbnail: () => null,
}));
vi.mock("~studio/authoring-form/ui/StudioItemSearchThumbnail", () => ({
	StudioItemSearchThumbnail: () => null,
}));
vi.mock("~studio/authoring-session/ui/useStudioProject", () => ({
	useStudioProject: () => ({
		config: {
			atmospheres: [],
			items: {},
			itemById: new Map(),
			spaces: [
				{
					atmosphereUid: 301,
					uid: 201,
					title: "Default Space",
					width: 2,
					height: 2,
					board: [],
				},
			],
		},
	}),
}));
vi.mock("~studio/authoring-form/ui/useStudioItemOptionLabel", () => ({
	useStudioItemOptionLabel: () => (id: number, fallback: string) =>
		id === 0 ? fallback : String(id),
}));
vi.mock("~studio/authoring-form/ui/useStudioItemSearchOptions", () => ({
	useStudioItemSearchOptions: () => ({
		items: {},
		options: [],
	}),
}));

vi.mock("~studio/studio-control/ui/StudioSearchCombobox", () => ({
	StudioSearchCombobox: ({ label, value }: { label: string; value: string }) =>
		createElement(
			"output",
			{
				"data-label": label,
			},
			value,
		),
}));
vi.mock("~studio/condition/ui/ConditionControl", () => ({
	ConditionControl: ({
		label,
		value,
		onChangeFn,
	}: {
		label: string;
		value: number;
		onChangeFn: (uid: number) => void;
	}) =>
		createElement(
			"button",
			{
				"data-label": label,
				onClick: () => onChangeFn(1005),
			},
			value,
		),
}));

import { OutcomeControl } from "~studio/production-authoring/ui/OutcomeControl";
import { StudioFormPanels } from "~studio/studio-control/ui/StudioFormPanels";

// This collection owns nested selection; FormSession tests own accepted Item persistence.
Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

it("keeps a set's outcomes and route-selected nested editors through Condition edits and moves", async () => {
	const parsed = OutcomePlanSchema.parse({
		type: "roll-set",
		sets: [
			{
				type: "roll",
				weight: 1,
				available: 1001,
				roll: [
					{
						chance: 100,
						outcome: [
							{
								subject: "item" as const,
								itemUid: 102,
								type: "item",
								quantity: {
									min: 1,
									max: 1,
								},
								placement: "drop",
								available: 1003,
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
			const [table, setTableFn] = useState<ProductionDraft.OutcomeTable>(initial);
			const [attempt, setAttemptFn] = useState(0);
			invalidateFn = () => setAttemptFn((current) => current + 1);
			const issues =
				attempt === 0
					? []
					: [
							{
								path: [
									"production",
									"lines",
									0,
									"outcome",
									"sets",
									0,
									"roll",
									1,
									"chance",
								],
								message: "Chance must be between 0 and 100%.",
							},
						];
			form.session = {
				value: {
					uid: 101,
					title: "Producer",
					conditions: timeConditions({
						daytime: 1001,
						daytimeRuleSet: 1002,
						nighttime: 1003,
						nighttimeRuleSet: 1004,
					}).conditions,
					production: {
						lines: [
							{
								uid: 1,
								title: "",
								input: [],
								runtimeMs: 0,
								outcome: table,
							},
						],
					},
				},
				validationIssues: issues,
				submission: {
					attempt,
					issues,
				},
				selection: {
					outcomeSetIndex: 1,
					outcomeRollIndex: 2,
					outcomeIndex: 1,
				},
			};
			return (
				<StudioFormPanels title="Line">
					<OutcomeControl
						path={[
							"production",
							"lines",
							0,
							"outcome",
						]}
						value={table}
						onChangeFn={(next) => {
							onChangeFn(next);
							setTableFn(next);
						}}
					/>
				</StudioFormPanels>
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
		const available = container.querySelector<HTMLButtonElement>(
			'[data-ui="StudioOutcomeSetFields"] [data-label="Available"]',
		);
		expect(available?.textContent).toBe("1001");
		if (available === null) throw new Error("Missing set Available Condition.");
		await act(async () => available.click());
		const next = onChangeFn.mock.lastCall?.[0].sets[1];
		expect(next.available).toBe(1005);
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
		await moveFn(1, available);
		expect(onChangeFn.mock.lastCall?.[0].sets[0]).toBe(next);
		expect(onChangeFn.mock.lastCall?.[0].sets[1]).toBe(initial.sets[0]);
		expect(selectedFn(3)).toBe("2");
		expect(selectedFn(5)).toBe("1");
		const leafAvailable = container.querySelector<HTMLButtonElement>(
			'[data-ui="StudioOutcomeFields"] [data-label="Available"]',
		);
		if (leafAvailable === null) throw new Error("Missing leaf Available Condition.");
		await moveFn(3, leafAvailable);
		expect(onChangeFn.mock.lastCall?.[0].sets[0].roll[1]).toBe(next.roll[2]);
		expect(selectedFn(3)).toBe("1");
		expect(selectedFn(5)).toBe("1");
		await act(async () => leafAvailable.click());
		expect(onChangeFn.mock.lastCall?.[0].sets[0].roll[1].outcome[1].available).toBe(1005);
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
