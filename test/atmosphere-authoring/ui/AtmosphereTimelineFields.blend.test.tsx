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
import { StudioShellNavigationContext } from "~/authoring-shell/ui/StudioShellNavigationContext";
import { StudioFormPanels } from "~/studio-control/ui/StudioFormPanels";
import { AtmosphereTimelineFields } from "~/atmosphere-authoring/ui/AtmosphereTimelineFields";

vi.mock("~/atmosphere-authoring/ui/AtmospherePreview", () => ({
	AtmospherePreview: () => null,
}));
vi.mock("~/atmosphere-authoring/ui/AtmosphereLightingFields", () => ({
	AtmosphereLightingFields: () => null,
}));

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);

it("rejects overlapping transitions and retains the accepted duration when the front is disabled", async () => {
	const initial: AtmosphereLightingSchema.Type = {
		shadowCapacity: 1,
		frames: [
			0,
			360,
		].map((time, index) => ({
			uid: `point-${index}`,
			title: `Point ${index}`,
			time,
			blend: {
				duration: 0,
				angle: null,
				irregularity: 0,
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
					initialPointUid="point-1"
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
		const pointDepth = Number(
			trigger.closest('[data-ui="StudioFormPanel"]')?.getAttribute("data-ui-depth"),
		);
		await act(async () => trigger.click());
		expect(durationFn().value).toBe("00:00");
		expect(current).toBe(initial);
		const panel = durationFn().closest('[data-ui="StudioFormPanel"]');
		expect(Number(panel?.getAttribute("data-ui-depth"))).toBe(pointDepth + 1);

		await commitDurationFn("00:45");
		expect(current.frames[1].blend).toEqual({
			duration: 45,
			angle: null,
			irregularity: 0,
		});
		await act(async () => buttonFn("enable atmosphere front").click());
		expect(current.frames[1].blend).toEqual({
			duration: 45,
			angle: 18,
			irregularity: 0,
		});
		expect(buttonFn("disable atmosphere front").closest('[data-ui="StudioFormPanel"]')).toBe(
			panel,
		);
		await act(async () => buttonFn("disable atmosphere front").click());
		expect(current).toEqual({
			...initial,
			frames: [
				initial.frames[0],
				{
					...initial.frames[1],
					blend: {
						duration: 45,
						angle: null,
						irregularity: 0,
					},
				},
			],
		});

		const accepted = current;
		await commitDurationFn("06:01");
		expect(current).toBe(accepted);
		expect(durationFn().dataset.uiInvalid).toBe("true");
		expect(durationFn().closest('[data-ui="StudioValueField"]')?.textContent).toContain(
			"The transition must fit between 00:00 and 06:00.",
		);
		await commitDurationFn("00:00");
		expect(durationFn().dataset.uiInvalid).toBe("false");
		expect(current.frames[1].blend).toEqual({
			duration: 0,
			angle: null,
			irregularity: 0,
		});
	} finally {
		await act(async () => root.unmount());
		host.remove();
	}
});
