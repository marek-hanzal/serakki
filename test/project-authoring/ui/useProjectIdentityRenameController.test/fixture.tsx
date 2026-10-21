import type { ProjectPayloadSchema } from "~/project-authoring/schema/ProjectPayloadSchema";
import type { TestRendererApi } from "~test/support/type/TestRendererApi";
import { TestRendererLayer } from "~test/support/layer/TestRendererLayer";
import { prepareGameConfigFn } from "~/game-config/fn/prepareGameConfigFn";
import { parseVersionFn } from "~/game-version/fn/parseVersionFn";
import { RegistryContext, useAtomValue } from "@effect/atom-react";
import {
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
import { ProjectSourceExport } from "~/project-authoring/ui/ProjectSourceExport";
import { createRoot } from "react-dom/client";
import { afterAll, beforeAll, vi } from "vitest";

import { RendererRuntime } from "~/application-runtime/service/RendererRuntime";
import { RendererAtomRegistry } from "~/application-runtime/atom/RendererAtomRegistry";
import { StudioProjectAtom } from "~/authoring-session/atom/StudioProjectAtom";
import { StudioUnsavedChanges } from "~/authoring-session/service/StudioUnsavedChanges";
import { StudioShell } from "~/authoring-shell/ui/StudioShell";
import { StudioHostNavigationProvider } from "~/authoring-shell/ui/StudioHostNavigationProvider";
import { GameConfigSchema } from "~/game-config/schema/GameConfigSchema";
import { ProjectWriteAdmission } from "~/project-authoring/service/ProjectWriteAdmission";
import { serializeProjectFn } from "~/project-authoring/fn/serializeProjectFn";
import { useProjectIdentityRenameController } from "~/project-authoring/ui/useProjectIdentityRenameController";
import { useTestStudioProjectSearch } from "~test/authoring-session/support/useTestStudioProjectSearch";
import {
	studioTestResources,
	studioTestPayload,
} from "~test/project-authoring/support/studioTestPayload";
import { TranslationTestProvider } from "~test/support/TranslationTestProvider";

const useFixtureProject = () => {
	const { projectId } = useParams({
		strict: false,
	});
	if (projectId === undefined) throw new Error("Missing project identity.");
	const project = useAtomValue(StudioProjectAtom(projectId));
	if (project === undefined) throw new Error("Missing canonical project.");
	return project;
};
vi.mock("~/authoring-session/ui/useStudioProject", () => ({
	useStudioProject: () => useFixtureProject(),
}));
vi.mock("~/authoring-session/ui/useStudioProjectSearch", () => ({
	useStudioProjectSearch: () => useTestStudioProjectSearch(useFixtureProject()),
}));

const project: ProjectPayloadSchema.Type = {
	projectId: "project-one",
	title: studioTestPayload.config.meta.title,
	version: parseVersionFn(studioTestPayload.version),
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

/** Native writes and loading are held; the Shell, router, unsaved owner and canonical publication stay real. */
export const mountIdentityRenameFn = async (
	outcome: "success" | "failure" = "success",
	{
		formViewFn,
		onErrorFn,
	}: {
		readonly formViewFn?: (projectId: string, sectionId: string) => ReactNode;
		readonly onErrorFn?: (error: unknown) => void;
	} = {},
) => {
	const commit = Promise.withResolvers<void>();
	const route = Promise.withResolvers<void>();
	const routeStarted = Promise.withResolvers<void>();
	let physicalId = project.projectId;
	const releases = [
		"project-one",
		"project-two",
		"project-three",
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
			await commit.promise;
			if (outcome === "failure")
				return {
					type: "failure",
					error: {
						operation: "replace-config",
						message: "Rename failed.",
					},
				};
			physicalId = GameConfigSchema.parse(request.config).meta.id;
			return {
				type: "success",
				value: {
					projectId: physicalId,
					title: GameConfigSchema.parse(request.config).meta.title,
					version: project.version,
					createdAtMs: 1,
					updatedAtMs: 3,
					previousRevision: 2,
					revision: 3,
					config: request.config,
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
	const exportJsonDirectoryFn = vi.fn<TestRendererApi.Api["studio"]["exportJsonDirectoryFn"]>(
		async () => ({
			type: "success" as const,
			value: null,
		}),
	);
	vi.stubGlobal("serakki", {
		lifecycle: {
			readTickTimeFn: async () => performance.now(),
		},
		studio: {
			replaceConfigFn,
			readProjectFn,
			awaitIdleFn,
			refreshProjectFn,
			exportJsonDirectoryFn,
			onProjectChangedFn: () => () => undefined,
			listNotesFn: async () => ({
				type: "success",
				value: [],
			}),
		},
	});
	let controller: useProjectIdentityRenameController.Output | undefined;
	const rootRoute = createRootRoute({
		errorComponent: ({ error }) => {
			onErrorFn?.(error);
			return null;
		},
	});
	const shellRoute = createRoute({
		getParentRoute: () => rootRoute,
		path: "/desktop/studio/$projectId",
		component: () => (
			<StudioShell>
				<Outlet />
			</StudioShell>
		),
	});
	const studioRoute = createRoute({
		getParentRoute: () => shellRoute,
		path: "project/detail/$sectionId",
		component: () => {
			const project = useFixtureProject();
			controller = useProjectIdentityRenameController({
				project,
			});
			return (
				<>
					<p>Identity</p>
					<ProjectSourceExport projectId={project.projectId} />
				</>
			);
		},
		loader: async ({ params }) => {
			if (params.projectId !== "project-two") return;
			routeStarted.resolve();
			await route.promise;
		},
	});
	const formRoute = createRoute({
		getParentRoute: () => shellRoute,
		path: "project/form/$sectionId",
		component: () => {
			const { projectId, sectionId } = formRoute.useParams();
			return formViewFn?.(projectId, sectionId);
		},
	});
	const router = createRouter({
		routeTree: rootRoute.addChildren([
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
		history: createMemoryHistory({
			initialEntries: [
				"/desktop/studio/project-one/project/detail/general",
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
				<TranslationTestProvider>
					<StudioHostNavigationProvider
						value={{
							leaveFn: async () => undefined,
						}}
					>
						<RouterProvider router={router} />
					</StudioHostNavigationProvider>
				</TranslationTestProvider>
			</RegistryContext.Provider>,
		),
	);
	const readControllerFn = () => {
		if (controller === undefined) throw new Error("Rename did not mount.");
		return controller;
	};
	await act(async () => readControllerFn().openFn());
	const buttonFn = (dataUi: string) => {
		const button = host.querySelector<HTMLButtonElement>(`[data-ui="${dataUi}"]`);
		if (button === null) throw new Error(`Missing ${dataUi}.`);
		return button;
	};
	return {
		admission: RendererRuntime.runSync(ProjectWriteAdmission),
		owner: RendererRuntime.runSync(StudioUnsavedChanges),
		awaitIdleFn,
		replaceConfigFn,
		refreshProjectFn,
		exportJsonDirectoryFn,
		router,
		host,
		readControllerFn,
		exitFn: () => buttonFn("StudioExit").click(),
		refreshFn: () => buttonFn("StudioProjectRefresh").click(),
		readPhysicalIdFn: () => physicalId,
		releaseCommitFn: () => commit.resolve(),
		releaseRouteFn: () => route.resolve(),
		waitRouteFn: () => routeStarted.promise,
		replaceProjectFn: (replacement: ProjectPayloadSchema.Type) =>
			RendererAtomRegistry.set(StudioProjectAtom(replacement.projectId), {
				replacement,
			}),
		project,
		unmountFn: async () => {
			commit.resolve();
			route.resolve();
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
