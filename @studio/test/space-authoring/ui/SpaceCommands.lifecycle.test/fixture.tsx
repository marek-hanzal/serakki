import { RegistryContext } from "@effect/atom-react";
import {
	createMemoryHistory,
	createRootRoute,
	createRoute,
	createRouter,
	Outlet,
	RouterProvider,
} from "@tanstack/react-router";
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { vi } from "vitest";

import { RendererAtomRegistry } from "~/application-runtime/atom/RendererAtomRegistry";
import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { StudioProjectAtom } from "~studio/authoring-session/atom/StudioProjectAtom";
import { StudioHostNavigationProvider } from "~studio/authoring-shell/ui/StudioHostNavigationProvider";
import { StudioShell } from "~studio/authoring-shell/ui/StudioShell";
import { releaseCurrentStudioBoardGameFx } from "~studio/studio-board/fx/releaseCurrentStudioBoardGameFx";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { serializeProjectFn } from "~studio/project-authoring/fn/serializeProjectFn";
import { createStudioProjectIdSpacesSpaceUidFormRouteFn } from "~studio/studio-entry/ui/createStudioProjectIdSpacesSpaceUidFormRouteFn";
import { createStudioProjectIdSpacesSpaceUidDetailSectionIdRouteFn } from "~studio/studio-entry/ui/createStudioProjectIdSpacesSpaceUidDetailSectionIdRouteFn";
import {
	studioTestPayload,
	studioTestResources,
} from "~test/project-authoring/support/studioTestPayload";
import { StudioEntryProvider } from "~studio/studio-entry/ui/StudioEntryProvider";

export const createFixtureFn = async ({
	initialPath,
	viewFn,
	onErrorFn,
}: {
	readonly initialPath: string;
	readonly onErrorFn?: (error: unknown) => void;
	readonly viewFn: () => ReactNode;
}) => {
	const project = {
		projectId: "space-a",
		title: studioTestPayload.config.meta.title,
		version: {
			major: 1,
			minor: 0,
		},
		createdAtMs: 1,
		updatedAtMs: 1,
		revision: 1,
		config: prepareGameConfigFn({
			...studioTestPayload.config,
			spaces: [
				...(studioTestPayload.config.spaces ?? []),
				{
					atmosphereUid: 301,
					mask: [],
					uid: 12003,
					title: "Existing New",
					width: 2,
					height: 2,
					board: [],
				},
				{
					atmosphereUid: 301,
					mask: [],
					uid: 12007,
					title: "Encoded B",
					width: 2,
					height: 2,
					board: [],
				},
			],
		}),
		resources: studioTestResources,
	};
	const releases = [
		"space-a",
		"space-b",
	].map((projectId) => {
		const atom = StudioProjectAtom(projectId);
		const releaseFn = RendererAtomRegistry.mount(atom);
		RendererAtomRegistry.set(atom, {
			replacement: {
				...project,
				projectId,
			},
		});
		return releaseFn;
	});
	const awaitIdleFn = vi.fn(async () => ({
		type: "success" as const,
		value: undefined,
	}));
	const refreshProjectFn = vi.fn(async () => ({
		type: "success" as const,
		value: serializeProjectFn({
			...project,
			revision: 2,
		}),
	}));
	vi.stubGlobal("serakkiStudio", {
		lifecycle: {
			readSimulationPauseFn: async () => ({
				revision: 0,
				paused: false,
			}),
			onSimulationPauseFn: () => () => undefined,
		},
		studio: {
			awaitIdleFn,
			refreshProjectFn,
		},
	});
	const leaveFn = vi.fn(async () => undefined);
	const rootRoute = createRootRoute({
		errorComponent: ({ error }) => {
			onErrorFn?.(error);
			return null;
		},
	});
	const rootRouteApp = createRoute({
		getParentRoute: () => rootRoute,
		id: "_app",
	});
	const studio = createRoute({
		getParentRoute: () => rootRouteApp,
		path: "/studio/$projectId",
		component: () => (
			<StudioShell>
				<Outlet />
			</StudioShell>
		),
	});
	const detailParams = createStudioProjectIdSpacesSpaceUidDetailSectionIdRouteFn(
		"/_app/studio/$projectId/spaces/$spaceUid/detail/$sectionId",
	).options.params;
	const formParams = createStudioProjectIdSpacesSpaceUidFormRouteFn(
		"/_app/studio/$projectId/spaces/$spaceUid/form",
	).options.params;
	const parseDetailFn = detailParams?.parse;
	const stringifyDetailFn = detailParams?.stringify;
	const parseFormFn = formParams?.parse;
	const stringifyFormFn = formParams?.stringify;
	if (
		parseDetailFn === undefined ||
		stringifyDetailFn === undefined ||
		parseFormFn === undefined ||
		stringifyFormFn === undefined
	)
		throw new Error("Missing native Space route params.");
	const detail = createRoute({
		getParentRoute: () => studio,
		path: "spaces/$spaceUid/detail/$sectionId",
		params: {
			parse: (raw) => parseDetailFn(raw),
			stringify: (params) => stringifyDetailFn(params),
		},
		component: viewFn,
	});
	const form = createRoute({
		getParentRoute: () => studio,
		path: "spaces/$spaceUid/form",
		params: {
			parse: (raw) => parseFormFn(raw),
			stringify: (params) => stringifyFormFn(params),
		},
		component: viewFn,
	});
	const router = createRouter({
		routeTree: rootRoute.addChildren([
			rootRouteApp.addChildren([
				studio.addChildren([
					detail,
					form.addChildren([
						createRoute({
							getParentRoute: () => form,
							path: "$sectionId",
						}),
					]),
					createRoute({
						getParentRoute: () => studio,
						path: "spaces",
						component: viewFn,
					}),
				]),
			]),
		]),
		history: createMemoryHistory({
			initialEntries: [
				initialPath,
			],
		}),
		defaultPendingMs: 60000,
	});
	await router.load();
	const host = document.createElement("div");
	document.body.append(host);
	const root = createRoot(host);
	await act(async () =>
		root.render(
			<RegistryContext.Provider value={RendererAtomRegistry}>
				<StudioHostNavigationProvider
					value={{
						leaveFn,
					}}
				>
					<StudioEntryProvider value="/studio/$projectId">
						<RouterProvider router={router} />
					</StudioEntryProvider>
				</StudioHostNavigationProvider>
			</RegistryContext.Provider>,
		),
	);
	return {
		router,
		navigateFn: (href: string) =>
			act(async () => {
				await router.navigate({
					href,
				});
			}),
		closeFn: async () => {
			await act(async () => root.unmount());
			await RendererRuntime.runPromise(releaseCurrentStudioBoardGameFx);
			for (const releaseFn of releases) releaseFn();
			host.remove();
			vi.unstubAllGlobals();
		},
	};
};
