import {
	createMemoryHistory,
	createRootRoute,
	createRoute,
	createRouter,
	RouterProvider,
} from "@tanstack/react-router";
import { act, useEffect } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, vi } from "vitest";
import { SearchInput } from "~/primitive/ui/SearchInput";
import { createStudioProjectIdItemsListViewFn } from "~studio/studio-entry/ui/createStudioProjectIdItemsListViewFn";

vi.mock("~studio/item-authoring/ui/List", () => ({
	List: (props: {
		readonly query: string;
		readonly inputQuery?: string;
		readonly onQueryChangeFn: (value: string) => void;
	}) => (
		<>
			<SearchInput
				value={props.inputQuery ?? props.query}
				onValueChangeFn={props.onQueryChangeFn}
			/>
			<output>{props.query}</output>
		</>
	),
}));
vi.mock("~studio/authoring-shell/ui/useStudioShellNavigation", () => ({
	useStudioShellNavigation: () => ({
		enabled: true,
		canNavigateFn: () => true,
	}),
}));

const cleanups: Array<() => Promise<void>> = [];
afterEach(async () => {
	for (const cleanupFn of cleanups.splice(0)) await cleanupFn();
	vi.useRealTimers();
	vi.unstubAllGlobals();
});

export const createFixtureFn = async () => {
	vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
	const rootRoute = createRootRoute();
	const appRoute = createRoute({
		getParentRoute: () => rootRoute,
		id: "_app",
	});
	const projectRoute = createRoute({
		getParentRoute: () => appRoute,
		path: "/studio/$projectId",
	});
	const items = createRoute({
		getParentRoute: () => projectRoute,
		path: "items/list",
		validateSearch: (
			search,
		): {
			query: string;
		} => ({
			query: typeof search.query === "string" ? search.query : "",
		}),
		...createStudioProjectIdItemsListViewFn("/_app/studio/$projectId/items/list"),
	});
	const history = createMemoryHistory({
		initialEntries: [
			"/studio/one/items/list?query=initial",
		],
	});
	const router = createRouter({
		routeTree: rootRoute.addChildren([
			appRoute.addChildren([
				projectRoute.addChildren([
					items,
				]),
			]),
		]),
		history,
		defaultPendingMs: 0,
	});
	await router.load();
	const container = document.createElement("div");
	document.body.append(container);
	const root = createRoot(container);
	cleanups.push(async () => {
		await act(async () => root.unmount());
		history.destroy();
		container.remove();
	});
	// Studio admits navigation through an asynchronous passive blocker.
	const Guard = () => {
		useEffect(
			() =>
				history.block({
					blockerFn: async () => false,
					enableBeforeUnload: false,
				}),
			[],
		);
		return null;
	};
	await act(async () =>
		root.render(
			<>
				<RouterProvider router={router} />
				<Guard />
			</>,
		),
	);
	vi.useFakeTimers({
		toFake: [
			"setTimeout",
			"clearTimeout",
		],
	});
	const inputFn = () => {
		const input = container.querySelector("input");
		if (input === null) throw new Error("Missing search input.");
		return input;
	};
	return {
		history,
		container,
		inputFn,
		typeFn: (value: string) =>
			act(async () => {
				const input = inputFn();
				Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")!.set!.call(
					input,
					value,
				);
				input.dispatchEvent(
					new Event("input", {
						bubbles: true,
					}),
				);
			}),
		advanceFn: (ms: number) => act(async () => vi.advanceTimersByTimeAsync(ms)),
		queryFn: () => new URLSearchParams(history.location.search).get("query"),
	};
};
