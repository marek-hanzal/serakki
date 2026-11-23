import type { ProjectPayloadSchema } from "~studio/project-authoring/schema/ProjectPayloadSchema";
import type { TestRendererApi } from "~test/support/type/TestRendererApi";
import { TestRendererLayer } from "~test/support/layer/TestRendererLayer";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { RegistryContext, useAtomValue } from "@effect/atom-react";
import {
	type AnyRoute,
	createMemoryHistory,
	createRootRoute,
	createRoute,
	createRouter,
	Outlet,
	RouterProvider,
	useParams,
} from "@tanstack/react-router";
import { Effect } from "effect";
import { act, type ReactNode } from "react";
import { createRoot } from "react-dom/client";
import { afterAll, beforeAll, vi } from "vitest";

import { RendererRuntime } from "~/renderer/service/RendererRuntime";
import { RendererAtomRegistry } from "~/renderer/atom/RendererAtomRegistry";
import { StudioProjectAtom } from "~studio/authoring-session/atom/StudioProjectAtom";
import { StudioUnsavedChanges } from "~studio/authoring-session/service/StudioUnsavedChanges";
import { Route as ProjectRoute } from "~studio/@routes/_app/studio/$projectId";
import { StudioShell } from "~studio/authoring-shell/ui/StudioShell";
import { StudioHostNavigationContext } from "~studio/authoring-shell/ui/StudioHostNavigationContext";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { serializeProjectFn } from "~studio/project-authoring/fn/serializeProjectFn";
import { useTestStudioProjectSearch } from "~test/authoring-session/support/useTestStudioProjectSearch";
import {
	studioTestResources,
	studioTestPayload,
} from "~test/project-authoring/support/studioTestPayload";

const useFixtureProject = () => {
	const { projectId } = useParams({
		strict: false,
	});
	if (projectId === undefined) throw new Error("Missing project identity.");
	const project = useAtomValue(StudioProjectAtom(projectId));
	if (project === undefined) throw new Error("Missing canonical project.");
	return project;
};
vi.mock("~studio/authoring-session/ui/useStudioProject", () => ({
	useStudioProject: () => useFixtureProject(),
}));
vi.mock("~studio/authoring-session/ui/useStudioProjectSearch", () => ({
	useStudioProjectSearch: () => useTestStudioProjectSearch(useFixtureProject()),
}));

const project: ProjectPayloadSchema.Type = {
	projectId: "project-one",
	version: {
		major: 1,
		minor: 0,
	},
	createdAtMs: 1,
	updatedAtMs: 2,
	revision: 2,
	config: prepareGameConfigFn({
		...studioTestPayload.config,
		meta: {
			...studioTestPayload.config.meta,
			id: "project-one",
		},
	}),
	resources: studioTestResources,
};

