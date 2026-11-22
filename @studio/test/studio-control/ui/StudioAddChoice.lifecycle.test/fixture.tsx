import {
	createMemoryHistory,
	createRootRoute,
	createRoute,
	createRouter,
	Outlet,
	RouterProvider,
} from "@tanstack/react-router";
import { act, useState } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, vi } from "vitest";
import { StudioShellNavigationContext } from "~studio/authoring-shell/ui/StudioShellNavigationContext";
import { StudioAddChoice } from "~studio/studio-control/ui/StudioAddChoice";
import type { useStudioAddChoiceController } from "~studio/studio-control/ui/useStudioAddChoiceController";
import type { StudioAddChoiceOption } from "~studio/studio-control/type/StudioAddChoiceOption";

// The mock factory reads this state lazily; Vitest cannot export a `vi.hoisted` binding.
export const observed: {
	current?: useStudioAddChoiceController.Output;
} = {};
vi.mock("~studio/studio-control/ui/useStudioAddChoiceController", async (importOriginalFn) => {
	const original =
		await importOriginalFn<
			typeof import("~studio/studio-control/ui/useStudioAddChoiceController")
		>();
	return {
		useStudioAddChoiceController: (props: useStudioAddChoiceController.Props) => {
			const result = original.useStudioAddChoiceController(props);
			observed.current = result;
			return result;
		},
	};
});

Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
const cleanups: Array<() => Promise<void>> = [];
afterEach(async () => {
	for (const cleanupFn of cleanups.splice(0)) await cleanupFn();
	observed.current = undefined;
	document.body.replaceChildren();
});

export const mountFn = async (
	initial: readonly StudioAddChoiceOption[],
	awayLoaderFn = async () => {},
) => {
	let publishFn: (options: readonly StudioAddChoiceOption[]) => void = () => {
		throw new Error("Not mounted.");
	};
	const Form = () => {
		const [options, setOptionsFn] = useState(initial);
		publishFn = setOptionsFn;
		return (
			<StudioAddChoice
				title="Add a Rule"
				options={options}
			/>
		);
	};
	const rootRoute = createRootRoute({
		component: () => (
			<StudioShellNavigationContext
				value={{
					enabled: true,
					canNavigateFn: () => true,
				}}
			>
				<Outlet />
			</StudioShellNavigationContext>
		),
	});
	const router = createRouter({
		routeTree: rootRoute.addChildren([
			createRoute({
				getParentRoute: () => rootRoute,
				path: "/form",
				component: Form,
			}),
			createRoute({
				getParentRoute: () => rootRoute,
				path: "/away",
				loader: awayLoaderFn,
				component: () => null,
			}),
		]),
		history: createMemoryHistory({
			initialEntries: [
				"/form",
			],
		}),
		defaultPendingMs: 60000,
	});
	await router.load();
	const host = document.createElement("div");
	document.body.append(host);
	const root = createRoot(host);
	cleanups.push(async () => {
		await act(async () => root.unmount());
		host.remove();
	});
	await act(async () => root.render(<RouterProvider router={router} />));
	const trigger = host.querySelector<HTMLButtonElement>('[data-ui="StudioAddChoiceTrigger"]');
	if (trigger === null) throw new Error("Missing add trigger.");
	const openFn = async () => {
		await act(async () => trigger.click());
	};
	return {
		router,
		trigger,
		openFn,
		publishFn: (options: readonly StudioAddChoiceOption[]) => publishFn(options),
	};
};
export const optionFn = (id: string, onSelectFn = vi.fn()): StudioAddChoiceOption => ({
	id,
	label: id,
	description: id,
	icon: null,
	onSelectFn,
});
const overlayFn = () => {
	const overlay = document.querySelector<HTMLDivElement>('[data-ui="StudioAddChoiceBackdrop"]');
	if (overlay === null) throw new Error("Missing choice overlay.");
	return overlay;
};
export const choiceFn = (id: string) => {
	const button = document.querySelector<HTMLButtonElement>(
		`[data-ui="StudioAddChoiceOption"][data-ui-id="${id}"]`,
	);
	if (button === null) throw new Error("Missing choice.");
	return button;
};
export const keyFn = async (key: string, repeat = false) => {
	await act(async () =>
		overlayFn().dispatchEvent(
			new KeyboardEvent("keydown", {
				key,
				repeat,
				bubbles: true,
				cancelable: true,
			}),
		),
	);
};
