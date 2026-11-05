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
import { constantConditions } from "~test/condition/support/constantConditions";
import { StudioShellNavigationContext } from "~/authoring-shell/ui/StudioShellNavigationContext";
import { readOutcomeConditionsFn } from "~/outcome/fn/readOutcomeConditionsFn";
import type { OutcomeSchema } from "~/outcome/schema/OutcomeSchema";
import type { ProductionDraft } from "~/production-authoring/type/ProductionDraft";
import { LineAuthoringContext } from "~/production-authoring/ui/LineAuthoringContext";
import { OutcomeControl } from "~/production-authoring/ui/OutcomeControl";
import { StudioFormPanels } from "~/studio-control/ui/StudioFormPanels";

vi.mock("~/authoring-session/ui/useStudioProject", () => ({
	useStudioProject: () => ({
		config: {
			itemById: new Map(),
			spaces: [],
			atmospheres: [],
		},
	}),
}));
vi.mock("~/authoring-form/ui/useStudioItemOptionLabel", () => ({
	useStudioItemOptionLabel: () => (uid: string, fallback: string) => uid || fallback,
}));
vi.mock("~/authoring-form/ui/StudioItemThumbnail", () => ({
	StudioItemThumbnail: () => null,
}));
vi.mock("~/authoring-form/ui/StudioItemSearchThumbnail", () => ({
	StudioItemSearchThumbnail: () => null,
}));
vi.mock("~/condition/ui/ConditionControl", () => ({
	ConditionControl: () => null,
}));
vi.mock("~/production-authoring/ui/OutcomeFields", () => ({
	OutcomeFields: ({
		value,
		onChangeFn,
	}: {
		value: OutcomeSchema.Type;
		onChangeFn: (value: OutcomeSchema.Type) => void;
	}) =>
		createElement(
			"button",
			{
				"data-ui": "SequenceLeafEditor",
				"data-disable": readOutcomeConditionsFn(value)?.disable,
				onClick: () =>
					onChangeFn({
						...value,
						disable: "condition:updated",
					}),
			},
			value.type,
		),
}));

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

it.each([
	"root",
	"weighted",
] as const)(
	"keeps the selected direct Outcome bound through edits and reordering at %s",
	async (location) => {
		const sequence: ProductionDraft.OutcomeSequence = {
			type: "sequence",
			outcome: [
				{
					type: "time",
					time: 60,
					enable: "condition:true",
					disable: "condition:first",
				},
				{
					type: "time",
					time: 120,
					enable: "condition:true",
					disable: "condition:second",
				},
			],
		};
		const initial: ProductionDraft.OutcomeTable =
			location === "root"
				? sequence
				: {
						type: "roll-set",
						sets: [
							{
								...sequence,
								weight: 3,
								enable: "condition:set-enable",
								disable: "condition:set-disable",
							},
						],
					};
		const onChangeFn = vi.fn<(next: ProductionDraft.OutcomeTable | undefined) => void>();
		const route = createRootRoute({
			component: () => {
				const [value, setValueFn] = useState<ProductionDraft.OutcomeTable | undefined>(
					initial,
				);
				return (
					<LineAuthoringContext
						value={{
							definitions: {
								uid: "author",
								conditions: constantConditions.conditions,
							},
							values: value ?? {},
							validationIssues: [],
							submissionAttempts: 0,
							selection: {
								outcomeSetIndex: location === "weighted" ? 0 : undefined,
								outcomeIndex: 1,
							},
						}}
					>
						<StudioFormPanels title="Line">
							<OutcomeControl
								value={value}
								onChangeFn={(next) => {
									onChangeFn(next);
									setValueFn(next);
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
		const container = document.createElement("div");
		document.body.append(container);
		const root = createRoot(container);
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
			const leaf = container.querySelector<HTMLButtonElement>(
				'[data-ui="SequenceLeafEditor"]',
			);
			expect(leaf?.dataset.disable).toBe("condition:second");
			expect(leaf?.closest<HTMLElement>('[data-ui="StudioFormPanel"]')?.dataset.uiDepth).toBe(
				location === "root" ? "2" : "4",
			);
			if (leaf === null) throw new Error("Missing selected direct Outcome.");
			await act(async () => leaf.click());
			const latestSequenceFn = () => {
				const latest = onChangeFn.mock.lastCall?.[0];
				const group = latest?.type === "roll-set" ? latest.sets[0] : latest;
				if (group?.type !== "sequence") throw new Error("Direct sequence was replaced.");
				return group;
			};
			expect(latestSequenceFn().outcome[0]).toBe(sequence.outcome[0]);
			expect(readOutcomeConditionsFn(latestSequenceFn().outcome[1])?.disable).toBe(
				"condition:updated",
			);
			const selected = container.querySelector(
				'[data-ui="StudioCollectionPanel"][data-ui-title="Outcomes"] [data-ui="StudioCollectionPanelOption"][data-ui-selected="true"]',
			);
			const up = selected?.querySelector<HTMLButtonElement>(
				'[data-ui="StudioCollectionMoveUp"]',
			);
			if (up === undefined || up === null)
				throw new Error("Missing selected Outcome reorder.");
			await act(async () => up.click());
			expect(readOutcomeConditionsFn(latestSequenceFn().outcome[0])?.disable).toBe(
				"condition:updated",
			);
			expect(latestSequenceFn().outcome[1]).toBe(sequence.outcome[0]);
			const selectedAfter = container.querySelector(
				'[data-ui="StudioCollectionPanel"][data-ui-title="Outcomes"] [data-ui="StudioCollectionPanelOption"][data-ui-selected="true"]',
			);
			expect(selectedAfter?.getAttribute("data-ui-index")).toBe("0");
			if (location === "weighted") {
				expect(latestSequenceFn()).toMatchObject({
					weight: 3,
					enable: "condition:set-enable",
					disable: "condition:set-disable",
				});
			}
		} finally {
			await act(async () => root.unmount());
			container.remove();
		}
	},
);
