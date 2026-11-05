// @vitest-environment jsdom
import {
	createMemoryHistory,
	createRootRoute,
	createRouter,
	RouterProvider,
} from "@tanstack/react-router";
import { act, useState } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";
import { StudioShellNavigationContext } from "~/authoring-shell/ui/StudioShellNavigationContext";
import type { OutcomeSchema } from "~/outcome/schema/OutcomeSchema";
import { readOutcomeConditionsFn } from "~/outcome/fn/readOutcomeConditionsFn";
import { LineAuthoringContext } from "~/production-authoring/ui/LineAuthoringContext";
import { OutcomeList } from "~/production-authoring/ui/OutcomeList";
import { StudioFormPanels } from "~/studio-control/ui/StudioFormPanels";
import { constantConditions } from "~test/condition/support/constantConditions";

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
	useStudioItemOptionLabel: () => (_uid: string, fallback: string) => fallback,
}));
vi.mock("~/authoring-form/ui/StudioItemThumbnail", () => ({
	StudioItemThumbnail: () => null,
}));
vi.mock("~/authoring-form/ui/StudioItemSearchThumbnail", () => ({
	StudioItemSearchThumbnail: () => null,
}));
vi.mock("~/authoring-form/ui/StudioItemReferenceControl", () => ({
	StudioItemReferenceControl: () => null,
}));
vi.mock("~/condition/ui/ConditionControl", () => ({
	ConditionControl: () => null,
}));
Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

it("chooses the Outcome capability before appending, resets abandoned creation, and preserves each variant through operation edits", async () => {
	let current: OutcomeSchema.Type[] = [];
	const changes = vi.fn();
	const Fixture = () => {
		const [value, setValueFn] = useState(current);
		return (
			<LineAuthoringContext
				value={{
					definitions: {
						uid: "author",
						conditions: constantConditions.conditions,
					},
					values: {
						outcome: value,
					},
					validationIssues: [],
					submissionAttempts: 0,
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
		await chooseFn("conditional-outcome");
		expect(changes).not.toHaveBeenCalled();
		const abandoned = buttonFn('[data-ui-id="conditional-drop-local"]');
		await act(async () => {
			buttonFn('[data-action="back to creation choices"]').click();
			abandoned.click();
		});
		expect(changes).not.toHaveBeenCalled();
		await chooseFn("outcome");
		expect(changes).not.toHaveBeenCalled();
		await clickFn('[data-action="return to line"]');
		await createFn();
		expect(document.querySelector('[data-ui-id="conditional-outcome"]')).not.toBeNull();
		await chooseFn("outcome");
		await chooseFn("drop-local");
		expect(current).toHaveLength(1);
		expect(readOutcomeConditionsFn(current[0])).toBeUndefined();
		await clickFn('[data-action="choose destination"]');
		await clickFn('[data-action="select destination previous"]');
		expect(current[0]).toMatchObject({
			destination: "previous",
		});
		expect(readOutcomeConditionsFn(current[0])).toBeUndefined();
		await clickFn('[data-action="return to line"]');
		await createFn();
		await chooseFn("conditional-outcome");
		await chooseFn("conditional-drop-local");
		expect(current).toHaveLength(2);
		expect(readOutcomeConditionsFn(current[1])).toEqual({
			enable: "condition:always",
			disable: "condition:never",
		});
		await clickFn('[data-action="choose destination"]');
		await clickFn('[data-action="select destination previous"]');
		expect(current[1]).toMatchObject({
			destination: "previous",
			enable: "condition:always",
			disable: "condition:never",
		});
		expect(readOutcomeConditionsFn(current[0])).toBeUndefined();
	} finally {
		await act(async () => root.unmount());
		host.remove();
	}
});
