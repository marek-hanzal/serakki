// @vitest-environment jsdom
import type { z } from "zod";

import {
	createMemoryHistory,
	createRootRoute,
	createRouter,
	RouterProvider,
} from "@tanstack/react-router";
import { act, createElement, useState } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { timeConditions } from "~test/condition/support/timeConditions";
import { StudioShellNavigationContext } from "~studio/authoring-shell/ui/StudioShellNavigationContext";
import type { OutcomeSchema } from "~/outcome/schema/OutcomeSchema";
import type { ProductionDraft } from "~studio/production-authoring/type/ProductionDraft";
import { LineAuthoringContext } from "~studio/production-authoring/ui/LineAuthoringContext";
import { OutcomeControl } from "~studio/production-authoring/ui/OutcomeControl";
import { StudioFormPanels } from "~studio/studio-control/ui/StudioFormPanels";

vi.mock("~studio/authoring-session/ui/useStudioProject", () => ({
	useStudioProject: () => ({
		config: {
			itemById: new Map(),
			spaces: [],
			atmospheres: [],
		},
	}),
}));
vi.mock("~studio/authoring-form/ui/useStudioItemOptionLabel", () => ({
	useStudioItemOptionLabel: () => (uid: number, fallback: string) =>
		uid === 0 ? fallback : String(uid),
}));
vi.mock("~studio/authoring-form/ui/StudioItemThumbnail", () => ({
	StudioItemThumbnail: () => null,
}));
vi.mock("~studio/authoring-form/ui/StudioItemSearchThumbnail", () => ({
	StudioItemSearchThumbnail: () => null,
}));
vi.mock("~studio/condition/ui/ConditionControl", () => ({
	ConditionControl: () => null,
}));
vi.mock("~studio/production-authoring/ui/OutcomeFields", () => ({
	OutcomeFields: ({
		value,
		onChangeFn,
	}: {
		value: z.infer<typeof OutcomeSchema>;
		onChangeFn: (value: z.infer<typeof OutcomeSchema>) => void;
	}) =>
		createElement(
			"button",
			{
				"data-ui": "SequenceLeafEditor",
				"data-available": value.available,
				onClick: () =>
					onChangeFn({
						...value,
						available: 1005,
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
					timeOfDayMs: 3_600_000,
					available: 1006,
				},
				{
					type: "time",
					timeOfDayMs: 7_200_000,
					available: 1007,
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
								available: 1001,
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
								uid: 101,
								conditions: timeConditions({
									daytime: 1001,
									daytimeRuleSet: 1002,
									nighttime: 1003,
									nighttimeRuleSet: 1004,
								}).conditions,
							},
							values: value ?? {},
							validationIssues: [],
							submission: {
								attempt: 0,
								issues: [],
							},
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
			expect(leaf?.dataset.available).toBe("1007");
			if (leaf === null) throw new Error("Missing selected direct Outcome.");
			await act(async () => leaf.click());
			const latestSequenceFn = () => {
				const latest = onChangeFn.mock.lastCall?.[0];
				const group = latest?.type === "roll-set" ? latest.sets[0] : latest;
				if (group?.type !== "sequence") throw new Error("Direct sequence was replaced.");
				return group;
			};
			expect(latestSequenceFn().outcome[0]).toBe(sequence.outcome[0]);
			expect(latestSequenceFn().outcome[1].available).toBe(1005);
			const selected = container.querySelector(
				'[data-ui="StudioCollectionPanel"][data-ui-title="Outcomes"] [data-ui="StudioCollectionPanelOption"][data-ui-selected="true"]',
			);
			const up = selected?.querySelector<HTMLButtonElement>(
				'[data-ui="StudioCollectionMoveUp"]',
			);
			if (up === undefined || up === null)
				throw new Error("Missing selected Outcome reorder.");
			await act(async () => up.click());
			expect(latestSequenceFn().outcome[0].available).toBe(1005);
			expect(latestSequenceFn().outcome[1]).toBe(sequence.outcome[0]);
			const selectedAfter = container.querySelector(
				'[data-ui="StudioCollectionPanel"][data-ui-title="Outcomes"] [data-ui="StudioCollectionPanelOption"][data-ui-selected="true"]',
			);
			expect(selectedAfter?.getAttribute("data-ui-index")).toBe("0");
			if (location === "weighted") {
				expect(latestSequenceFn()).toMatchObject({
					weight: 3,
					available: 1001,
				});
			}
		} finally {
			await act(async () => root.unmount());
			container.remove();
		}
	},
);
