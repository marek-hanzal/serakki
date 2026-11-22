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

interface CatalogProps {
	readonly query: string;
	readonly inputQuery?: string;
	readonly filter?: string;
	readonly onQueryChangeFn: (value: string) => void;
	readonly onFilterChangeFn?: (value: "unused") => void;
}

// Real route views bind the input; catalog algorithms have their owning lower-layer proofs.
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
				onClick={() => props.onFilterChangeFn?.("unused")}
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
// These tests own query admission; the catalog filter lifecycle has its real-Shell suite.
vi.mock("~studio/authoring-shell/ui/useStudioShellNavigation", () => ({
	useStudioShellNavigation: () => ({
		enabled: true,
		canNavigateFn: () => true,
	}),
}));

import { Route as ArtworkRoute } from "~studio/@routes/_app/studio/$projectId/artwork";
import { Route as ImagesRoute } from "~studio/@routes/_app/studio/$projectId/images";
import { StudioVisualManagerRoute } from "~studio/resource-authoring/ui/StudioVisualManagerRoute";
import { ListRoute } from "~studio/item-authoring/ui/ListRoute";

const cleanups: Array<() => Promise<void>> = [];
afterEach(async () => {
	for (const cleanupFn of cleanups.splice(0)) await cleanupFn();
	vi.useRealTimers();
	vi.unstubAllGlobals();
});

export const createFixtureFn = async (
	family: "images" | "artwork" | "items" = "images",
	beforeMountBlockerFn?: (href: string) => Promise<boolean>,
) => {
	vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
	const base = "/studio/$projectId";
	const path = family === "items" ? "items/list" : family;
	const rootRoute = createRootRoute();
	const rootRouteApp = createRoute({
		getParentRoute: () => rootRoute,
		id: "_app",
	});
	const projectRoute = createRoute({
		getParentRoute: () => rootRouteApp,
		path: base,
	});
	const images = createRoute({
		getParentRoute: () => projectRoute,
		path: "images",
		validateSearch: ImagesRoute.options.validateSearch,
	});
	const artwork = createRoute({
		getParentRoute: () => projectRoute,
		path: "artwork",
		validateSearch: ArtworkRoute.options.validateSearch,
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
		component: ListRoute,
	});
	const imageIndex = createRoute({
		getParentRoute: () => images,
		path: "/",
		component: () => (
			<StudioVisualManagerRoute
				type="image"
				projectId={projectRoute.useParams().projectId}
				search={images.useSearch()}
			/>
		),
	});
	const artworkIndex = createRoute({
		getParentRoute: () => artwork,
		path: "/",
		component: () => (
			<StudioVisualManagerRoute
				type="artwork"
				projectId={projectRoute.useParams().projectId}
				search={artwork.useSearch()}
			/>
		),
	});
	const history = createMemoryHistory({
		initialEntries: [
			`/studio/one/${path}?query=initial${family === "items" ? "" : "&filter=all"}`,
		],
	});
	const router = createRouter({
		routeTree: rootRoute.addChildren([
			rootRouteApp.addChildren([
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
		images,
		artwork,
	};
};
