import { RegistryContext } from "@effect/atom-react";
import {
	createMemoryHistory,
	createRootRoute,
	createRoute,
	createRouter,
	Outlet,
	RouterProvider,
} from "@tanstack/react-router";
import { act } from "react";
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
import { StudioMcp } from "~studio/authoring-mcp/ui/StudioMcp";
import type { StudioMcpOverviewSchema } from "~studio/authoring-mcp/schema/StudioMcpOverviewSchema";
import {
	studioTestPayload,
	studioTestResources,
} from "~test/project-authoring/support/studioTestPayload";
import { StudioEntryProvider } from "~studio/studio-entry/ui/StudioEntryProvider";

const Surface = () => <StudioMcp section="server" />;

export const createFixtureFn = async ({
	initialPath,
	projectLoaderFn,
}: {
	readonly initialPath: string;
	readonly projectLoaderFn?: () => Promise<void>;
}) => {
	const project = {
		projectId: "mcp-a",
		title: "MCP",
		version: {
			major: 1,
			minor: 0,
		},
		createdAtMs: 1,
		updatedAtMs: 1,
		revision: 1,
		config: prepareGameConfigFn(studioTestPayload.config),
		resources: studioTestResources,
	};
	const releases = [
		"mcp-a",
		"mcp-b",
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
	const overview: StudioMcpOverviewSchema.Type = {
		port: 32361,
		local: {
			type: "inactive",
		},
	};
	const commandFn = vi.fn(async () => ({
		overview,
	}));
	const unsubscribeFn = vi.fn();
	const readOverviewFn = vi.fn(async () => overview);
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
		studioMcp: {
			readOverviewFn,
			commandFn,
			setProjectContextFn: async () => undefined,
			clearProjectContextFn: async () => undefined,
			onOverviewChangedFn: () => unsubscribeFn,
		},
	});
	const leaveFn = vi.fn(async () => undefined);
	const rootRoute = createRootRoute();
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
	const mcp = createRoute({
		getParentRoute: () => studio,
		path: "mcp/$sectionId",
		component: Surface,
		loader: ({ params }) => (params.projectId === "mcp-b" ? projectLoaderFn?.() : undefined),
	});

	const router = createRouter({
		routeTree: rootRoute.addChildren([
			rootRouteApp.addChildren([
				studio.addChildren([
					mcp,
					createRoute({
						getParentRoute: () => studio,
						path: "notes",
						component: () => null,
					}),
				]),
				createRoute({
					getParentRoute: () => rootRoute,
					path: "/outside",
					component: () => null,
				}),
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
		commandFn,
		readOverviewFn,
		overview,
		unsubscribeFn,
		host,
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
