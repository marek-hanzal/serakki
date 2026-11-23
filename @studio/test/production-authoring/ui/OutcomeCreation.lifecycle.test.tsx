// @vitest-environment jsdom
import type { z } from "zod";
import {
	createMemoryHistory,
	createRootRoute,
	createRouter,
	RouterProvider,
} from "@tanstack/react-router";
import { act, useState } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { StudioShellNavigationContext } from "~studio/authoring-shell/ui/StudioShellNavigationContext";
import type { OutcomeSchema } from "~/outcome/schema/OutcomeSchema";
import { LineAuthoringContext } from "~studio/production-authoring/ui/LineAuthoringContext";
import { OutcomeList } from "~studio/production-authoring/ui/OutcomeList";
import { StudioFormPanels } from "~studio/studio-control/ui/StudioFormPanels";
import { timeConditions } from "~test/condition/support/timeConditions";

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
	useStudioItemOptionLabel: () => (_uid: number, fallback: string) => fallback,
}));
vi.mock("~studio/authoring-form/ui/StudioItemThumbnail", () => ({
	StudioItemThumbnail: () => null,
}));
vi.mock("~studio/authoring-form/ui/StudioItemSearchThumbnail", () => ({
	StudioItemSearchThumbnail: () => null,
}));
vi.mock("~studio/authoring-form/ui/StudioItemReferenceControl", () => ({
	StudioItemReferenceControl: () => null,
}));
vi.mock("~studio/condition/ui/ConditionControl", () => ({
	ConditionControl: ({ onChangeFn }: { onChangeFn: (value: number | undefined) => void }) => (
		<>
			<button
				data-action="assign availability"
				onClick={() => onChangeFn(1001)}
			>
				Assign
			</button>
			<button
				data-action="clear availability"
				onClick={() => onChangeFn(undefined)}
			>
				Clear
			</button>
		</>
	),
}));
Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

it("retires abandoned creation and preserves optional availability through operation edits", async () => {
	let current: z.infer<typeof OutcomeSchema>[] = [];
	const changes = vi.fn();
	const Fixture = () => {
		const [value, setValueFn] = useState(current);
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
					values: {
						outcome: value,
					},
					validationIssues: [],
					submission: {
						attempt: 0,
						issues: [],
					},
					selection: {},
				}}
			>
				<StudioFormPanels title="Line">
					<OutcomeList
						inline
						value={value}
						onChangeFn={(next) => {
							current = next;
							changes(next);
							setValueFn(next);
						}}
					/>
				</StudioFormPanels>
			</LineAuthoringContext>
		);
	};
	const router = createRouter({
		routeTree: createRootRoute({
			component: Fixture,
		}),
		history: createMemoryHistory({
			initialEntries: [
				"/",
			],
		}),
	});
	await router.load();
	const host = document.createElement("div");
	document.body.append(host);
	const root = createRoot(host);
	const buttonFn = (selector: string) => {
		const button = document.querySelector<HTMLButtonElement>(selector);
		if (button === null) throw new Error(`Missing ${selector}`);
		return button;
	};
	const clickFn = async (selector: string) => act(async () => buttonFn(selector).click());
	const createFn = async () =>
		clickFn(
			'[data-action="open collection add options"], [data-action="create collection entry"]',
		);
	const chooseFn = async (id: string) =>
		clickFn(`[data-ui="StudioAddChoiceOption"][data-ui-id="${id}"]`);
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
		await createFn();
		expect(changes).not.toHaveBeenCalled();
		const abandoned = buttonFn('[data-ui-id="drop-local"]');
		await act(async () => {
			buttonFn('[data-action="return to line"]').click();
			abandoned.click();
		});
		expect(changes).not.toHaveBeenCalled();
		await createFn();
		await chooseFn("drop-local");
		expect(current).toHaveLength(1);
		expect(current[0].available).toBeUndefined();
		await clickFn('[data-action="assign availability"]');
		await clickFn('[data-action="choose destination"]');
		await clickFn('[data-action="select destination previous"]');
		expect(current[0]).toMatchObject({
			destination: "previous",
			available: 1001,
		});
		await clickFn('[data-action="clear availability"]');
		await clickFn('[data-action="choose destination"]');
		await clickFn('[data-action="select destination origin"]');
		expect(current[0]).toHaveProperty("destination", undefined);
		expect(current[0].available).toBeUndefined();
	} finally {
		await act(async () => root.unmount());
		host.remove();
	}
});
