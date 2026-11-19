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
import type { StudioFileRouteId } from "~studio/studio-entry/type/StudioFileRouteId";
import { SearchInput } from "~studio/ui/ui/SearchInput";

interface CatalogProps {
	readonly query: string;
	readonly inputQuery?: string;
	readonly filter?: string;
	readonly view?: string;
	readonly onQueryChangeFn: (value: string) => void;
	readonly onFilterChangeFn?: (value: "unused") => void;
	readonly onViewChangeFn?: (value: "with-note") => void;
}

// Real route factories bind the input; catalog algorithms have their owning lower-layer proofs.
function Catalog(props: CatalogProps) {
	return (
		<>
			<SearchInput
				value={props.inputQuery ?? props.query}
				onValueChangeFn={props.onQueryChangeFn}
			/>
			<output>{props.query}</output>
			<button
				data-ui="TestFilter"
				type="button"
				onClick={() =>
					props.onFilterChangeFn?.("unused") ?? props.onViewChangeFn?.("with-note")
				}
			>
				Filter
			</button>
		</>
	);
}

vi.mock("~studio/image-authoring/ui/StudioImageManager", () => ({
	StudioImageManager: Catalog,
}));
vi.mock("~studio/artwork-authoring/ui/StudioArtworkManager", () => ({
	StudioArtworkManager: Catalog,
}));
vi.mock("~studio/item-authoring/ui/List", () => ({
	List: Catalog,
}));
// These tests own query admission; the Item filter lifecycle has its real-Shell suite.
vi.mock("~studio/authoring-shell/ui/useStudioShellNavigation", () => ({
	useStudioShellNavigation: () => ({
		enabled: true,
		canNavigateFn: () => true,
	}),
}));

import { createStudioProjectIdImagesIndexViewFn } from "~studio/studio-entry/ui/createStudioProjectIdImagesIndexViewFn";
import { createStudioProjectIdArtworkIndexViewFn } from "~studio/studio-entry/ui/createStudioProjectIdArtworkIndexViewFn";
import { createStudioProjectIdItemsListViewFn } from "~studio/studio-entry/ui/createStudioProjectIdItemsListViewFn";

const cleanups: Array<() => Promise<void>> = [];
afterEach(async () => {
	for (const cleanupFn of cleanups.splice(0)) await cleanupFn();
	vi.useRealTimers();
	vi.unstubAllGlobals();
});

type FixtureHost =
	StudioFileRouteId<
		"/desktop/studio/$projectId" | "/studio-demo/studio/$projectId"
	> extends `/${infer Host}/studio/$projectId`
		? Host
		: never;

export const createFixtureFn = async (
	family: "images" | "artwork" | "items" = "images",
	host: FixtureHost = "desktop",
	beforeMountBlockerFn?: (href: string) => Promise<boolean>,
) => {
	vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
	const base = `/${host}/studio/$projectId` as const;
	const path = family === "items" ? "items/list" : family;
	const rootRoute = createRootRoute();
	const projectRoute = createRoute({
		getParentRoute: () => rootRoute,
		path: base,
	});
	const images = createRoute({
		getParentRoute: () => projectRoute,
		path: "images",
		validateSearch: (
			search,
		): {
			query: string;
			filter: string;
		} => ({
			query: typeof search.query === "string" ? search.query : "",
			filter: typeof search.filter === "string" ? search.filter : "all",
		}),
	});
	const artwork = createRoute({
		getParentRoute: () => projectRoute,
		path: "artwork",
		validateSearch: images.options.validateSearch,
	});
	const items = createRoute({
		getParentRoute: () => projectRoute,
		path: "items/list",
		validateSearch: (
			search,
		): {
			query: string;
			view: string;
		} => ({
			query: typeof search.query === "string" ? search.query : "",
			view: typeof search.view === "string" ? search.view : "name",
		}),
		...createStudioProjectIdItemsListViewFn(`${base}/items/list`),
	});
	const imageIndex = createRoute({
		getParentRoute: () => images,
		path: "/",
		...createStudioProjectIdImagesIndexViewFn(`${base}/images/`),
	});
	const artworkIndex = createRoute({
		getParentRoute: () => artwork,
		path: "/",
		...createStudioProjectIdArtworkIndexViewFn(`${base}/artwork/`),
	});
	const history = createMemoryHistory({
		initialEntries: [
			`/${host}/studio/one/${path}?query=initial&${family === "items" ? "view=name" : "filter=all"}`,
		],
	});
	const router = createRouter({
		routeTree: rootRoute.addChildren([
			projectRoute.addChildren([
				images.addChildren([
					imageIndex,
				]),
				artwork.addChildren([
					artworkIndex,
				]),
				items,
			]),
		]),
		history,
		defaultPendingMs: 0,
	});
	await router.load();
	const stopBeforeMountFn =
		beforeMountBlockerFn === undefined
			? () => undefined
			: history.block({
					enableBeforeUnload: false,
					blockerFn: ({ nextLocation }) => beforeMountBlockerFn(nextLocation.href),
				});
	const container = document.createElement("div");
	document.body.append(container);
	const root = createRoot(container);
	let mounted = true;
	const unmountFn = async () => {
		if (mounted) {
			await act(async () => root.unmount());
			mounted = false;
		}
	};
	cleanups.push(async () => {
		await unmountFn();
		stopBeforeMountFn();
		history.destroy();
		container.remove();
	});
	// Match the Studio's existing passive async admission boundary.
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
	const typeFn = (value: string) =>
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
		});
	const advanceFn = (ms: number) => act(async () => vi.advanceTimersByTimeAsync(ms));
	const queryFn = () => new URLSearchParams(history.location.search).get("query");
	return {
		router,
		history,
		container,
		inputFn,
		typeFn,
		advanceFn,
		queryFn,
		unmountFn,
		path,
		host,
		images,
		artwork,
	};
};