/** Native writes are mocked; the Shell, router, unsaved owner and canonical publication stay real. */
export const mountProjectRouteFn = async ({
	formViewFn,
}: {
	readonly formViewFn: (projectId: string, sectionId: string) => ReactNode;
}) => {
	const releases = [
		"project-one",
		"project-two",
		"project-three",
		"my project.two",
	].map((projectId) => {
		const atom = StudioProjectAtom(projectId);
		const releaseFn = RendererAtomRegistry.mount(atom);
		RendererAtomRegistry.set(atom, {
			replacement: {
				...project,
				projectId,
				config: prepareGameConfigFn({
					...studioTestPayload.config,
					meta: {
						...studioTestPayload.config.meta,
						id: projectId,
					},
				}),
			},
		});
		return releaseFn;
	});
	const replaceConfigFn = vi.fn<TestRendererApi.Api["studio"]["replaceConfigFn"]>(
		async (request) => {
			return {
				type: "success",
				value: {
					projectId: GameConfigSchema.parse(request.config).meta.id,
					version: project.version,
					createdAtMs: 1,
					updatedAtMs: 3,
					previousRevision: 2,
					revision: 3,
					config: request.config,
					resources: project.resources,
				},
			};
		},
	);
	const awaitIdleFn = vi.fn(async () => ({
		type: "success" as const,
		value: undefined,
	}));
	const readSourceFn = (projectId: string) => {
		const project = RendererAtomRegistry.get(StudioProjectAtom(projectId));
		if (project === undefined) throw new Error("Missing canonical project.");
		return project;
	};
	const readProjectFn = vi.fn<TestRendererApi.Api["studio"]["readProjectFn"]>(
		async (projectId) => ({
			type: "success",
			value: serializeProjectFn(readSourceFn(projectId)),
		}),
	);
	const refreshProjectFn = vi.fn<TestRendererApi.Api["studio"]["refreshProjectFn"]>(
		async ({ projectId }) => ({
			type: "success" as const,
			value: serializeProjectFn(readSourceFn(projectId)),
		}),
	);
	vi.stubGlobal("serakkiStudio", {
		lifecycle: {
			readSimulationPauseFn: async () => ({
				revision: 0,
				paused: false,
			}),
			onSimulationPauseFn: () => () => undefined,
		},
		studio: {
			replaceConfigFn,
			readProjectFn,
			awaitIdleFn,
			refreshProjectFn,
			onProjectChangedFn: () => () => undefined,
		},
	});
	const rootRoute = createRootRoute();
	const rootRouteApp = createRoute({
		getParentRoute: () => rootRoute,
		id: "_app",
	});
	// The real Project route redirects a destination that still names a changed Project ID and
	// retires the rename when its old route is left.
	const beforeLoadFn: AnyRoute["options"]["beforeLoad"] = ProjectRoute.options.beforeLoad;
	const onLeaveFn: AnyRoute["options"]["onLeave"] = ProjectRoute.options.onLeave;
	const paramsOptions: AnyRoute["options"]["params"] = ProjectRoute.options.params;
	const shellRoute = createRoute({
		getParentRoute: () => rootRouteApp,
		path: "/studio/$projectId",
		params: paramsOptions,
		beforeLoad: beforeLoadFn,
		onLeave: onLeaveFn,
		component: () => (
			<StudioShell>
				<Outlet />
			</StudioShell>
		),
	});
	const studioRoute = createRoute({
		getParentRoute: () => shellRoute,
		path: "project/detail/$sectionId",
		component: () => <p>Detail</p>,
	});
	const formRoute = createRoute({
		getParentRoute: () => shellRoute,
		path: "project/form/$sectionId",
		component: () => {
			const { projectId, sectionId } = formRoute.useParams();
			return formViewFn(projectId, sectionId);
		},
	});
	const router = createRouter({
		routeTree: rootRoute.addChildren([
			rootRouteApp.addChildren([
				shellRoute.addChildren([
					studioRoute,
					formRoute,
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
				"/studio/project-one/project/detail/general",
			],
		}),
		defaultPendingMs: 60000,
		context: {
			rendererRuntime: RendererRuntime,
		},
	});
	await router.load();
	const host = document.createElement("div");
	document.body.append(host);
	const root = createRoot(host);
	await act(async () =>
		root.render(
			<RegistryContext.Provider value={RendererAtomRegistry}>
				<StudioHostNavigationContext
					value={{
						leaveFn: async () => undefined,
					}}
				>
					<RouterProvider router={router} />
				</StudioHostNavigationContext>
			</RegistryContext.Provider>,
		),
	);
	return {
		replaceConfigFn,
		router,
		unsaved: RendererRuntime.runSync(StudioUnsavedChanges),
		unmountFn: async () => {
			await act(async () => root.unmount());
			for (const releaseFn of releases) releaseFn();
			host.remove();
			vi.unstubAllGlobals();
		},
	};
};
beforeAll(() => {
	Effect.runSync(RendererRuntime.installFx(TestRendererLayer));
	RendererRuntime.runSync(Effect.void);
});
afterAll(() => RendererRuntime.dispose());
