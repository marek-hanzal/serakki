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
import type { AtmosphereLightingSchema } from "~/atmosphere/schema/AtmosphereLightingSchema";
import { StudioShellNavigationContext } from "~studio/authoring-shell/ui/StudioShellNavigationContext";
import { StudioFormPanels } from "~studio/studio-control/ui/StudioFormPanels";
import { AtmosphereTimelineFields } from "~studio/atmosphere-authoring/ui/AtmosphereTimelineFields";

vi.mock("~studio/authoring-session/ui/useStudioUidCreation", () => {
	const rejectFn = () => {
		throw new Error("Editing an existing blend must not allocate a new phase UID.");
	};
	return {
		useStudioUidCreation: () =>
			({
				createFn: rejectFn,
				createManyFn: rejectFn,
				error: undefined,
			}) satisfies ReturnType<
				typeof import("~studio/authoring-session/ui/useStudioUidCreation").useStudioUidCreation
			>,
	};
});

vi.mock("~studio/atmosphere-authoring/ui/AtmospherePreview", () => ({
	AtmospherePreview: () => null,
}));
vi.mock("~studio/atmosphere-authoring/ui/AtmosphereLightingFields", () => ({
	AtmosphereLightingFields: () => null,
}));

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

it("rejects overlapping transitions and retains the accepted duration until a valid edit", async () => {
	const initial: AtmosphereLightingSchema.Type = {
		shadowCapacity: 1,
		phases: [
			0,
			21_600_000,
		].map((timeOfDayMs, index) => ({
			uid: 1001 + index,
			title: `Phase ${index}`,
			timeOfDayMs,
			blend: {
				durationMs: 0,
			},
			frame: {
				maxBrightness: 1,
				bloom: 0,
				saturation: 1,
				board: {
					color: "#FFFFFF",
					intensity: 0.5,
				},
				items: {
					color: "#FFFFFF",
					intensity: 0.5,
				},
			},
		})),
	};
	let current = initial;
	const Fixture = () => {
		const [value, setValueFn] = useState(initial);
		current = value;
		return (
			<StudioFormPanels title="Atmosphere">
				<AtmosphereTimelineFields
					value={value}
					initialPhaseUid={1002}
					onChangeFn={setValueFn}
				/>
			</StudioFormPanels>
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
	const buttonFn = (action: string) => {
		const button = host.querySelector<HTMLButtonElement>(`[data-action="${action}"]`);
		if (button === null) throw new Error(`Missing ${action} control.`);
		return button;
	};
	const durationFn = () => {
		const input = host.querySelector<HTMLInputElement>('[data-ui="AtmosphereBlendDuration"]');
		if (input === null) throw new Error("Missing transition duration.");
		return input;
	};
	const commitDurationFn = async (text: string) => {
		const input = durationFn();
		const setValueFn = Object.getOwnPropertyDescriptor(
			HTMLInputElement.prototype,
			"value",
		)?.set;
		if (setValueFn === undefined) throw new Error("Missing native input setter.");
		await act(async () => input.focus());
		await act(async () => {
			setValueFn.call(input, text);
			input.dispatchEvent(
				new Event("input", {
					bubbles: true,
				}),
			);
		});
		await act(async () => input.blur());
	};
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
		const trigger = buttonFn("open atmosphere transition");
		await act(async () => trigger.click());
		expect(current).toBe(initial);
		const panel = durationFn().closest('[data-ui="StudioFormPanel"]');

		await commitDurationFn("06:00");
		expect(current.phases[1].blend).toEqual({
			durationMs: 21_600_000,
		});
		expect(durationFn().value).toBe("06:00");
		expect(durationFn().closest('[data-ui="StudioFormPanel"]')).toBe(panel);

		const accepted = current;
		await commitDurationFn("06:01");
		expect(current).toBe(accepted);
		expect(durationFn().dataset.uiInvalid).toBe("true");
		await commitDurationFn("00:00");
		expect(durationFn().dataset.uiInvalid).toBe("false");
		expect(current.phases[1].blend).toEqual({
			durationMs: 0,
		});
	} finally {
		await act(async () => root.unmount());
		host.remove();
	}
});
