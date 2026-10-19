import {
	createMemoryHistory,
	createRootRoute,
	createRoute,
	createRouter,
	Outlet,
	RouterProvider,
	useRouterState,
} from "@tanstack/react-router";
import { act, type ComponentProps, type MouseEventHandler, useLayoutEffect, useRef } from "react";
import { createRoot } from "react-dom/client";
import { vi } from "vitest";
import { EditorPageHelp } from "~/authoring-shell/ui/EditorPageHelp";
import { TranslationTestProvider } from "~test/support/TranslationTestProvider";

const observed = vi.hoisted(() => new Map<string, MouseEventHandler<HTMLButtonElement>>());
vi.mock("~/ui/ui/LinkButton", async (importOriginalFn) => {
	const original = await importOriginalFn<typeof import("~/ui/ui/LinkButton")>();
	return {
		...original,
		LinkButton: (
			props: ComponentProps<typeof original.LinkButton> & {
				readonly "data-ui"?: string;
			},
		) => {
			if (props["data-ui"] !== undefined && props.onClick !== undefined)
				observed.set(props["data-ui"], props.onClick);
			return <original.LinkButton {...props} />;
		},
	};
});
Reflect.set(globalThis, "IS_REACT_ACT_ENVIRONMENT", true);
const roots: Array<ReturnType<typeof createRoot>> = [];
export const cleanupFn = async () => {
	await act(async () => {
		for (const root of roots.splice(0)) root.unmount();
	});
	document.body.replaceChildren();
};
export const buttonFn = (marker: "EditorPageHelpOpen" | "EditorPageHelpClose") => {
	const button = document.querySelector<HTMLButtonElement>(`[data-ui="${marker}"]`);
	if (button === null) throw new Error("Missing " + marker);
	return button;
};
export const readClickFn = (marker: "EditorPageHelpOpen" | "EditorPageHelpClose") => {
	const handler = observed.get(marker);
	if (handler === undefined) throw new Error("Missing retained " + marker);
	return handler;
};
// Real React events invoke retained callbacks in one stack, without fabricated event internals.
export const invokeRetainedFn = async (
	...handlers: ReadonlyArray<MouseEventHandler<HTMLButtonElement>>
) => {
	const host = document.createElement("div");
	document.body.append(host);
	const root = createRoot(host);
	try {
		await act(async () =>
			root.render(
				<>
					{handlers.map((handler, index) => (
						<button
							key={index}
							type="button"
							onClick={handler}
						>
							Invoke retained callback
						</button>
					))}
				</>,
			),
		);
		await act(async () => {
			for (const button of host.querySelectorAll("button")) button.click();
		});
	} finally {
		await act(async () => root.unmount());
		host.remove();
	}
};
export const mountFn = async (waitingLoaderFn?: () => Promise<void>) => {
	observed.clear();
	const Frame = () => {
		const page = useRouterState({
			select: (state) => (state.resolvedLocation ?? state.location).pathname,
		});
		const fieldRef = useRef<HTMLInputElement>(null);
		useLayoutEffect(() => {
			fieldRef.current?.focus();
		}, [
			page,
		]);
		return (
			<>
				<EditorPageHelp
					content={<p>Guidance</p>}
					title="Page guidance"
				/>
				<input
					ref={fieldRef}
					data-ui="DestinationField"
				/>
				<Outlet />
			</>
		);
	};
	const rootRoute = createRootRoute({
		component: Frame,
	});
	const first = createRoute({
		getParentRoute: () => rootRoute,
		path: "/a",
	});
	const second = createRoute({
		getParentRoute: () => rootRoute,
		path: "/b",
	});
	const waiting = createRoute({
		getParentRoute: () => rootRoute,
		path: "/waiting",
		loader: waitingLoaderFn,
	});
	const router = createRouter({
		routeTree: rootRoute.addChildren([
			first,
			second,
			waiting,
		]),
		history: createMemoryHistory({
			initialEntries: [
				"/a",
			],
		}),
	});
	await router.load();
	const container = document.createElement("div");
	document.body.append(container);
	const root = createRoot(container);
	roots.push(root);
	await act(async () =>
		root.render(
			<TranslationTestProvider>
				<RouterProvider router={router} />
			</TranslationTestProvider>,
		),
	);
	await vi.waitFor(() => {
		if (router.state.status !== "idle" || router.state.resolvedLocation === undefined)
			throw new Error("Route is not committed.");
	});
	return {
		router,
		container,
	};
};
export const openFn = async () => {
	const trigger = buttonFn("EditorPageHelpOpen");
	trigger.focus();
	await act(async () => trigger.click());
	return trigger;
};
